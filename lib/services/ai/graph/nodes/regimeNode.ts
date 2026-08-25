import { z } from "zod";
import { TradingState } from "../state";
import { getStructuredLLM } from "../llm";

const RegimeOutputSchema = z.object({
  regime: z.enum(["TRENDING_UP", "TRENDING_DOWN", "RANGING", "VOLATILE", "BLACK_SWAN"]),
  volatility_score: z.number().min(0).max(100),
  reasoning: z.string(),
});

export async function regimeNode(state: TradingState) {
  try {
    const llm = getStructuredLLM(RegimeOutputSchema);
    const systemPrompt = `You are an expert Market Regime Analysis AI.
Your ONLY job is to interpret deterministic volatility metrics and output a structured JSON response identifying the current market regime.
The regime sets the context for all other agents.`;

    const userPrompt = `
Analyze the following volatility metrics for ${state.symbol}:

${JSON.stringify(state.volatilityMetrics, null, 2)}

Your output MUST align with the 'suggestedRegime' provided in the metrics. Determine the market regime (TRENDING_UP, TRENDING_DOWN, RANGING, VOLATILE, BLACK_SWAN), assign a volatility score (0-100), and explain your reasoning.`;

    const response = await llm.invoke([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ], { signal: AbortSignal.timeout(60000) });

    return { regimeAnalysis: response };
  } catch (error) {
    console.error("Regime Node failed:", error);
    return {
      regimeAnalysis: {
        regime: "VOLATILE" as const, // Safest default assumption if unknown
        volatility_score: 100,
        reasoning: "Regime analysis unavailable due to LLM error. Defaulting to high volatility assumptions.",
      }
    };
  }
}
