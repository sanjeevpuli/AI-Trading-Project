import { z } from "zod";
import { TradingState } from "../state";
import { getStructuredLLM } from "../llm";

const CoordinatorOutputSchema = z.object({
  action: z.enum(["BUY", "SELL", "HOLD"]),
  symbol: z.string(),
  recommendedRiskPct: z.number().nullable(),
  confidence: z.number().min(0).max(100),
  thesis: z.string(),
  supporting_evidence: z.array(z.string()),
  conflicting_evidence: z.array(z.string()),
  risk_factors: z.array(z.string()),
});

export async function coordinatorNode(state: TradingState) {
  try {
    // Immediate short-circuit if Risk Agent vetoes
    if (state.aiRiskAnalysis?.veto) {
      return {
        coordinatorDecision: {
          action: "HOLD" as const,
          symbol: state.symbol,
          recommendedRiskPct: 0,
          confidence: 100,
          thesis: "Trade vetoed by AI Risk Agent due to dangerous portfolio conditions.",
          supporting_evidence: [],
          conflicting_evidence: [],
          risk_factors: [state.aiRiskAnalysis.qualitative_risk],
        }
      };
    }

    const llm = getStructuredLLM(CoordinatorOutputSchema);
    const systemPrompt = `You are the Lead Coordinator AI for an autonomous trading system.
Your job is to synthesize analyses from the Technical, Sentiment, Market Regime, and Risk agents.
You must output a structured trade proposal.
If there are strong disagreements between Technical and Sentiment, you should lean towards HOLD unless the Regime and Risk context heavily favors one side.
Your recommendedRiskPct is ADVISORY ONLY. The deterministic Risk Engine will calculate the final quantity.
CRITICAL: Do NOT repeat sentences. Keep your 'thesis' extremely brief (maximum 2 sentences).`;

    const userPrompt = `
Synthesize the following agent analyses into a final decision for ${state.symbol}:

Regime Analysis:
${JSON.stringify(state.regimeAnalysis, null, 2)}

Technical Analysis:
${JSON.stringify(state.technicalAnalysis, null, 2)}

Sentiment Analysis:
${JSON.stringify(state.sentimentAnalysis, null, 2)}

Risk Analysis:
${JSON.stringify(state.aiRiskAnalysis, null, 2)}

Output your final structured trade proposal.`;

    const response = await llm.invoke([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ], { signal: AbortSignal.timeout(60000) });

    // Ensure the symbol matches the state to prevent hallucination of random symbols
    response.symbol = state.symbol;

    return { coordinatorDecision: response };
  } catch (error) {
    console.error("Coordinator Node failed:", error);
    return {
      coordinatorDecision: {
        action: "HOLD" as const,
        symbol: state.symbol,
        recommendedRiskPct: 0,
        confidence: 0,
        thesis: "Coordinator analysis failed due to LLM error. Defaulting to HOLD.",
        supporting_evidence: [],
        conflicting_evidence: [],
        risk_factors: ["System Failure"],
      }
    };
  }
}
