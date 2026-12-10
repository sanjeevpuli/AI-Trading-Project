import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getAuthoritativePrices } from "@/lib/services/marketDataCache";
import { calculatePortfolioStats } from "@/lib/services/portfolioService";

export async function GET(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [dbPortfolio, dbTrades, activePositions, dbWatchlist, dbMetrics] = await Promise.all([
      prisma.portfolio.findUnique({
        where: { userId: user.id },
      }),
      prisma.trade.findMany({
        where: { userId: user.id },
        orderBy: { exitTime: "desc" },
        take: 50,
      }),
      prisma.position.findMany({
        where: { userId: user.id },
      }),
      prisma.watchlist.findUnique({
        where: { userId: user.id },
      }),
      prisma.portfolioMetrics.findMany({
        where: { userId: user.id },
        orderBy: { timestamp: "asc" },
        take: 100,
      })
    ]);

    // Calculate authoritative MTM PnL on the backend
    const symbols = Array.from(new Set(activePositions.map((pos) => pos.symbol)));
    const authoritativePrices = await getAuthoritativePrices(symbols);

    let totalUnrealizedPnL = 0;
    const evaluatedPositions = activePositions.map((pos) => {
      const currentPrice = authoritativePrices[pos.symbol] || pos.currentPrice;
      
      let pnl = 0;
      if (pos.type === "LONG") {
        pnl = (currentPrice - pos.entryPrice) * pos.amount;
      } else {
        pnl = (pos.entryPrice - currentPrice) * pos.amount;
      }

      const costBasis = pos.entryPrice * pos.amount;
      const pnlPercentage = costBasis > 0 ? (pnl / costBasis) * 100 : 0;

      totalUnrealizedPnL += pnl;

      return {
        id: pos.id,
        symbol: pos.symbol,
        type: pos.type,
        entryPrice: pos.entryPrice,
        currentPrice: currentPrice, // Use backend's latest validated price
        amount: pos.amount,
        pnl: pnl,
        pnlPercentage: pnlPercentage,
        stopLoss: pos.stopLoss,
        takeProfit: pos.takeProfit,
        timestamp: pos.timestamp.toISOString(),
      };
    });

    const mappedHistory = dbTrades.map((t) => ({
      id: t.id,
      userId: t.userId,
      symbol: t.symbol,
      type: t.type as "LONG" | "SHORT",
      entryPrice: t.entryPrice,
      exitPrice: t.exitPrice,
      amount: t.amount,
      pnl: t.pnl,
      pnlPercentage: t.pnlPercentage,
      exitReason: t.exitReason as "MANUAL" | "STOP_LOSS" | "TAKE_PROFIT" | "LIQUIDATION",
      fee: t.fee,
      slippage: t.slippage,
      entryTime: t.entryTime.toISOString(),
      exitTime: t.exitTime.toISOString(),
      timestamp: t.exitTime.toISOString(),
    }));

    const mappedMetrics = dbMetrics.map((m) => ({
      timestamp: m.timestamp.toISOString(),
      totalValue: m.totalValue,
      cash: m.cash,
      realizedPnL: m.realizedPnL,
      unrealizedPnL: m.unrealizedPnL,
      drawDown: m.drawDown,
    }));

    const computedStats = dbPortfolio
      ? calculatePortfolioStats(
          dbPortfolio.cash,
          evaluatedPositions.map((pos) => ({
            ...pos,
            type: pos.type as "LONG" | "SHORT",
            stopLoss: pos.stopLoss ?? undefined,
            takeProfit: pos.takeProfit ?? undefined,
          })),
          mappedHistory,
          mappedMetrics
        )
      : null;

    return NextResponse.json({
      portfolio: dbPortfolio && computedStats ? {
        balance: dbPortfolio.cash,
        startingBalance: 100000.0,
        unrealizedPnL: totalUnrealizedPnL, // Authoritative Live PnL
        realizedPnL: dbPortfolio.realizedPnL,
        netExposure: computedStats.exposure,
        winRate: computedStats.winRate,
        sharpeRatio: computedStats.sharpeRatio,
        maxDrawdown: computedStats.maxDrawdown,
        systemLeverage: computedStats.leverage,
        netBeta: computedStats.netBeta,
        valueAtRisk: computedStats.valueAtRisk,
        equityCurve: computedStats.equityCurve,
        totalValue: computedStats.totalValue,
        timestamp: new Date().toISOString(),
      } : null,
      activePositions: evaluatedPositions,
      executionHistory: mappedHistory,
      watchlist: dbWatchlist?.symbols || ["BTCUSDT", "ETHUSDT", "SOLUSDT"],
      metrics: mappedMetrics,
    }, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("GET /api/dashboard DB error:", error);
    return NextResponse.json({ error: "Failed to fetch dashboard data" }, { status: 500 });
  }
}
