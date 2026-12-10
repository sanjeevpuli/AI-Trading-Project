import { prisma } from "@/lib/db";
import { OrderType, PositionType, ExitReason, Prisma } from "@prisma/client";
import { calculatePositionPnL } from "../tradingEngine";
import { getAuthoritativePrices, marketCache } from "./marketDataCache";
import { validatePaperTradeRisk } from "./riskManager";
import { calculatePortfolioStats } from "./portfolioService";

const TAKER_FEE_PCT = 0.04;

export function calculateSlippage(price: number): { percentage: number; amount: number } {
  const percentage = 0.02 + Math.random() * 0.06;
  const amount = (price * percentage) / 100;
  return { percentage, amount };
}

async function syncPortfolioMetrics(
  tx: Prisma.TransactionClient,
  userId: string,
  cash: number,
  realizedPnL: number
) {
  const [positions, trades, metricsHistory] = await Promise.all([
    tx.position.findMany({ where: { userId } }),
    tx.trade.findMany({ where: { userId }, orderBy: { exitTime: "asc" } }),
    tx.portfolioMetrics.findMany({ where: { userId }, orderBy: { timestamp: "asc" }, take: 100 }),
  ]);

  const stats = calculatePortfolioStats(
    cash,
    positions.map((p) => ({
      ...p,
      type: p.type as "LONG" | "SHORT",
      stopLoss: p.stopLoss ?? undefined,
      takeProfit: p.takeProfit ?? undefined,
      timestamp: p.timestamp.toISOString(),
    })),
    trades.map((t) => ({
      ...t,
      type: t.type as "LONG" | "SHORT",
      exitReason: t.exitReason as "MANUAL" | "STOP_LOSS" | "TAKE_PROFIT" | "LIQUIDATION",
      entryTime: t.entryTime.toISOString(),
      exitTime: t.exitTime.toISOString(),
    })),
    metricsHistory.map((m) => ({
      ...m,
      timestamp: m.timestamp.toISOString(),
    }))
  );

  await tx.portfolio.update({
    where: { userId },
    data: {
      cash,
      totalValue: stats.totalValue,
      unrealizedPnL: stats.unrealizedPnL,
      realizedPnL,
      winRate: stats.winRate,
      sharpeRatio: stats.sharpeRatio,
      maxDrawdown: stats.maxDrawdown,
      leverage: stats.leverage,
      exposure: stats.exposure,
      netBeta: stats.netBeta,
      valueAtRisk: stats.valueAtRisk,
      equityCurve: stats.equityCurve,
    },
  });

  await tx.portfolioMetrics.create({
    data: {
      userId,
      totalValue: stats.totalValue,
      cash,
      realizedPnL,
      unrealizedPnL: stats.unrealizedPnL,
      drawDown: stats.maxDrawdown,
    },
  });
}

