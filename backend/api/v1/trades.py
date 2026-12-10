from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import Any, Dict, List
from core.security import get_current_user
from database.session import get_db
from models.schemas import ClosedTrade

router = APIRouter(prefix="/trades", tags=["Trades"])


@router.get("", response_model=List[ClosedTrade])
def get_trade_history(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_id = current_user["id"]
    if not user_id:
        return []

    rows = db.execute(
        text(
            'SELECT id, symbol, type, amount, "entryPrice", "exitPrice", pnl, "pnlPercentage", '
            '"entryTime", "exitTime", "exitReason" '
            'FROM "Trade" WHERE "userId" = :uid ORDER BY "exitTime" DESC LIMIT :lim'
        ),
        {"uid": user_id, "lim": limit},
    ).mappings().all()

    return [
        ClosedTrade(
            id=str(r["id"]),
            symbol=str(r["symbol"]),
            type=str(r["type"]),
            amount=float(r["amount"]),
            entry_price=float(r["entryPrice"]),
            exit_price=float(r["exitPrice"]),
            pnl=float(r["pnl"]),
            pnl_percentage=float(r["pnlPercentage"]),
            entry_time=r["entryTime"],
            exit_time=r["exitTime"],
            exit_reason=str(r["exitReason"]),
        )
        for r in rows
    ]
