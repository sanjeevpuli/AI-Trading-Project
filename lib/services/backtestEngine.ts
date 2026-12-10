import type { Trade, Position, Portfolio } from "@/lib/types/trading";
import { coordinateAgentConsensus } from "./agentCoordinator";
import { calculateEMA, calculateRSI, calculateMACD } from "@/lib/indicators";

export interface BacktestCandle {
  time: string;
  close: number;
}

export interface BacktestResult {
  portfolio: Portfolio;
  trades: Trade[];
  dataSource: "LIVE_BINANCE" | "DEMO_FALLBACK";
  metrics: {
    totalTrades: number;
    totalReturn: number;
    totalReturnPct: number;
    winRate: number;
    profitFactor: number;
    maxDrawdown: number;
    sharpeRatio: number;
    totalFees: number;
    totalSlippage: number;
  };
}

export type StrategyType =
  | "MA_CROSSOVER"
  | "RSI_STRATEGY"
  | "MACD_STRATEGY"
  | "AI_CONSENSUS";

/**
 * Simulate a backtest over historical or demo price candles.
 * 100% in-memory execution. Calculates all metrics from actual simulated trades.
 */
export async function runBacktest(
  symbol: string,
  candles: BacktestCandle[] | number[],
  initialCapital: number,
  strategyType: StrategyType,
  options?: { feePct?: number; slippagePct?: number; dataSource?: "LIVE_BINANCE" | "DEMO_FALLBACK" }
): Promise<BacktestResult> {
  const normalizedCandles: BacktestCandle[] = candles.map((c, idx) =>
    typeof c === "number" ? { time: `Bar ${idx + 1}`, close: c } : c
  );
  const prices = normalizedCandles.map((c) => c.close);

  const feeRate = (options?.feePct ?? 0.04) / 100; // 0.04% per side
  const slippageRate = (options?.slippagePct ?? 0.03) / 100; // 0.03% per side

  const portfolio: Portfolio = {
    id: "backtest",
    totalValue: initialCapital,
    cash: initialCapital,
    unrealizedPnL: 0,
    realizedPnL: 0,
    winRate: 0,
    sharpeRatio: 0,
    maxDrawdown: 0,
    leverage: 1,
    exposure: 0,
    netBeta: 0,
    valueAtRisk: 0,
    equityCurve: [],
  };

  const trades: Trade[] = [];
  let currentPosition: (Position & { entryFee: number; entrySlippage: number }) | null = null;
  let peakEquity = initialCapital;
  let maxDrawdown = 0;
  let totalFees = 0;
  let totalSlippage = 0;

  const emaFast = calculateEMA(prices, 12);
  const emaSlow = calculateEMA(prices, 26);
  const rsi14 = calculateRSI(prices, 14);
  const macd = calculateMACD(prices, 12, 26, 9);

  const startIndex = Math.min(35, Math.max(15, Math.floor(prices.length * 0.15)));

  for (let i = startIndex; i < prices.length; i++) {
    const currentPrice = prices[i];
    const barTime = normalizedCandles[i].time;
    let action: "BUY" | "SELL" | "HOLD" = "HOLD";

    if (strategyType === "MA_CROSSOVER") {
      const f = emaFast[i];
      const s = emaSlow[i];
      const pf = emaFast[i - 1];
      const ps = emaSlow[i - 1];
      if (!isNaN(f) && !isNaN(s) && !isNaN(pf) && !isNaN(ps)) {
        if (pf <= ps && f > s) action = "BUY";
        else if (pf >= ps && f < s) action = "SELL";
      }
    } else if (strategyType === "RSI_STRATEGY") {
      const currRsi = rsi14[i];
      const prevRsi = rsi14[i - 1];
      if (!isNaN(currRsi) && !isNaN(prevRsi)) {
        if (prevRsi < 35 && currRsi >= 35) action = "BUY";
        else if (currRsi <= 30) action = "BUY";
        else if (currRsi >= 68) action = "SELL";
      }
    } else if (strategyType === "MACD_STRATEGY") {
      const currHist = macd.histogram[i];
      const prevHist = macd.histogram[i - 1];
      if (!isNaN(currHist) && !isNaN(prevHist)) {
        if (prevHist <= 0 && currHist > 0) action = "BUY";
        else if (prevHist >= 0 && currHist < 0) action = "SELL";
      }
    } else if (strategyType === "AI_CONSENSUS") {
      const slice = prices.slice(Math.max(0, i - 60), i + 1);
      const decision = coordinateAgentConsensus(symbol, slice, maxDrawdown, currentPosition ? 100 : 0);
      action = decision.action;
    }

    if (action === "BUY" && !currentPosition && portfolio.cash > 10) {
      const entrySlippagePerUnit = currentPrice * slippageRate;
      const fillEntryPrice = currentPrice + entrySlippagePerUnit;
      const allocatableCash = portfolio.cash / (1 + feeRate);
      const amount = allocatableCash / fillEntryPrice;
      const entryFee = allocatableCash * feeRate;
      const entrySlippageCost = entrySlippagePerUnit * amount;

      totalFees += entryFee;
      totalSlippage += entrySlippageCost;
      portfolio.cash = 0;

      currentPosition = {
        id: `pos-${i}`,
        symbol,
        type: "LONG",
        entryPrice: fillEntryPrice,
        currentPrice,
        amount,
        timestamp: barTime,
        pnl: 0,
        pnlPercentage: 0,
        entryFee,
        entrySlippage: entrySlippageCost,
      };
    } else if (action === "SELL" && currentPosition) {
      const exitSlippagePerUnit = currentPrice * slippageRate;
      const fillExitPrice = currentPrice - exitSlippagePerUnit;
      const grossProceeds = currentPosition.amount * fillExitPrice;
      const exitFee = grossProceeds * feeRate;
      const exitSlippageCost = exitSlippagePerUnit * currentPosition.amount;

      totalFees += exitFee;
      totalSlippage += exitSlippageCost;

      const netProceeds = grossProceeds - exitFee;
      const costBasis = currentPosition.amount * currentPosition.entryPrice + currentPosition.entryFee;
      const netPnl = netProceeds - costBasis;
      const pnlPct = costBasis > 0 ? (netPnl / costBasis) * 100 : 0;

      portfolio.cash += netProceeds;

      trades.push({
        id: `trade-${i}`,
        userId: "backtest",
        symbol,
        type: "LONG",
        entryPrice: currentPosition.entryPrice,
        exitPrice: fillExitPrice,
        amount: currentPosition.amount,
        pnl: netPnl,
        pnlPercentage: pnlPct,
        entryTime: currentPosition.timestamp,
        exitTime: barTime,
        exitReason: "MANUAL",
        fee: currentPosition.entryFee + exitFee,
        slippage: currentPosition.entrySlippage + exitSlippageCost,
      });

      currentPosition = null;
    }

    const currentEquity = currentPosition
      ? portfolio.cash + currentPosition.amount * currentPrice
      : portfolio.cash;

    portfolio.equityCurve.push({ time: barTime, value: Number(currentEquity.toFixed(2)) });

    if (currentEquity > peakEquity) peakEquity = currentEquity;
    const dd = peakEquity > 0 ? ((peakEquity - currentEquity) / peakEquity) * 100 : 0;
    if (dd > maxDrawdown) maxDrawdown = dd;
  }

  // Close open position on final bar
  if (currentPosition && prices.length > 0) {
    const finalPrice = prices[prices.length - 1];
    const finalTime = normalizedCandles[normalizedCandles.length - 1].time;
    const exitSlippagePerUnit = finalPrice * slippageRate;
    const fillExitPrice = finalPrice - exitSlippagePerUnit;
    const grossProceeds = currentPosition.amount * fillExitPrice;
    const exitFee = grossProceeds * feeRate;
    const exitSlippageCost = exitSlippagePerUnit * currentPosition.amount;

    totalFees += exitFee;
    totalSlippage += exitSlippageCost;

    const netProceeds = grossProceeds - exitFee;
    const costBasis = currentPosition.amount * currentPosition.entryPrice + currentPosition.entryFee;
    const netPnl = netProceeds - costBasis;

    portfolio.cash += netProceeds;
    trades.push({
      id: "trade-end",
      userId: "backtest",
      symbol,
      type: "LONG",
      entryPrice: currentPosition.entryPrice,
      exitPrice: fillExitPrice,
      amount: currentPosition.amount,
      pnl: netPnl,
      pnlPercentage: costBasis > 0 ? (netPnl / costBasis) * 100 : 0,
      entryTime: currentPosition.timestamp,
      exitTime: finalTime,
      exitReason: "MANUAL",
      fee: currentPosition.entryFee + exitFee,
      slippage: currentPosition.entrySlippage + exitSlippageCost,
    });
  }

  portfolio.totalValue = Number(portfolio.cash.toFixed(2));
  const totalReturn = portfolio.totalValue - initialCapital;
  const totalReturnPct = initialCapital > 0 ? (totalReturn / initialCapital) * 100 : 0;
  portfolio.realizedPnL = Number(totalReturn.toFixed(2));

  const winTrades = trades.filter((t) => t.pnl > 0);
  const lossTrades = trades.filter((t) => t.pnl <= 0);
  const grossProfit = winTrades.reduce((sum, t) => sum + t.pnl, 0);
  const grossLoss = Math.abs(lossTrades.reduce((sum, t) => sum + t.pnl, 0));

  const profitFactor = grossLoss === 0 ? (grossProfit > 0 ? 99.9 : 0) : grossProfit / grossLoss;
  const winRate = trades.length > 0 ? (winTrades.length / trades.length) * 100 : 0;

  let sharpeRatio = 0;
  if (trades.length >= 2) {
    const returns = trades.map((t) => t.pnlPercentage);
    const avg = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / returns.length;
    const stdDev = Math.sqrt(variance);
    sharpeRatio = stdDev === 0 ? 0 : avg / stdDev;
  }

  portfolio.winRate = winRate;
  portfolio.maxDrawdown = maxDrawdown;
  portfolio.sharpeRatio = sharpeRatio;

  return {
    portfolio,
    trades,
    dataSource: options?.dataSource ?? "LIVE_BINANCE",
    metrics: {
      totalTrades: trades.length,
      totalReturn: Number(totalReturn.toFixed(2)),
      totalReturnPct: Number(totalReturnPct.toFixed(2)),
      winRate: Number(winRate.toFixed(2)),
      profitFactor: Number(profitFactor.toFixed(2)),
      maxDrawdown: Number(maxDrawdown.toFixed(2)),
      sharpeRatio: Number(sharpeRatio.toFixed(2)),
      totalFees: Number(totalFees.toFixed(2)),
      totalSlippage: Number(totalSlippage.toFixed(2)),
    },
  };
}
