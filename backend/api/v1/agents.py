from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from typing import List, Dict, Any
from core.security import get_current_user
from database.session import get_db
from models.db_models import AgentWorkflowRun

router = APIRouter(prefix="/agents", tags=["Agents"])

DEFAULT_AGENTS = [
    {"agent_id": "market-data", "name": "Market Data Agent", "role": "OHLCV & Ticker Collector", "icon": "📡"},
    {"agent_id": "technical-analysis", "name": "Technical Analysis Agent", "role": "Indicators & Trend Signals", "icon": "📈"},
    {"agent_id": "market-regime", "name": "Market Regime Agent", "role": "Volatility & Trend Regime Classifier", "icon": "🧭"},
    {"agent_id": "sentiment-analysis", "name": "Sentiment Analysis Agent", "role": "Simulated News & Sentiment Scorer", "icon": "💬"},
    {"agent_id": "prediction-agent", "name": "Prediction Agent", "role": "Short-Horizon Return Forecaster", "icon": "🔮"},
    {"agent_id": "portfolio-allocation", "name": "Portfolio Allocation Agent", "role": "Capital Weight & Exposure Optimizer", "icon": "💼"},
    {"agent_id": "risk-management", "name": "Risk Management Agent", "role": "Position Sizing, SL/TP & Exposure Guard", "icon": "🛡️"},
    {"agent_id": "execution-agent", "name": "Trade Execution Agent", "role": "Paper Order Staging & Fee Estimator", "icon": "⚡"},
    {"agent_id": "supervisor-agent", "name": "Supervisor Agent", "role": "Multi-Agent Workflow Coordinator", "icon": "🧠"},
]


@router.get("/status", response_model=List[Dict[str, Any]])
def get_agents_status(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_id = current_user["id"]
    query = db.query(AgentWorkflowRun)
    if user_id:
        query = query.filter(AgentWorkflowRun.user_id == user_id)
    latest_run = query.order_by(AgentWorkflowRun.created_at.desc()).first()
    if latest_run and isinstance(latest_run.agent_results, list) and len(latest_run.agent_results) > 0:
        return latest_run.agent_results

    return [
        {
            **a,
            "mode": "DEMO/SIMULATION MODE",
            "status": "IDLE",
            "current_task": "Ready — click Run Multi-Agent Workflow to execute",
            "input": {},
            "output": {},
            "timestamp": None,
            "duration_ms": 0.0,
            "logs": ["Agent initialized in DEMO/SIMULATION MODE."],
            "error": None,
        }
        for a in DEFAULT_AGENTS
    ]
