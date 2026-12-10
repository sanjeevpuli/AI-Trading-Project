import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { validatePaperTradeRisk, getRiskProfileLimits } from "@/lib/services/riskManager";

export async function GET(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [settings, logs, positions, todayTrades] = await Promise.all([
      prisma.userSettings.findUnique({ where: { userId: user.id } }),
      prisma.executionLog.findMany({
        where: { userId: user.id },
        orderBy: { timestamp: "desc" },
        take: 30,
      }),
      prisma.position.findMany({ where: { userId: user.id } }),
      prisma.trade.findMany({
        where: {
          userId: user.id,
          exitTime: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      }),
    ]);

    const profile = settings?.riskPreferences || "moderate";
    const limits = getRiskProfileLimits(profile);
    const dailyPnl =
      todayTrades.reduce((s, t) => s + t.pnl, 0) + positions.reduce((s, p) => s + p.pnl, 0);

    return NextResponse.json({
      riskProfile: profile,
      limits,
      dailyPnl,
      logs,
    });
  } catch (error) {
    console.error("GET /api/risk error:", error);
    return NextResponse.json({ error: "Failed to load risk data" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { symbol, type, amount, price, stopLoss, takeProfit } = body;

    const [portfolio, positions, settings, todayTrades] = await Promise.all([
      prisma.portfolio.findUnique({ where: { userId: user.id } }),
      prisma.position.findMany({ where: { userId: user.id } }),
      prisma.userSettings.findUnique({ where: { userId: user.id } }),
      prisma.trade.findMany({
        where: {
          userId: user.id,
          exitTime: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      }),
    ]);

    const cash = portfolio?.cash ?? 100000;
    const dailyPnl =
      todayTrades.reduce((s, t) => s + t.pnl, 0) + positions.reduce((s, p) => s + p.pnl, 0);

    const validation = validatePaperTradeRisk(
      {
        symbol: String(symbol || "BTCUSDT").toUpperCase(),
        type: type === "SHORT" ? "SHORT" : "LONG",
        amount: Number(amount),
        price: Number(price),
        stopLoss: stopLoss ? Number(stopLoss) : undefined,
        takeProfit: takeProfit ? Number(takeProfit) : undefined,
      },
      cash,
      positions.map((p) => ({
        ...p,
        type: p.type as "LONG" | "SHORT",
        stopLoss: p.stopLoss ?? undefined,
        takeProfit: p.takeProfit ?? undefined,
        timestamp: p.timestamp.toISOString(),
      })),
      {
        dailyPnl,
        riskProfile: settings?.riskPreferences || "moderate",
      }
    );

    return NextResponse.json(validation);
  } catch (error) {
    console.error("POST /api/risk error:", error);
    return NextResponse.json({ error: "Risk validation failed" }, { status: 400 });
  }
}
