import { z } from "zod";
import { TradingState } from "../state";
import { getStructuredLLM } from "../llm";

const SentimentOutputSchema = z.object({
  bias: z.enum(["BUY", "SELL", "HOLD", "UNKNOWN"]),
  confidence: z.number().min(0).max(100),
  reasoning: z.string(),
});

export async function sentimentNode(state: TradingState) {
  try {
    // If no evidence was found by the deterministic fetcher, explicitly return UNKNOWN.
    if (state.sentimentEvidence === "UNKNOWN" || state.sentimentEvidence.length === 0) {
      return {
        sentimentAnalysis: {
          bias: "UNKNOWN" as const,
          confidence: 0,
          reasoning: "No real-world news or sentiment evidence is available.",
        }
      };
    }

    const llm = getStructuredLLM(SentimentOutputSchema);
    const systemPrompt = `You are an expert crypto Sentiment Analysis AI.
Your ONLY job is to interpret the provided real-world news headlines and output a structured JSON response.
Do NOT fabricate news. Do NOT hallucinate events. 
Base your analysis STRICTLY on the headlines provided.`;

    const userPrompt = `
Analyze the following news headlines for ${state.symbol}:

${JSON.stringify(state.sentimentEvidence, null, 2)}

Based on this evidence, determine if the sentiment bias is BUY, SELL, or HOLD, with a confidence score (0-100) and brief reasoning explaining which headlines influenced your decision.`;

    const response = await llm.invoke([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ], { signal: AbortSignal.timeout(60000) });

    return { sentimentAnalysis: response };
  } catch (error) {
    console.error("Sentiment Node failed:", error);
    return {
      sentimentAnalysis: {
        bias: "UNKNOWN" as const,
        confidence: 0,
        reasoning: "Sentiment analysis unavailable due to LLM error.",
      }
    };
  }
}
