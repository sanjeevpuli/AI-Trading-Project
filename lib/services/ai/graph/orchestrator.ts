import { StateGraph, MemorySaver, START, END } from "@langchain/langgraph";
import { TradingStateAnnotation, TradingState } from "./state";
import { regimeNode } from "./nodes/regimeNode";
import { technicalNode } from "./nodes/technicalNode";
import { sentimentNode } from "./nodes/sentimentNode";
import { riskNode } from "./nodes/riskNode";
import { coordinatorNode } from "./nodes/coordinatorNode";

// Short-term memory saver for LangGraph checkpoints (Phase 9 Memory)
const checkpointer = new MemorySaver();

const workflow = new StateGraph(TradingStateAnnotation)
  // Add nodes
  .addNode("RegimeNode", regimeNode)
  .addNode("TechnicalNode", technicalNode)
  .addNode("SentimentNode", sentimentNode)
  .addNode("RiskNode", riskNode)
  .addNode("CoordinatorNode", coordinatorNode)
  
  // Edges
  // Start with Regime
  .addEdge(START, "RegimeNode")
  
  // Parallel execution of Technical, Sentiment, and Risk after Regime
  .addEdge("RegimeNode", "TechnicalNode")
  .addEdge("RegimeNode", "SentimentNode")
  .addEdge("RegimeNode", "RiskNode")
  
  // All parallel branches converge to Coordinator
  .addEdge("TechnicalNode", "CoordinatorNode")
  .addEdge("SentimentNode", "CoordinatorNode")
  .addEdge("RiskNode", "CoordinatorNode")
  
  // End after Coordinator
  .addEdge("CoordinatorNode", END);

// Compile the graph
export const appGraph = workflow.compile({ checkpointer });

/**
 * Helper to run the graph for a given session.
 */
export async function runTradingGraph(initialState: Partial<TradingState>, threadId: string) {
  const config = { configurable: { thread_id: threadId } };
  
  const finalState = await appGraph.invoke(initialState, config);
  return finalState as TradingState;
}
