import { Position } from "../types/trading";

const MAX_LEVERAGE = 3.0; // Max allowed leverage 3x
const MAX_SINGLE_EXPOSURE_PCT = 50; // Max 50% single perp contract concentration
const MAX_TOTAL_EXPOSURE_PCT = 85; // Max 85% total perp contract allocation
const MAINTENANCE_MARGIN_PCT = 10; // Maintenance margin is 10% of total position size

export interface RiskCheckItem {
  rule: string;
  passed: boolean;
  detail: string;
}

export interface RiskValidationResult {
  allowed: boolean;
  error?: string;
  riskRewardRatio: number | null;
  riskPerTradePct: number | null;
  projectedExposurePct: number;
  projectedLeverage: number;
  recommendedMaxAmount: number;
  checks: RiskCheckItem[];
}

export function getRiskProfileLimits(profile: string = "moderate") {
  switch (profile) {
    case "conservative":
      return { maxRiskPerTradePct: 3.0, maxDailyLossPct: 5.0, maxSingleExposurePct: 35.0, maxTotalExposurePct: 70.0 };
    case "aggressive":
      return { maxRiskPerTradePct: 10.0, maxDailyLossPct: 12.0, maxSingleExposurePct: 50.0, maxTotalExposurePct: 85.0 };
    case "moderate":
    default:
      return { maxRiskPerTradePct: 5.0, maxDailyLossPct: 8.0, maxSingleExposurePct: MAX_SINGLE_EXPOSURE_PCT, maxTotalExposurePct: MAX_TOTAL_EXPOSURE_PCT };
  }
}

