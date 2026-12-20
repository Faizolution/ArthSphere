from fastapi.testclient import TestClient
from app import app

client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_cashflow_quantile_monotonicity_and_deficit_detection():
    payload = {
        "as_of_date": "2026-12-08T00:00:00Z",
        "current_cash_paise": 6000000,
        "safety_threshold_paise": 5000000,
        "open_invoices": [
            {
                "invoice_id": "inv_1",
                "invoice_number": "INV-101",
                "customer_id": "c1",
                "customer_name": "Late Traders",
                "outstanding_paise": 4000000,
                "due_date": "2026-12-15T00:00:00Z",
            }
        ],
        "scheduled_outflows": [
            {
                "source_type": "SUPPLIER_BILL",
                "entity_id": "bill_1",
                "label": "Supplier Mill #1",
                "amount_paise": 3500000,
                "due_date": "2026-12-12T00:00:00Z",
            }
        ],
        "customer_delay_history": [
            {"customer_id": "c1", "days_late": 22, "amount_paise": 3000000},
            {"customer_id": "c1", "days_late": 18, "amount_paise": 2500000},
        ],
        "weekly_cash_history": [],
    }

    res = client.post("/predict/cashflow-13w", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert len(data["weeks"]) == 13
    assert 1 in data["deficitWeeks"]
    for wk in data["weeks"]:
        assert wk["p10ClosingPaise"] <= wk["p50ClosingPaise"] <= wk["p90ClosingPaise"]
    assert len(data["deficitDrivers"]) >= 1


def test_anomaly_detection_and_category_suggestion():
    txns = [
        {"id": f"e{i}", "description": "Rent", "category": "RENT", "amount_paise": 1000000, "date": f"2026-11-0{i+1}T00:00:00Z"}
        for i in range(6)
    ] + [
        {"id": "e_dup1", "description": "Logistics", "category": "LOGISTICS", "amount_paise": 250000, "date": "2026-12-01T00:00:00Z"},
        {"id": "e_dup2", "description": "Logistics", "category": "LOGISTICS", "amount_paise": 250000, "date": "2026-12-02T00:00:00Z"},
        {"id": "e_spike", "description": "Emergency purchase", "category": "MISCELLANEOUS", "amount_paise": 9500000, "date": "2026-12-03T00:00:00Z"},
    ]

    res = client.post("/detect/anomalies", json={"transactions": txns})
    assert res.status_code == 200
    data = res.json()
    assert data["anomalyCount"] >= 2
    flagged_ids = {a["id"] for a in data["anomalies"]}
    assert "e_spike" in flagged_ids
    assert "e_dup2" in flagged_ids

    cat_res = client.post("/suggest/expense-category", json={"description": "Monthly electricity and broadband internet"})
    assert cat_res.status_code == 200
    assert cat_res.json()["suggestedCategory"] == "UTILITIES"