export async function placeOrder(
  userId: string,
  orderData: {
    symbol: string;
    type: PositionType;
    orderType: OrderType;
    amount: number;
    price?: number;
    stopLoss?: number;
    takeProfit?: number;
  }
) {
  let executionMarketPrice = 0;
  const limitPrice = orderData.price;

  if (orderData.orderType === "MARKET") {
    const prices = await getAuthoritativePrices([orderData.symbol]);
    const price = prices[orderData.symbol];
    if (!price) {
      throw new Error(`Failed to fetch authoritative market price for ${orderData.symbol}. Order rejected.`);
    }
    const now = Date.now();
    const isMock = process.env.MOCK_MARKET_DATA === "true" || process.env.NODE_ENV === "test";
    if (!isMock && now - marketCache.lastUpdated > 60000) {
      throw new Error(`Market price for ${orderData.symbol} is too stale. Order rejected.`);
    }
    executionMarketPrice = price;
  } else {
    if (limitPrice === undefined) {
      throw new Error("LIMIT orders require a trigger price.");
    }
    executionMarketPrice = limitPrice;
  }

  // Run Risk Management validation BEFORE executing inside transaction
  const [prePortfolio, prePositions, preSettings, todayTrades] = await Promise.all([
    prisma.portfolio.findUnique({ where: { userId } }),
    prisma.position.findMany({ where: { userId } }),
    prisma.userSettings.findUnique({ where: { userId } }),
    prisma.trade.findMany({
      where: {
        userId,
        exitTime: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
      },
    }),
  ]);

  if (!prePortfolio) throw new Error("Portfolio not found");

  const mappedPositions = prePositions.map((p) => ({
    ...p,
    type: p.type as "LONG" | "SHORT",
    stopLoss: p.stopLoss ?? undefined,
    takeProfit: p.takeProfit ?? undefined,
    timestamp: p.timestamp.toISOString(),
  }));

  const dailyPnl =
    todayTrades.reduce((sum, t) => sum + t.pnl, 0) +
    prePositions.reduce((sum, p) => sum + p.pnl, 0);

  const riskResult = validatePaperTradeRisk(
    {
      symbol: orderData.symbol,
      type: orderData.type,
      amount: orderData.amount,
      price: executionMarketPrice,
      stopLoss: orderData.stopLoss,
      takeProfit: orderData.takeProfit,
    },
    prePortfolio.cash,
    mappedPositions,
    {
      dailyPnl,
      riskProfile: preSettings?.riskPreferences || "moderate",
    }
  );

  if (!riskResult.allowed) {
    await prisma.executionLog.create({
      data: {
        userId,
        level: "WARN",
        message: `Risk Rejected ${orderData.type} ${orderData.amount} ${orderData.symbol}`,
        details: riskResult.error || "Risk validation failed",
      },
    });
    await prisma.notification.create({
      data: {
        userId,
        title: `Order Rejected by Risk Guard (${orderData.symbol})`,
        message: riskResult.error || "Order exceeded risk management limits.",
        type: "RISK_ALERT",
      },
    });
    throw new Error(riskResult.error || "Order rejected by Risk Management.");
  }

  return await prisma.$transaction(
    async (tx) => {
      const portfolio = await tx.portfolio.findUnique({ where: { userId } });
      if (!portfolio) throw new Error("Portfolio not found");

      if (orderData.orderType === "LIMIT") {
        const order = await tx.order.create({
          data: {
            userId,
            symbol: orderData.symbol,
            type: orderData.type,
            orderType: orderData.orderType,
            status: "PENDING",
            amount: orderData.amount,
            price: limitPrice!,
            stopLoss: orderData.stopLoss,
            takeProfit: orderData.takeProfit,
          },
        });

        await tx.executionLog.create({
          data: {
            userId,
            level: "INFO",
            message: `Placed LIMIT ${orderData.type} order: ${orderData.amount} ${orderData.symbol} @ $${limitPrice!.toFixed(2)}`,
            details: `Risk validated. Projected exposure: ${riskResult.projectedExposurePct}%`,
          },
        });

        return { success: true, order, portfolio, riskValidation: riskResult };
      }

      const { amount: slippageAmount } = calculateSlippage(executionMarketPrice);
      const executionPrice =
        orderData.type === "LONG"
          ? executionMarketPrice + slippageAmount
          : executionMarketPrice - slippageAmount;

      const positionSizeUsd = orderData.amount * executionPrice;
      const fee = (positionSizeUsd * TAKER_FEE_PCT) / 100;
      const totalCost = positionSizeUsd + fee;

      if (portfolio.cash < totalCost) {
        throw new Error(
          `Insufficient cash. Required: $${totalCost.toFixed(2)}, Available: $${portfolio.cash.toFixed(2)}`
        );
      }

      const existingPosition = await tx.position.findFirst({
        where: { userId, symbol: orderData.symbol },
      });

      let position;
      if (existingPosition) {
        if (existingPosition.type !== orderData.type) {
          throw new Error("Opposing position already exists. Close it first.");
        }
        const newAmount = existingPosition.amount + orderData.amount;
        const newCostBasis =
          existingPosition.entryPrice * existingPosition.amount + executionPrice * orderData.amount;
        const newEntryPrice = newCostBasis / newAmount;

        position = await tx.position.update({
          where: { id: existingPosition.id },
          data: {
            amount: newAmount,
            entryPrice: newEntryPrice,
            currentPrice: executionMarketPrice,
            stopLoss: orderData.stopLoss ?? existingPosition.stopLoss,
            takeProfit: orderData.takeProfit ?? existingPosition.takeProfit,
          },
        });
      } else {
        position = await tx.position.create({
          data: {
            userId,
            symbol: orderData.symbol,
            type: orderData.type,
            entryPrice: executionPrice,
            currentPrice: executionMarketPrice,
            amount: orderData.amount,
            stopLoss: orderData.stopLoss,
            takeProfit: orderData.takeProfit,
          },
        });
      }

      const newCash = portfolio.cash - totalCost;
      await syncPortfolioMetrics(tx, userId, newCash, portfolio.realizedPnL);

      const updatedPortfolio = await tx.portfolio.findUnique({ where: { userId } });

      const order = await tx.order.create({
        data: {
          userId,
          symbol: orderData.symbol,
          type: orderData.type,
          orderType: orderData.orderType,
          status: "FILLED",
          amount: orderData.amount,
          price: executionPrice,
          stopLoss: orderData.stopLoss,
          takeProfit: orderData.takeProfit,
        },
      });

      await tx.executionLog.create({
        data: {
          userId,
          level: "INFO",
          message: `Filled MARKET ${orderData.type}: ${orderData.amount} ${orderData.symbol} @ $${executionPrice.toFixed(2)}`,
          details: `Fee: $${fee.toFixed(2)} | Slippage: $${slippageAmount.toFixed(4)} | Projected exposure: ${riskResult.projectedExposurePct}%`,
        },
      });

      await tx.notification.create({
        data: {
          userId,
          title: `Paper Trade Executed: ${orderData.type} ${orderData.symbol}`,
          message: `Opened ${orderData.amount} ${orderData.symbol} @ $${executionPrice.toFixed(2)} (Fee $${fee.toFixed(2)}).`,
          type: "TRADE_EXECUTED",
        },
      });

      return { success: true, order, position, portfolio: updatedPortfolio, riskValidation: riskResult };
    },
    { maxWait: 20000, timeout: 20000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}

export async function closePosition(
  userId: string,
  positionId: string,
  exitPrice: number | undefined,
  reason: ExitReason
) {
  return await prisma.$transaction(
    async (tx) => {
      const position = await tx.position.findUnique({ where: { id: positionId } });
      if (!position || position.userId !== userId) throw new Error("Position not found");

      const portfolio = await tx.portfolio.findUnique({ where: { userId } });
      if (!portfolio) throw new Error("Portfolio not found");

      let executionExitPrice = exitPrice;

      if (executionExitPrice === undefined) {
        const prices = await getAuthoritativePrices([position.symbol]);
        const fetchedPrice = prices[position.symbol];
        if (!fetchedPrice) {
          throw new Error(`Failed to fetch authoritative market price for ${position.symbol}. Close rejected.`);
        }
        const now = Date.now();
        const isMock = process.env.MOCK_MARKET_DATA === "true" || process.env.NODE_ENV === "test";
        if (!isMock && now - marketCache.lastUpdated > 60000) {
          throw new Error(`Market price for ${position.symbol} is too stale. Close rejected.`);
        }
        executionExitPrice = fetchedPrice;
      }

      const { amount: exitSlippageAmount } = calculateSlippage(executionExitPrice);
      const finalExitPrice =
        position.type === "LONG"
          ? executionExitPrice - exitSlippageAmount
          : executionExitPrice + exitSlippageAmount;

      const exitPositionSizeUsd = position.amount * finalExitPrice;
      const fee = (exitPositionSizeUsd * TAKER_FEE_PCT) / 100;

      const { pnl, pnlPercentage } = calculatePositionPnL(
        position.type,
        position.entryPrice,
        finalExitPrice,
        position.amount
      );
      const netPnl = pnl - fee;
      const costBasis = position.entryPrice * position.amount;
      const cashReturn = costBasis + netPnl;

      const trade = await tx.trade.create({
        data: {
          userId,
          symbol: position.symbol,
          type: position.type,
          entryPrice: position.entryPrice,
          exitPrice: finalExitPrice,
          amount: position.amount,
          pnl: netPnl,
          pnlPercentage: costBasis > 0 ? (netPnl / costBasis) * 100 : pnlPercentage,
          entryTime: position.timestamp,
          exitTime: new Date(),
          exitReason: reason,
          fee,
          slippage: exitSlippageAmount,
        },
      });

      await tx.position.delete({ where: { id: positionId } });

      const newCash = portfolio.cash + cashReturn;
      const newRealizedPnL = portfolio.realizedPnL + netPnl;

      await syncPortfolioMetrics(tx, userId, newCash, newRealizedPnL);
      const updatedPortfolio = await tx.portfolio.findUnique({ where: { userId } });

      await tx.executionLog.create({
        data: {
          userId,
          level: reason === "LIQUIDATION" ? "WARN" : "INFO",
          message: `Closed ${position.type} ${position.amount} ${position.symbol} (${reason}) | P&L: ${netPnl >= 0 ? "+" : ""}$${netPnl.toFixed(2)}`,
          details: `Entry $${position.entryPrice.toFixed(2)} -> Exit $${finalExitPrice.toFixed(2)} | Fee $${fee.toFixed(2)}`,
        },
      });

      const notifType =
        reason === "STOP_LOSS"
          ? "STOP_LOSS"
          : reason === "TAKE_PROFIT"
          ? "TAKE_PROFIT"
          : reason === "LIQUIDATION"
          ? "RISK_ALERT"
          : "POSITION_CLOSED";

      await tx.notification.create({
        data: {
          userId,
          title: `Position Closed (${reason}): ${position.symbol}`,
          message: `Closed ${position.amount} ${position.symbol} @ $${finalExitPrice.toFixed(2)} | Realized P&L: ${netPnl >= 0 ? "+" : ""}$${netPnl.toFixed(2)}.`,
          type: notifType,
        },
      });

      return { success: true, trade, portfolio: updatedPortfolio, pnl: netPnl };
    },
    { maxWait: 20000, timeout: 20000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}
