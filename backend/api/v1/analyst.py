from fastapi import APIRouter, Depends
from typing import Dict, Any
from core.security import get_current_user
from services.ollama_analyst import (
    AnalystRequest,
    MarketAnalystResponse,
    analyze_market_with_ollama,
    check_ollama_status,
)

router = APIRouter(prefix="/analyst", tags=["Analyst"])


@router.get("/status", response_model=Dict[str, Any])
async def get_analyst_status():
    """Check local Ollama connectivity and model availability."""
    return await check_ollama_status()


@router.post("/analyze", response_model=MarketAnalystResponse)
async def analyze_market(
    payload: AnalystRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    """Read-only LLM market analysis powered by local Ollama."""
    return await analyze_market_with_ollama(payload)
