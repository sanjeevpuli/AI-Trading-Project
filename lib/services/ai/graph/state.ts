import { Annotation } from "@langchain/langgraph";
import { TechnicalIndicators, VolumeMetrics, PriceActionMetrics } from "../tools/technicalTools";
import { VolatilityMetrics } from "../tools/regimeTools";
import { PortfolioMetrics } from "../tools/riskTools";

export const TradingStateAnnotation = Annotation.Root({
  // Raw Data & Context
  symbol: Annotation<string>(),
  timeframe: Annotation<string>(),
  
  // Tool Results (Deterministic)
  marketData: Annotation<{ price: number; volume: number; timestamp: number }>(),
  technicalIndicators: Annotation<TechnicalIndicators>(),
  volumeMetrics: Annotation<VolumeMetrics>(),
  priceActionMetrics: Annotation<PriceActionMetrics>(),
  volatilityMetrics: Annotation<VolatilityMetrics>(),
  portfolioState: Annotation<PortfolioMetrics>(),
  sentimentEvidence: Annotation<string[] | "UNKNOWN">(),
  
  // Agent Analyses (LLM Outputs)
  regimeAnalysis: Annotation<{ regime: string; volatility_score: number; reasoning: string } | null>(),
  technicalAnalysis: Annotation<{ bias: "BUY" | "SELL" | "HOLD"; confidence: number; reasoning: string } | null>(),
  sentimentAnalysis: Annotation<{ bias: "BUY" | "SELL" | "HOLD" | "UNKNOWN"; confidence: number; reasoning: string } | null>(),
  aiRiskAnalysis: Annotation<{ recommended_size_pct: number; qualitative_risk: string; veto: boolean } | null>(),
  
  // Coordinator Decision
  coordinatorDecision: Annotation<{
    action: "BUY" | "SELL" | "HOLD";
    symbol: string;
    recommendedRiskPct: number | null;
    confidence: number;
    thesis: string;
    supporting_evidence: string[];
    conflicting_evidence: string[];
    risk_factors: string[];
  } | null>(),
});

export type TradingState = typeof TradingStateAnnotation.State;