export function validatePaperTradeRisk(
  order: {
    symbol: string;
    type: "LONG" | "SHORT";
    amount: number;
    price: number;
    stopLoss?: number;
    takeProfit?: number;
  },
  cash: number,
  positions: Position[],
  options?: { dailyPnl?: number; riskProfile?: string }
): RiskValidationResult {
  const limits = getRiskProfileLimits(options?.riskProfile || "moderate");
  const checks: RiskCheckItem[] = [];

  if (!order.amount || order.amount <= 0 || !order.price || order.price <= 0) {
    return {
      allowed: false,
      error: "Invalid order amount or price.",
      riskRewardRatio: null,
      riskPerTradePct: null,
      projectedExposurePct: 0,
      projectedLeverage: 0,
      recommendedMaxAmount: 0,
      checks: [{ rule: "Order Inputs", passed: false, detail: "Amount and price must be positive" }],
    };
  }

  const orderValue = order.amount * order.price;
  let currentUnrealizedPnL = 0;
  let currentTotalPositionValue = 0;
  let singleAssetPositionValue = 0;

  positions.forEach((pos) => {
    currentUnrealizedPnL += pos.pnl;
    const posValue = pos.entryPrice * pos.amount;
    currentTotalPositionValue += posValue;
    if (pos.symbol === order.symbol) {
      singleAssetPositionValue += posValue;
    }
  });

  const currentEquity = cash + currentUnrealizedPnL;
  if (currentEquity <= 0) {
    return {
      allowed: false,
      error: "Portfolio equity is depleted. Cannot open new positions.",
      riskRewardRatio: null,
      riskPerTradePct: null,
      projectedExposurePct: 100,
      projectedLeverage: MAX_LEVERAGE,
      recommendedMaxAmount: 0,
      checks: [{ rule: "Portfolio Equity", passed: false, detail: "Equity <= $0" }],
    };
  }

  const newTotalPositionValue = currentTotalPositionValue + orderValue;
  const newSingleAssetPositionValue = singleAssetPositionValue + orderValue;
  const estimatedLeverage = newTotalPositionValue / currentEquity;
  const singleExposurePct = (newSingleAssetPositionValue / currentEquity) * 100;
  const totalExposurePct = (newTotalPositionValue / currentEquity) * 100;

  // 1. Daily Loss Limit
  const dailyPnl = options?.dailyPnl ?? currentUnrealizedPnL;
  const dailyLossPct = dailyPnl < 0 ? (-dailyPnl / currentEquity) * 100 : 0;
  const dailyLossPassed = dailyLossPct < limits.maxDailyLossPct;
  checks.push({
    rule: "Daily Loss Limit",
    passed: dailyLossPassed,
    detail: `${dailyLossPct.toFixed(2)}% used / ${limits.maxDailyLossPct}% max`,
  });

  // 2. Max Leverage
  const leveragePassed = estimatedLeverage <= MAX_LEVERAGE;
  checks.push({
    rule: "Leverage Cap",
    passed: leveragePassed,
    detail: `${estimatedLeverage.toFixed(2)}x / ${MAX_LEVERAGE.toFixed(1)}x max`,
  });

  // 3. Single Asset Concentration
  const singleCapPassed = singleExposurePct <= limits.maxSingleExposurePct;
  checks.push({
    rule: "Single Position Exposure",
    passed: singleCapPassed,
    detail: `${singleExposurePct.toFixed(1)}% / ${limits.maxSingleExposurePct}% max`,
  });

  // 4. Total Portfolio Exposure
  const totalCapPassed = totalExposurePct <= limits.maxTotalExposurePct;
  checks.push({
    rule: "Total Portfolio Exposure",
    passed: totalCapPassed,
    detail: `${totalExposurePct.toFixed(1)}% / ${limits.maxTotalExposurePct}% max`,
  });

  // 5. Stop-Loss & Take-Profit Validation
  let slTpPassed = true;
  let slTpDetail = "No SL/TP attached";
  let riskPerTradePct: number | null = null;
  let riskRewardRatio: number | null = null;

  if (order.stopLoss !== undefined) {
    const validSl =
      order.type === "LONG"
        ? order.stopLoss > 0 && order.stopLoss < order.price
        : order.stopLoss > order.price;
    if (!validSl) {
      slTpPassed = false;
      slTpDetail =
        order.type === "LONG"
          ? "Stop-Loss for LONG must be below entry price"
          : "Stop-Loss for SHORT must be above entry price";
    } else {
      const stopDistance = Math.abs(order.price - order.stopLoss);
      const riskUsd = stopDistance * order.amount;
      riskPerTradePct = Number(((riskUsd / currentEquity) * 100).toFixed(2));
      if (riskPerTradePct > limits.maxRiskPerTradePct) {
        slTpPassed = false;
        slTpDetail = `Risk per trade ${riskPerTradePct}% exceeds ${limits.maxRiskPerTradePct}% cap`;
      } else {
        slTpDetail = `SL valid (Risk ${riskPerTradePct}% of equity)`;
      }
    }
  }

  if (order.takeProfit !== undefined) {
    const validTp =
      order.type === "LONG"
        ? order.takeProfit > order.price
        : order.takeProfit > 0 && order.takeProfit < order.price;
    if (!validTp) {
      slTpPassed = false;
      slTpDetail =
        order.type === "LONG"
          ? "Take-Profit for LONG must be above entry price"
          : "Take-Profit for SHORT must be below entry price";
    }
  }

  if (order.stopLoss !== undefined && order.takeProfit !== undefined && slTpPassed) {
    const riskDist = Math.abs(order.price - order.stopLoss);
    const rewardDist = Math.abs(order.takeProfit - order.price);
    riskRewardRatio = riskDist > 0 ? Number((rewardDist / riskDist).toFixed(2)) : null;
    if (riskRewardRatio !== null) {
      slTpDetail = `R/R ${riskRewardRatio}:1 · Risk ${riskPerTradePct ?? 0}%`;
    }
  }

  checks.push({
    rule: "Stop-Loss & Risk/Reward",
    passed: slTpPassed,
    detail: slTpDetail,
  });

  // Recommended max position size respecting exposure & risk caps
  const availableSingleUsd = Math.max(0, (limits.maxSingleExposurePct / 100) * currentEquity - singleAssetPositionValue);
  const availableTotalUsd = Math.max(0, (limits.maxTotalExposurePct / 100) * currentEquity - currentTotalPositionValue);
  let maxNotionalAllowed = Math.min(availableSingleUsd, availableTotalUsd, cash);
  if (order.stopLoss !== undefined && Math.abs(order.price - order.stopLoss) > 0) {
    const stopPct = Math.abs(order.price - order.stopLoss) / order.price;
    const riskCappedUsd = ((limits.maxRiskPerTradePct / 100) * currentEquity) / stopPct;
    maxNotionalAllowed = Math.min(maxNotionalAllowed, riskCappedUsd);
  }
  const recommendedMaxAmount = Number(Math.max(0, maxNotionalAllowed / order.price).toFixed(6));

  const failedCheck = checks.find((c) => !c.passed);

  return {
    allowed: !failedCheck,
    error: failedCheck ? `Risk validation rejected (${failedCheck.rule}): ${failedCheck.detail}` : undefined,
    riskRewardRatio,
    riskPerTradePct,
    projectedExposurePct: Number(totalExposurePct.toFixed(2)),
    projectedLeverage: Number(estimatedLeverage.toFixed(2)),
    recommendedMaxAmount,
    checks,
  };
}

