from typing import Any, Dict, List, Optional
from fastapi import FastAPI
from pydantic import BaseModel, Field
from forecasting import predict_13_week_cashflow
from anomaly import detect_transaction_anomalies, suggest_expense_category

app = FastAPI(title="ArthSphere ML Service", version="1.0.0")


class ForecastRequest(BaseModel):
    as_of_date: str
    current_cash_paise: int
    safety_threshold_paise: int
    open_invoices: List[Dict[str, Any]] = Field(default_factory=list)
    scheduled_outflows: List[Dict[str, Any]] = Field(default_factory=list)
    customer_delay_history: List[Dict[str, Any]] = Field(default_factory=list)
    weekly_cash_history: List[Dict[str, Any]] = Field(default_factory=list)


class AnomalyRequest(BaseModel):
    transactions: List[Dict[str, Any]] = Field(default_factory=list)


class CategorySuggestRequest(BaseModel):
    description: str
    historical_examples: Optional[List[Dict[str, str]]] = None


@app.get("/health")
def health():
    return {"status": "ok", "service": "ArthSphere ML Service"}


@app.post("/predict/cashflow-13w")
def predict_cashflow(req: ForecastRequest):
    return predict_13_week_cashflow(req.model_dump())


@app.post("/detect/anomalies")
def detect_anomalies(req: AnomalyRequest):
    return detect_transaction_anomalies(req.transactions)


@app.post("/suggest/expense-category")
def suggest_category(req: CategorySuggestRequest):
    return suggest_expense_category(req.description, req.historical_examples)
