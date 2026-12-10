from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import Any, Dict
from core.security import get_current_user
from database.session import get_db
from models.schemas import PortfolioSummary

router = APIRouter(prefix="/portfolio", tags=["Portfolio"])


@router.get("", response_model=PortfolioSummary)
def get_portfolio_summary(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_id = current_user["id"]
    if not user_id:
        return PortfolioSummary(
            balance=100000.0,
            equity=100000.0,
            unrealized_pnl=0.0,
            realized_pnl=0.0,
            margin_ratio=0.0,
            leverage=1.0,
            risk_level="LOW",
        )

    row = db.execute(
        text(
            'SELECT cash, "totalValue", "unrealizedPnL", "realizedPnL", exposure, leverage '
            'FROM "Portfolio" WHERE "userId" = :uid LIMIT 1'
        ),
        {"uid": user_id},
    ).mappings().first()

    if not row:
        return PortfolioSummary(
            balance=100000.0,
            equity=100000.0,
            unrealized_pnl=0.0,
            realized_pnl=0.0,
            margin_ratio=0.0,
            leverage=1.0,
            risk_level="LOW",
        )

    exposure = float(row["exposure"] or 0.0)
    risk_level = "HIGH" if exposure > 80 else "MODERATE" if exposure > 40 else "LOW"
    return PortfolioSummary(
        balance=float(row["cash"]),
        equity=float(row["totalValue"]),
        unrealized_pnl=float(row["unrealizedPnL"]),
        realized_pnl=float(row["realizedPnL"]),
        margin_ratio=exposure,
        leverage=float(row["leverage"] or 1.0),
        risk_level=risk_level,
    )
