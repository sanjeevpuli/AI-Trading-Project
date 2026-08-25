import { OHLCV } from "./marketData";
import { get_technical_indicators } from "./technicalTools";

export interface VolatilityMetrics {
  atr: number;
  atrPercent: number;
  stdDev: number;
  bollingerWidth: number;
  suggestedRegime: "TRENDING_UP" | "TRENDING_DOWN" | "RANGING";
}

export function get_volatility_metrics(klines: OHLCV[]): VolatilityMetrics {
  if (klines.length < 20) {
    return { atr: 0, atrPercent: 0, stdDev: 0, bollingerWidth: 0, suggestedRegime: "RANGING" };
  }

  const { atr, price } = get_technical_indicators(klines);
  const atrPercent = price > 0 ? (atr / price) * 100 : 0;

  const prices = klines.map((k) => k.close);
  const recentPrices = prices.slice(-20);
  const mean = recentPrices.reduce((a, b) => a + b, 0) / 20;
  
  const squaredDiffs = recentPrices.map((p) => Math.pow(p - mean, 2));
  const variance = squaredDiffs.reduce((a, b) => a + b, 0) / 20;
  const stdDev = Math.sqrt(variance);

  const upperBand = mean + 2 * stdDev;
  const lowerBand = mean - 2 * stdDev;
  const bollingerWidth = mean > 0 ? ((upperBand - lowerBand) / mean) * 100 : 0;

  const firstPrice = recentPrices[0];
  const lastPrice = recentPrices[recentPrices.length - 1];
  let suggestedRegime: "TRENDING_UP" | "TRENDING_DOWN" | "RANGING" = "RANGING";
  if (lastPrice > firstPrice * 1.005) suggestedRegime = "TRENDING_UP";
  else if (lastPrice < firstPrice * 0.995) suggestedRegime = "TRENDING_DOWN";

  return { atr, atrPercent, stdDev, bollingerWidth, suggestedRegime };
}
