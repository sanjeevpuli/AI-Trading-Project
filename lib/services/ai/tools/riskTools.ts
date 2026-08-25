import { PortfolioStats } from "../../../types/trading";

export interface PortfolioMetrics {
  totalValue: number;
  cash: number;
  exposure: number;
  drawdown: number;
  unrealizedPnL: number;
}

/**
 * Extracts strictly deterministic portfolio metrics for the Risk Agent's qualitative analysis.
 * This guarantees the AI evaluates real backend truth, not hallucinated values.
 */
export function get_portfolio_metrics(stats: PortfolioStats): PortfolioMetrics {
  return {
    totalValue: stats.totalValue,
    cash: stats.cash,
    exposure: stats.exposure,
    drawdown: stats.maxDrawdown, // Representing current drawdown approximation
    unrealizedPnL: stats.unrealizedPnL
  };
}
