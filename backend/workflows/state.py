from typing import TypedDict, Dict, Any, List, Optional


class AgentWorkflowState(TypedDict):
    symbol: str
    interval: str
    cash: float
    total_value: float
    current_exposure_pct: float
    daily_pnl: float
    risk_profile: str
    market_data_result: Optional[Dict[str, Any]]
    technical_result: Optional[Dict[str, Any]]
    regime_result: Optional[Dict[str, Any]]
    sentiment_result: Optional[Dict[str, Any]]
    prediction_result: Optional[Dict[str, Any]]
    portfolio_result: Optional[Dict[str, Any]]
    risk_result: Optional[Dict[str, Any]]
    execution_result: Optional[Dict[str, Any]]
    supervisor_result: Optional[Dict[str, Any]]
    agent_steps: List[Dict[str, Any]]
