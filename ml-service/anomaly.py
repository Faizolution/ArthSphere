from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline


SEED_TRAINING_EXAMPLES = [
    ("office rent lease godown warehouse monthly", "RENT"),
    ("electricity power bill bescom tata water internet broadband", "UTILITIES"),
    ("staff salary payroll wages bonus epf esi", "PAYROLL"),
    ("freight transport courier delivery diesel logistics shipping", "LOGISTICS"),
    ("google ads meta marketing brochure banner campaign", "MARKETING"),
    ("repair plumber electrician ac servicing maintenance", "MAINTENANCE"),
    ("gst filing professional tax municipal fee stamp duty", "TAXES_AND_FEES"),
    ("stationery printer paper toner office supplies pantry", "OFFICE_SUPPLIES"),
    ("ca audit legal counsel consultant advisory", "PROFESSIONAL_SERVICES"),
    ("fire policy health marine transit insurance premium", "INSURANCE"),
    ("tea snacks miscellaneous petty cash", "MISCELLANEOUS"),
]


def detect_transaction_anomalies(transactions: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Combines robust MAD Z-score outlier detection, scikit-learn IsolationForest,
    and duplicate-amount/date collision checks on business expenses and payments.
    """
    if not transactions:
        return {"anomalyCount": 0, "anomalies": []}

    amounts = np.array([float(t["amount_paise"]) for t in transactions], dtype=float)
    median_amt = float(np.median(amounts))
    mad = float(np.median(np.abs(amounts - median_amt)))

    iso_scores = np.ones(len(transactions), dtype=int)
    if len(transactions) >= 8:
        features = np.array(
            [
                [
                    float(t["amount_paise"]),
                    datetime.fromisoformat(str(t["date"]).replace("Z", "+00:00")).weekday(),
                ]
                for t in transactions
            ],
            dtype=float,
        )
        iso = IsolationForest(contamination=0.12, random_state=42)
        iso_scores = iso.fit_predict(features)

    # Duplicate collision check (same amount + same category within <= 2 days)
    seen_buckets: Dict[str, List[Dict[str, Any]]] = {}
    anomalies: List[Dict[str, Any]] = []

    for idx, txn in enumerate(transactions):
        amt = float(txn["amount_paise"])
        reasons: List[str] = []
        severity = "MEDIUM"

        if mad > 0:
            mad_z = 0.6745 * abs(amt - median_amt) / mad
            if mad_z >= 3.5 and amt > median_amt:
                reasons.append(f"Amount is {mad_z:.1f}x MAD above typical spend")
                severity = "HIGH"
        elif median_amt > 0 and amt >= median_amt * 3.0:
            reasons.append("Amount exceeds 3x median transaction size")
            severity = "HIGH"

        if iso_scores[idx] == -1 and amt > median_amt:
            reasons.append("Flagged by IsolationForest multi-feature outlier detector")

        key = f"{int(txn['amount_paise'])}:{txn.get('category', 'ANY')}"
        txn_dt = datetime.fromisoformat(str(txn["date"]).replace("Z", "+00:00"))
        for prev in seen_buckets.get(key, []):
            prev_dt = datetime.fromisoformat(str(prev["date"]).replace("Z", "+00:00"))
            if abs((txn_dt - prev_dt).total_seconds()) <= 2 * 86400:
                reasons.append("Potential duplicate payment (identical amount & category within 48h)")
                severity = "HIGH"
                break
        seen_buckets.setdefault(key, []).append(txn)

        if reasons:
            anomalies.append(
                {
                    "id": str(txn["id"]),
                    "entityType": txn.get("entity_type", "OperatingExpense"),
                    "description": txn.get("description", ""),
                    "category": txn.get("category", "MISCELLANEOUS"),
                    "amountPaise": int(txn["amount_paise"]),
                    "date": txn["date"],
                    "severity": severity,
                    "reasons": reasons,
                }
            )

    anomalies.sort(key=lambda a: (0 if a["severity"] == "HIGH" else 1, -a["amountPaise"]))
    return {"anomalyCount": len(anomalies), "anomalies": anomalies}


def suggest_expense_category(
    description: str, historical_examples: List[Dict[str, str]] | None = None
) -> Dict[str, Any]:
    texts = [t for t, _ in SEED_TRAINING_EXAMPLES]
    labels = [c for _, c in SEED_TRAINING_EXAMPLES]

    if historical_examples:
        for ex in historical_examples:
            if ex.get("description") and ex.get("category"):
                texts.append(ex["description"])
                labels.append(ex["category"])

    clf = Pipeline(
        [
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), lowercase=True)),
            ("nb", MultinomialNB(alpha=0.5)),
        ]
    )
    clf.fit(texts, labels)
    probs = clf.predict_proba([description])[0]
    best_idx = int(np.argmax(probs))
    return {
        "suggestedCategory": str(clf.classes_[best_idx]),
        "confidence": round(float(probs[best_idx]), 3),
    }
