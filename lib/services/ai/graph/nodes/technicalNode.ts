import { z } from "zod";
import { TradingState } from "../state";
import { getStructuredLLM } from "../llm";

const TechnicalOutputSchema = z.object({
  bias: z.enum(["BUY", "SELL", "HOLD"]),
  confidence: z.number().min(0).max(100),
  reasoning: z.string(),
});

export async function technicalNode(state: TradingState) {
  try {
    const llm = getStructuredLLM(TechnicalOutputSchema);
    const systemPrompt = `You are an expert crypto Technical Analysis AI.
Your ONLY job is to interpret deterministic technical data and output a structured JSON response.
Do NOT fabricate data. Rely strictly on the provided indicators.
Focus on trend continuation, momentum reversals, and volume confirmation.
CRITICAL: Do NOT repeat sentences. Keep your 'reasoning' extremely brief (maximum 2 sentences).`;

    const userPrompt = `
Analyze the following deterministic technical evidence for ${state.symbol} (${state.timeframe}):

1. PRICE ACTION:
${JSON.stringify(state.priceActionMetrics, null, 2)}

2. VOLUME:
${JSON.stringify(state.volumeMetrics, null, 2)}

3. INDICATORS (EMA, RSI, MACD, ATR):
${JSON.stringify(state.technicalIndicators, null, 2)}

Based on this evidence, determine if the technical bias is BUY, SELL, or HOLD, with a confidence score (0-100) and brief reasoning.`;

    const response = await llm.invoke([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ], { signal: AbortSignal.timeout(60000) });

    return { technicalAnalysis: response };
  } catch (error) {
    console.error("Technical Node failed:", error);
    // Graceful fallback if LLM times out or errors
    return {
      technicalAnalysis: {
        bias: "HOLD" as const,
        confidence: 0,
        reasoning: "Technical analysis unavailable due to LLM error.",
      }
    };
  }
}
