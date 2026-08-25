import { z } from "zod";
import { TradingState } from "../state";
import { getStructuredLLM } from "../llm";

const RiskOutputSchema = z.object({
  recommended_size_pct: z.number().min(0).max(100),
  qualitative_risk: z.string(),
  veto: z.boolean(),
});

export async function riskNode(state: TradingState) {
  try {
    const llm = getStructuredLLM(RiskOutputSchema);
    const systemPrompt = `You are an expert AI Risk Manager.
Your ONLY job is to interpret deterministic portfolio metrics and output a structured JSON response identifying qualitative risk and recommending a position size.
If maxDrawdown is 0 and exposure is 0, the portfolio is in perfect health. You MUST set 'veto' to false and recommend a position size > 0.
If drawdown is actually high or exposure is actually dangerous, you must reduce the recommended size or veto the trade entirely.`;

    const userPrompt = `
Analyze the following portfolio state:

${JSON.stringify(state.portfolioState, null, 2)}

Market Regime Context:
${JSON.stringify(state.regimeAnalysis, null, 2)}

Determine a recommended position size percentage (0-100), provide qualitative risk commentary, and set 'veto' to true if the portfolio is in too much danger to take any new positions.`;

    const response = await llm.invoke([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ], { signal: AbortSignal.timeout(60000) });

    // Deterministic override for LLM hallucinations
    if (state.portfolioState.drawdown === 0 && state.portfolioState.exposure === 0) {
      response.veto = false;
      if (response.recommended_size_pct === 0) {
        response.recommended_size_pct = 10;
      }
    }

    return { aiRiskAnalysis: response };
  } catch (error) {
    console.error("Risk Node failed:", error);
    return {
      aiRiskAnalysis: {
        recommended_size_pct: 0,
        qualitative_risk: "Risk analysis unavailable due to LLM error. Enforcing maximum safety (veto).",
        veto: true,
      }
    };
  }
}
