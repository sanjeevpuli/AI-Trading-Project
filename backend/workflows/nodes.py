from typing import Dict, Any
from .state import AgentWorkflowState
from agents.simulated_pipeline import (
    execute_market_data_agent,
    execute_technical_analysis_agent,
    execute_market_regime_agent,
    execute_sentiment_analysis_agent,
    execute_prediction_agent,
    execute_portfolio_allocation_agent,
    execute_risk_management_agent,
    execute_trade_execution_agent,
    execute_supervisor_agent,
)


def market_data_node(state: AgentWorkflowState) -> Dict[str, Any]:
    res = execute_market_data_agent(state["symbol"], state.get("interval", "1h"), 100)
    return {"market_data_result": res, "agent_steps": [*(state.get("agent_steps") or []), res]}


def technical_node(state: AgentWorkflowState) -> Dict[str, Any]:
    mkt_out = (state.get("market_data_result") or {}).get("output", {})
    res = execute_technical_analysis_agent(state["symbol"], mkt_out)
    return {"technical_result": res, "agent_steps": [*(state.get("agent_steps") or []), res]}


def regime_node(state: AgentWorkflowState) -> Dict[str, Any]:
    mkt_out = (state.get("market_data_result") or {}).get("output", {})
    tech_out = (state.get("technical_result") or {}).get("output", {})
    res = execute_market_regime_agent(state["symbol"], mkt_out, tech_out)
    return {"regime_result": res, "agent_steps": [*(state.get("agent_steps") or []), res]}


def sentiment_node(state: AgentWorkflowState) -> Dict[str, Any]:
    mkt_out = (state.get("market_data_result") or {}).get("output", {})
    reg_out = (state.get("regime_result") or {}).get("output", {})
    res = execute_sentiment_analysis_agent(state["symbol"], mkt_out, reg_out)
    return {"sentiment_result": res, "agent_steps": [*(state.get("agent_steps") or []), res]}


def prediction_node(state: AgentWorkflowState) -> Dict[str, Any]:
    mkt_out = (state.get("market_data_result") or {}).get("output", {})
    tech_out = (state.get("technical_result") or {}).get("output", {})
    reg_out = (state.get("regime_result") or {}).get("output", {})
    sent_out = (state.get("sentiment_result") or {}).get("output", {})
    res = execute_prediction_agent(state["symbol"], mkt_out, tech_out, reg_out, sent_out)
    return {"prediction_result": res, "agent_steps": [*(state.get("agent_steps") or []), res]}


def portfolio_node(state: AgentWorkflowState) -> Dict[str, Any]:
    reg_out = (state.get("regime_result") or {}).get("output", {})
    pred_out = (state.get("prediction_result") or {}).get("output", {})
    res = execute_portfolio_allocation_agent(
        state["symbol"],
        float(state.get("cash", 100000.0)),
        float(state.get("total_value", 100000.0)),
        float(state.get("current_exposure_pct", 0.0)),
        reg_out,
        pred_out,
    )
    return {"portfolio_result": res, "agent_steps": [*(state.get("agent_steps") or []), res]}


def risk_node(state: AgentWorkflowState) -> Dict[str, Any]:
    mkt_out = (state.get("market_data_result") or {}).get("output", {})
    tech_out = (state.get("technical_result") or {}).get("output", {})
    pred_out = (state.get("prediction_result") or {}).get("output", {})
    port_out = (state.get("portfolio_result") or {}).get("output", {})

    direction = pred_out.get("predicted_direction", "NEUTRAL")
    side = "SHORT" if direction == "BEARISH" or tech_out.get("signal") == "SELL" else "LONG"
    entry_price = float(mkt_out.get("price", 0.0))
    proposed_notional = float(port_out.get("suggested_notional_usd", 5000.0))
    atr_val = float(tech_out.get("atr_14", entry_price * 0.02))

    res = execute_risk_management_agent(
        symbol=state["symbol"],
        side=side,
        entry_price=entry_price,
        proposed_notional_usd=proposed_notional,
        cash=float(state.get("cash", 100000.0)),
        total_value=float(state.get("total_value", 100000.0)),
        current_exposure_pct=float(state.get("current_exposure_pct", 0.0)),
        daily_pnl=float(state.get("daily_pnl", 0.0)),
        atr_val=atr_val,
        risk_profile=state.get("risk_profile", "moderate"),
    )
    return {"risk_result": res, "agent_steps": [*(state.get("agent_steps") or []), res]}


def execution_node(state: AgentWorkflowState) -> Dict[str, Any]:
    mkt_out = (state.get("market_data_result") or {}).get("output", {})
    risk_out = (state.get("risk_result") or {}).get("output", {})
    tech_out = (state.get("technical_result") or {}).get("output", {})
    pred_out = (state.get("prediction_result") or {}).get("output", {})
    direction = pred_out.get("predicted_direction", "NEUTRAL")
    side = "SHORT" if direction == "BEARISH" or tech_out.get("signal") == "SELL" else "LONG"
    entry_price = float(mkt_out.get("price", 0.0))

    res = execute_trade_execution_agent(state["symbol"], side, entry_price, risk_out)
    return {"execution_result": res, "agent_steps": [*(state.get("agent_steps") or []), res]}


def supervisor_node(state: AgentWorkflowState) -> Dict[str, Any]:
    res = execute_supervisor_agent(
        symbol=state["symbol"],
        market_output=(state.get("market_data_result") or {}).get("output", {}),
        tech_output=(state.get("technical_result") or {}).get("output", {}),
        regime_output=(state.get("regime_result") or {}).get("output", {}),
        sentiment_output=(state.get("sentiment_result") or {}).get("output", {}),
        prediction_output=(state.get("prediction_result") or {}).get("output", {}),
        portfolio_output=(state.get("portfolio_result") or {}).get("output", {}),
        risk_output=(state.get("risk_result") or {}).get("output", {}),
        execution_output=(state.get("execution_result") or {}).get("output", {}),
    )
    return {"supervisor_result": res, "agent_steps": [*(state.get("agent_steps") or []), res]}
