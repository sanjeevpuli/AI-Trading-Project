from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from typing import Dict, Any, List, Optional
import time

from core.security import get_current_user
from workflows.graph import trading_workflow
from database.session import get_db
from models.db_models import AgentWorkflowRun, AgentDecision

router = APIRouter(prefix="/workflow", tags=["Workflow"])


class WorkflowRunRequest(BaseModel):
    user_id: Optional[str] = Field(default=None)
    symbol: str = Field(default="BTCUSDT")
    interval: str = Field(default="1h")
    cash: float = Field(default=100000.0)
    total_value: float = Field(default=100000.0)
    current_exposure_pct: float = Field(default=0.0)
    daily_pnl: float = Field(default=0.0)
    risk_profile: str = Field(default="moderate")


def _compact_steps(steps: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    compact = []
    for step in steps:
        cleaned = dict(step)
        out = dict(step.get("output") or {})
        out.pop("candles", None)
        out.pop("closes", None)
        cleaned["output"] = out
        compact.append(cleaned)
    return compact


@router.post("/run", response_model=Dict[str, Any])
def run_agent_workflow(
    payload: WorkflowRunRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Execute all 9 simulated Python agents via LangGraph Supervisor workflow."""
    start = time.perf_counter()
    symbol = payload.symbol.strip().upper()
    initial_state = {
        "symbol": symbol,
        "interval": payload.interval,
        "cash": payload.cash,
        "total_value": payload.total_value,
        "current_exposure_pct": payload.current_exposure_pct,
        "daily_pnl": payload.daily_pnl,
        "risk_profile": payload.risk_profile,
        "market_data_result": None,
        "technical_result": None,
        "regime_result": None,
        "sentiment_result": None,
        "prediction_result": None,
        "portfolio_result": None,
        "risk_result": None,
        "execution_result": None,
        "supervisor_result": None,
        "agent_steps": [],
    }

    try:
        result = trading_workflow.invoke(initial_state)
        duration_ms = round((time.perf_counter() - start) * 1000.0, 2)
        steps = _compact_steps(result.get("agent_steps") or [])
        supervisor_out = (result.get("supervisor_result") or {}).get("output", {})
        proposal = supervisor_out.get("proposal")
        action = supervisor_out.get("action", "HOLD")
        confidence = float(supervisor_out.get("confidence", 50.0))
        summary = supervisor_out.get("reasoning", "Workflow completed.")
        has_error = any(s.get("status") == "ERROR" for s in steps)
        workflow_status = "COMPLETED_WITH_WARNINGS" if has_error else "COMPLETED"

        run_record = AgentWorkflowRun(
            user_id=payload.user_id,
            symbol=symbol,
            interval=payload.interval,
            workflow_status=workflow_status,
            mode="DEMO/SIMULATION MODE",
            action=action,
            confidence=confidence,
            proposal=proposal,
            agent_results=steps,
            summary=summary[:990],
            duration_ms=duration_ms,
        )
        db.add(run_record)
        db.add(
            AgentDecision(
                user_id=payload.user_id,
                symbol=symbol,
                action=action,
                confidence=confidence,
                reasoning=summary[:490],
                agent_signals={"steps_count": len(steps), "proposal": proposal},
            )
        )
        db.commit()
        db.refresh(run_record)

        return {
            "status": "success",
            "mode": "DEMO/SIMULATION MODE",
            "orchestrator": "LangGraph StateGraph (9 Simulated Python Agents)",
            "run_id": run_record.id,
            "symbol": symbol,
            "interval": payload.interval,
            "workflow_status": workflow_status,
            "duration_ms": duration_ms,
            "created_at": run_record.created_at.isoformat(),
            "action": action,
            "confidence": confidence,
            "summary": summary,
            "proposal": proposal,
            "agents": steps,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Workflow execution error: {str(exc)}")


@router.get("/history", response_model=List[Dict[str, Any]])
def get_workflow_history(
    limit: int = 15,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_id = current_user["id"]
    query = db.query(AgentWorkflowRun)
    if user_id:
        query = query.filter(AgentWorkflowRun.user_id == user_id)
    runs = (
        query.order_by(AgentWorkflowRun.created_at.desc())
        .limit(min(max(limit, 1), 50))
        .all()
    )
    return [
        {
            "run_id": r.id,
            "symbol": r.symbol,
            "interval": r.interval,
            "workflow_status": r.workflow_status,
            "mode": r.mode,
            "action": r.action,
            "confidence": r.confidence,
            "proposal": r.proposal,
            "summary": r.summary,
            "duration_ms": r.duration_ms,
            "created_at": r.created_at.isoformat(),
            "agents": r.agent_results,
        }
        for r in runs
    ]


@router.get("", response_model=Dict[str, Any])
def execute_default_workflow(
    symbol: str = "BTCUSDT",
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return run_agent_workflow(WorkflowRunRequest(symbol=symbol, user_id=current_user["id"]), current_user=current_user, db=db)
