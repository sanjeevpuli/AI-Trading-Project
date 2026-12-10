from langgraph.graph import StateGraph, END
from .state import AgentWorkflowState
from .nodes import (
    market_data_node,
    technical_node,
    regime_node,
    sentiment_node,
    prediction_node,
    portfolio_node,
    risk_node,
    execution_node,
    supervisor_node,
)

# Initialize LangGraph StateGraph for the 9 simulated agents
workflow = StateGraph(AgentWorkflowState)

workflow.add_node("market_data", market_data_node)
workflow.add_node("technical", technical_node)
workflow.add_node("regime", regime_node)
workflow.add_node("sentiment", sentiment_node)
workflow.add_node("prediction", prediction_node)
workflow.add_node("portfolio", portfolio_node)
workflow.add_node("risk", risk_node)
workflow.add_node("execution", execution_node)
workflow.add_node("supervisor", supervisor_node)

workflow.set_entry_point("market_data")

workflow.add_edge("market_data", "technical")
workflow.add_edge("technical", "regime")
workflow.add_edge("regime", "sentiment")
workflow.add_edge("sentiment", "prediction")
workflow.add_edge("prediction", "portfolio")
workflow.add_edge("portfolio", "risk")
workflow.add_edge("risk", "execution")
workflow.add_edge("execution", "supervisor")
workflow.add_edge("supervisor", END)

trading_workflow = workflow.compile()
