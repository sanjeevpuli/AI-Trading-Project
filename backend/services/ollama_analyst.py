from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, Field, field_validator

from core.config import settings


class AnalystRequest(BaseModel):
    symbol: str = Field(..., min_length=3, max_length=20)
    interval: str = Field(default="1h", min_length=1, max_length=10)
    agents: List[Dict[str, Any]] = Field(..., min_length=1)
    consensus_action: Optional[str] = None
    consensus_confidence: Optional[float] = None


class MarketAnalystLLMOutput(BaseModel):
    symbol: str = Field(..., min_length=1)
    market_direction: str = Field(..., min_length=1)
    technical_interpretation: str = Field(..., min_length=1)
    sentiment_interpretation: str = Field(..., min_length=1)
    market_regime_interpretation: str = Field(..., min_length=1)
    potential_risks: str = Field(..., min_length=1)
    final_assessment: Literal["BUY", "SELL", "WAIT"]
    confidence_score: float = Field(..., ge=0.0, le=100.0)
    detailed_reasoning: str = Field(..., min_length=1)

    @field_validator(
        "symbol",
        "market_direction",
        "technical_interpretation",
        "sentiment_interpretation",
        "market_regime_interpretation",
        "potential_risks",
        "detailed_reasoning",
    )
    @classmethod
    def must_not_be_blank(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty or whitespace")
        return cleaned


class MarketAnalystResponse(MarketAnalystLLMOutput):
    model: str
    advisory_only: bool = True
    generated_at: str


def _extract_relevant_context(req: AnalystRequest) -> Dict[str, Any]:
    """Extract only relevant quantitative fields from the 9 deterministic agent outputs."""
    by_id: Dict[str, Dict[str, Any]] = {}
    for a in req.agents:
        aid = str(a.get("agent_id", ""))
        if aid:
            by_id[aid] = a.get("output") or {}

    mkt = by_id.get("market-data", {})
    tech = by_id.get("technical-analysis", {})
    reg = by_id.get("market-regime", {})
    sent = by_id.get("sentiment-analysis", {})
    pred = by_id.get("prediction-agent", {})
    port = by_id.get("portfolio-allocation", {})
    risk = by_id.get("risk-management", {})
    sup = by_id.get("supervisor-agent", {})

    return {
        "symbol": req.symbol.upper(),
        "timeframe": req.interval,
        "market_data": {
            "price": mkt.get("price"),
            "change_24h_pct": mkt.get("change_24h_pct"),
            "high_24h": mkt.get("high_24h"),
            "low_24h": mkt.get("low_24h"),
            "volume_24h": mkt.get("volume_24h"),
            "source": mkt.get("source"),
        },
        "technical": {
            "signal": tech.get("signal"),
            "confidence": tech.get("confidence"),
            "rsi_14": tech.get("rsi_14"),
            "ema_12": tech.get("ema_12"),
            "ema_26": tech.get("ema_26"),
            "sma_20": tech.get("sma_20"),
            "sma_50": tech.get("sma_50"),
            "macd_histogram": tech.get("macd_histogram"),
            "atr_14": tech.get("atr_14"),
        },
        "market_regime": {
            "regime": reg.get("regime"),
            "volatility_pct": reg.get("volatility_pct"),
            "trend_spread_pct": reg.get("trend_spread_pct"),
        },
        "sentiment": {
            "signal": sent.get("signal"),
            "sentiment_score": sent.get("sentiment_score"),
            "fear_greed_index": sent.get("fear_greed_index"),
        },
        "prediction": {
            "predicted_direction": pred.get("predicted_direction"),
            "target_price": pred.get("target_price"),
            "expected_return_pct": pred.get("expected_return_pct"),
        },
        "risk_and_allocation": {
            "approved": risk.get("approved"),
            "risk_reward_ratio": risk.get("risk_reward_ratio"),
            "risk_per_trade_pct": risk.get("risk_per_trade_pct"),
            "suggested_allocation_pct": port.get("suggested_allocation_pct"),
            "rejection_reason": risk.get("rejection_reason"),
        },
        "supervisor_consensus": {
            "action": req.consensus_action or sup.get("action"),
            "confidence": req.consensus_confidence or sup.get("confidence"),
        },
    }


async def check_ollama_status() -> Dict[str, Any]:
    url = f"{settings.OLLAMA_BASE_URL.rstrip('/')}/api/tags"
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            data = resp.json()
        models = [m.get("name", "") for m in data.get("models", [])]
        model_available = any(
            m == settings.OLLAMA_MODEL or m.startswith(f"{settings.OLLAMA_MODEL}:")
            for m in models
        )
        return {
            "connected": True,
            "model": settings.OLLAMA_MODEL,
            "model_available": model_available,
        }
    except Exception as exc:
        return {
            "connected": False,
            "model": settings.OLLAMA_MODEL,
            "model_available": False,
            "error": str(exc),
        }


async def analyze_market_with_ollama(
    req: AnalystRequest,
    timeout_seconds: float = 90.0,
) -> MarketAnalystResponse:
    context = _extract_relevant_context(req)
    system_prompt = (
        "You are the Aegis AI Market Analyst. Analyze ONLY the provided deterministic agent metrics. "
        "Do not fabricate prices or indicators. Return ONLY a valid JSON object with these exact keys: "
        "symbol (string), market_direction (string), technical_interpretation (string), "
        "sentiment_interpretation (string), market_regime_interpretation (string), "
        "potential_risks (string), final_assessment ('BUY', 'SELL', or 'WAIT'), "
        "confidence_score (number 0-100), detailed_reasoning (string)."
    )
    user_prompt = (
        f"Analyze the following 9-agent outputs for {context['symbol']} ({context['timeframe']}):\n"
        f"{json.dumps(context, indent=2)}"
    )

    payload = {
        "model": settings.OLLAMA_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "stream": False,
        "format": "json",
        "options": {"temperature": 0.2, "num_predict": 700},
    }

    url = f"{settings.OLLAMA_BASE_URL.rstrip('/')}/api/chat"
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            raw = resp.json()
    except httpx.ConnectError as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Ollama service is disconnected or unreachable: {str(exc)}",
        )
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail=f"Ollama inference timed out after {timeout_seconds}s: {str(exc)}",
        )
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Ollama returned HTTP {exc.response.status_code}: {exc.response.text}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Failed to communicate with Ollama: {str(exc)}",
        )

    content = (raw.get("message") or {}).get("content", "")
    if not content:
        raise HTTPException(status_code=502, detail="Ollama returned an empty response.")

    try:
        parsed_json = json.loads(content)
        validated = MarketAnalystLLMOutput.model_validate(parsed_json)
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Ollama returned malformed or incomplete JSON analysis: {str(exc)}",
        )

    return MarketAnalystResponse(
        **validated.model_dump(),
        model=settings.OLLAMA_MODEL,
        advisory_only=True,
        generated_at=datetime.now(timezone.utc).isoformat(),
    )