/**
 * Validates if an order complies with the strict risk limits of the platform.
 */
export function validateOrderExecution(
  order: { symbol: string; type: "LONG" | "SHORT"; amount: number; price: number; stopLoss?: number; takeProfit?: number },
  cash: number,
  positions: Position[],
  options?: { dailyPnl?: number; riskProfile?: string }
): { allowed: boolean; error?: string } {
  const result = validatePaperTradeRisk(order, cash, positions, options);
  return { allowed: result.allowed, error: result.error };
}

/**
 * Checks if the portfolio has hit a margin call / liquidation threshold.
 * Returns true if maintenance margin requirement is breached by unrealized losses.
 */
export function checkMarginLiquidation(
  cash: number,
  positions: Position[]
): { liquidateAll: boolean; message?: string } {
  if (positions.length === 0) return { liquidateAll: false };

  let unrealizedPnL = 0;
  let totalPositionValue = 0;

  positions.forEach((pos) => {
    unrealizedPnL += pos.pnl;
    totalPositionValue += pos.currentPrice * pos.amount; // Mark-to-market total position size
  });

  const totalEquity = cash + unrealizedPnL;
  const maintenanceMarginRequired = (totalPositionValue * MAINTENANCE_MARGIN_PCT) / 100;

  if (totalEquity < maintenanceMarginRequired) {
    return {
      liquidateAll: true,
      message: `MARGIN LIQUIDATION TRIGGERED: Portfolio Equity ($${totalEquity.toFixed(
        2
      )}) fell below Maintenance Margin requirement ($${maintenanceMarginRequired.toFixed(
        2
      )}) (${MAINTENANCE_MARGIN_PCT}% of total open positions).`,
    };
  }

  return { liquidateAll: false };
}

/**
 * Calculates the final executable quantity for a trade proposed by the AI layer.
 */
export function calculateExecutableQuantity(
  symbol: string,
  type: "BUY" | "SELL",
  currentPrice: number,
  cash: number,
  positions: Position[],
  recommendedRiskPct: number | null
): { quantity: number; error?: string } {
  if (currentPrice <= 0) {
    return { quantity: 0, error: "Invalid current price." };
  }

  let currentUnrealizedPnL = 0;
  positions.forEach((pos) => {
    currentUnrealizedPnL += pos.pnl;
  });

  const currentEquity = cash + currentUnrealizedPnL;
  if (currentEquity <= 0) {
    return { quantity: 0, error: "Portfolio equity is depleted." };
  }

  let targetRiskPct = recommendedRiskPct !== null ? recommendedRiskPct : 5;
  targetRiskPct = Math.min(Math.max(targetRiskPct, 1), 10);

  const targetOrderValue = (currentEquity * targetRiskPct) / 100;
  let quantity = targetOrderValue / currentPrice;

  let isValid = false;
  let finalError = "Order exceeds risk limits even after adjustment.";
  let iterations = 0;

  while (!isValid && quantity > 0 && iterations < 10) {
    const check = validateOrderExecution(
      { symbol, type: type === "BUY" ? "LONG" : "SHORT", amount: quantity, price: currentPrice },
      cash,
      positions
    );

    if (check.allowed) {
      isValid = true;
      finalError = "";
    } else {
      quantity = quantity * 0.9;
      finalError = check.error || "Risk limits exceeded.";
    }
    iterations++;
  }

  if (!isValid || quantity * currentPrice < 10) {
    return { quantity: 0, error: isValid ? "Order size too small after risk adjustment." : finalError };
  }

  return { quantity: Number(quantity.toFixed(6)) };
}
