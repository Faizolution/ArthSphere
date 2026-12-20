from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
import math
import numpy as np
from sklearn.linear_model import Ridge


MS_PER_DAY = 86400


def _parse_iso(dt_str: str) -> datetime:
    cleaned = dt_str.replace("Z", "+00:00")
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _fit_customer_delay_stats(
    delay_history: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Fits an Empirical-Bayes shrunk delay distribution per customer plus an optional
    Ridge regression adjustment when sufficient historical receipts exist.
    """
    if not delay_history:
        return {"global_mean": 3.0, "global_std": 4.0, "by_customer": {}, "ridge": None}

    all_delays = np.array([float(d["days_late"]) for d in delay_history], dtype=float)
    global_mean = float(np.clip(np.mean(all_delays), 0.0, 45.0))
    global_std = float(np.clip(np.std(all_delays) if len(all_delays) > 1 else 4.0, 1.5, 21.0))

    grouped: Dict[str, List[float]] = {}
    for row in delay_history:
        cid = str(row["customer_id"])
        grouped.setdefault(cid, []).append(float(row["days_late"]))

    prior_weight = 2.0
    by_customer: Dict[str, Dict[str, float]] = {}
    for cid, vals in grouped.items():
        n = len(vals)
        emp_mean = float(np.mean(vals))
        shrunk_mean = (n * emp_mean + prior_weight * global_mean) / (n + prior_weight)
        emp_std = float(np.std(vals)) if n > 1 else global_std
        shrunk_std = (n * emp_std + prior_weight * global_std) / (n + prior_weight)
        by_customer[cid] = {
            "mean_days": float(np.clip(shrunk_mean, 0.0, 60.0)),
            "std_days": float(np.clip(shrunk_std, 1.5, 25.0)),
            "sample_count": n,
        }

    ridge_model = None
    if len(delay_history) >= 6:
        X = np.array(
            [
                [
                    math.log1p(max(0.0, float(d.get("amount_paise", 0)) / 100.0)),
                    by_customer[str(d["customer_id"])]["mean_days"],
                ]
                for d in delay_history
            ],
            dtype=float,
        )
        y = all_delays
        ridge_model = Ridge(alpha=2.0)
        ridge_model.fit(X, y)

    return {
        "global_mean": global_mean,
        "global_std": global_std,
        "by_customer": by_customer,
        "ridge": ridge_model,
    }


def predict_13_week_cashflow(payload: Dict[str, Any]) -> Dict[str, Any]:
    as_of = _parse_iso(payload["as_of_date"])
    current_cash = int(payload["current_cash_paise"])
    safety_threshold = int(payload["safety_threshold_paise"])
    open_invoices = payload.get("open_invoices", [])
    scheduled_outflows = payload.get("scheduled_outflows", [])
    delay_history = payload.get("customer_delay_history", [])
    weekly_history = payload.get("weekly_cash_history", [])

    delay_model = _fit_customer_delay_stats(delay_history)
    ridge = delay_model["ridge"]

    # Pre-compute predicted delay & std per open invoice
    enriched_invoices: List[Dict[str, Any]] = []
    for inv in open_invoices:
        cid = str(inv["customer_id"])
        cust_stat = delay_model["by_customer"].get(cid)
        base_mean = cust_stat["mean_days"] if cust_stat else delay_model["global_mean"]
        base_std = cust_stat["std_days"] if cust_stat else delay_model["global_std"]
        manual_shift = float(inv.get("manual_delay_shift_days", 0.0))

        if ridge is not None:
            feat = np.array(
                [[math.log1p(max(0.0, float(inv["outstanding_paise"]) / 100.0)), base_mean]],
                dtype=float,
            )
            pred_days = float(np.clip(0.5 * base_mean + 0.5 * ridge.predict(feat)[0], 0.0, 60.0))
        else:
            pred_days = base_mean

        expected_delay_days = max(0.0, pred_days + manual_shift)
        due_dt = _parse_iso(inv["due_date"])
        # If invoice is already overdue relative to as_of, anchor earliest expected receipt from as_of
        effective_base_dt = due_dt if due_dt > as_of else as_of

        enriched_invoices.append(
            {
                **inv,
                "effective_base_dt": effective_base_dt,
                "expected_delay_days": round(expected_delay_days, 1),
                "delay_std_days": base_std,
            }
        )

    # Optional baseline unbilled weekly net variance from historical weekly cash flows
    baseline_weekly_net = 0.0
    baseline_weekly_std = 0.0
    if len(weekly_history) >= 4:
        nets = np.array(
            [float(w["inflow_paise"] - w["outflow_paise"]) for w in weekly_history],
            dtype=float,
        )
        # Conservative shrinkage (25% weight) so sparse data never overwhelms committed ledger obligations
        baseline_weekly_net = float(np.median(nets)) * 0.25
        baseline_weekly_std = float(np.std(nets)) * 0.20

    # Fixed outflows bucketed deterministically into Weeks 0..12
    fixed_outflows_by_week = [0] * 13
    outflows_by_week_items: List[List[Dict[str, Any]]] = [[] for _ in range(13)]
    for out in scheduled_outflows:
        due_dt = _parse_iso(out["due_date"])
        days_from_now = (due_dt - as_of).total_seconds() / MS_PER_DAY
        week_idx = int(max(0, min(12, math.floor(days_from_now / 7.0))))
        amt = int(out["amount_paise"])
        fixed_outflows_by_week[week_idx] += amt
        outflows_by_week_items[week_idx].append(out)

    # Monte Carlo quantile simulation (deterministic seed for repeatability)
    rng = np.random.default_rng(42)
    n_sims = 400
    sim_balances = np.zeros((n_sims, 13), dtype=np.int64)

    for s in range(n_sims):
        weekly_inflows = np.zeros(13, dtype=np.int64)
        for inv in enriched_invoices:
            draw_delay = max(
                0.0,
                float(rng.normal(inv["expected_delay_days"], inv["delay_std_days"])),
            )
            expected_receipt_dt = inv["effective_base_dt"] + timedelta(days=draw_delay)
            days_from_now = (expected_receipt_dt - as_of).total_seconds() / MS_PER_DAY
            # Receipts projected past 13 weeks do not land inside the 13-week horizon
            if days_from_now <= 91.0:
                w_idx = int(max(0, min(12, math.floor(days_from_now / 7.0))))
                weekly_inflows[w_idx] += int(inv["outstanding_paise"])

        running = current_cash
        for w in range(13):
            noise = int(round(rng.normal(baseline_weekly_net, baseline_weekly_std))) if baseline_weekly_std > 0 else 0
            running = running + int(weekly_inflows[w]) - fixed_outflows_by_week[w] + noise
            sim_balances[s, w] = running

    # Deterministic expected inflow per week for transparent breakdown
    expected_inflows_by_week = [0] * 13
    for inv in enriched_invoices:
        expected_dt = inv["effective_base_dt"] + timedelta(days=inv["expected_delay_days"])
        days_from_now = (expected_dt - as_of).total_seconds() / MS_PER_DAY
        if days_from_now <= 91.0:
            w_idx = int(max(0, min(12, math.floor(days_from_now / 7.0))))
            expected_inflows_by_week[w_idx] += int(inv["outstanding_paise"])

    weeks: List[Dict[str, Any]] = []
    deficit_weeks: List[int] = []

    for w in range(13):
        col = sim_balances[:, w]
        p10 = int(np.percentile(col, 10))
        p50 = int(np.percentile(col, 50))
        p90 = int(np.percentile(col, 90))
        # Guarantee monotonic quantile ordering
        p10 = min(p10, p50)
        p90 = max(p90, p50)

        week_start = as_of + timedelta(days=w * 7)
        week_end = week_start + timedelta(days=6)
        is_deficit_p50 = p50 < safety_threshold
        is_deficit_p10 = p10 < safety_threshold
        if is_deficit_p50:
            deficit_weeks.append(w + 1)

        weeks.append(
            {
                "weekNumber": w + 1,
                "weekStart": week_start.strftime("%Y-%m-%d"),
                "weekEnd": week_end.strftime("%Y-%m-%d"),
                "expectedInflowPaise": expected_inflows_by_week[w],
                "scheduledOutflowPaise": fixed_outflows_by_week[w],
                "p10ClosingPaise": p10,
                "p50ClosingPaise": p50,
                "p90ClosingPaise": p90,
                "isDeficitP50": is_deficit_p50,
                "isDeficitP10": is_deficit_p10,
            }
        )

    # Explainable Deficit Drivers (rank top outflows in/before first deficit week + delayed AR)
    drivers: List[Dict[str, Any]] = []
    target_week_idx = (deficit_weeks[0] - 1) if deficit_weeks else 3

    outflow_candidates: List[Dict[str, Any]] = []
    for w_i in range(target_week_idx + 1):
        for item in outflows_by_week_items[w_i]:
            outflow_candidates.append(
                {
                    "driverType": item.get("source_type", "OUTFLOW"),
                    "entityId": str(item.get("entity_id", "")),
                    "label": item.get("label", "Scheduled Outflow"),
                    "impactPaise": int(item["amount_paise"]),
                    "weekNumber": w_i + 1,
                    "reason": f"Outflow due in Week {w_i + 1}",
                }
            )
    outflow_candidates.sort(key=lambda x: x["impactPaise"], reverse=True)
    drivers.extend(outflow_candidates[:4])

    delayed_ar = [
        {
            "driverType": "DELAYED_RECEIVABLE",
            "entityId": str(inv["invoice_id"]),
            "label": f"{inv['invoice_number']} ({inv.get('customer_name', 'Customer')})",
            "impactPaise": int(inv["outstanding_paise"]),
            "predictedDelayDays": inv["expected_delay_days"],
            "reason": f"Predicted +{inv['expected_delay_days']}d collection delay",
        }
        for inv in enriched_invoices
        if inv["expected_delay_days"] >= 3.0
    ]
    delayed_ar.sort(key=lambda x: x["impactPaise"], reverse=True)
    drivers.extend(delayed_ar[:3])

    min_p50 = min((w["p50ClosingPaise"] for w in weeks), default=current_cash)
    return {
        "engine": "python-ml-service",
        "modelDetails": {
            "delayModel": "EmpiricalBayes+Ridge" if ridge is not None else "EmpiricalBayes",
            "simulationDraws": n_sims,
            "historicalReceiptSamples": len(delay_history),
        },
        "currentCashBalancePaise": current_cash,
        "safetyThresholdPaise": safety_threshold,
        "minProjectedP50Paise": min_p50,
        "deficitWeeks": deficit_weeks,
        "weeks": weeks,
        "deficitDrivers": drivers,
    }
