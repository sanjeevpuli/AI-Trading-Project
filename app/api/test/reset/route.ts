import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";

export async function POST(request: NextRequest) {
  // Security guard: only allow in test environment or when explicitly enabled
  const isTest = process.env.NODE_ENV === "test";
  const isEnabled = process.env.ENABLE_TEST_ENDPOINTS === "true";
  
  if (!isTest && !isEnabled) {
    return NextResponse.json({ error: "Method Not Allowed" }, { status: 405 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const email = body.email || "testuser@quantai.dev";
    const password = body.password || "TestPass123!";

    // 1. Find or create the user
    let user = await prisma.user.findUnique({
      where: { email }
    });

    if (!user) {
      console.log(`[TestReset] Creating new test user: ${email}`);
      const hashedPassword = hashPassword(password);
      user = await prisma.user.create({
        data: {
          email,
          password: hashedPassword,
        }
      });
    }

    const userId = user.id;
    console.log(`[TestReset] Resetting database state for user: ${email} (ID: ${userId})`);

    // 2. Cascade delete all user-related data atomically in a transaction
    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { userId } }),
      prisma.userSettings.deleteMany({ where: { userId } }),
      prisma.watchlist.deleteMany({ where: { userId } }),
      prisma.position.deleteMany({ where: { userId } }),
      prisma.order.deleteMany({ where: { userId } }),
      prisma.trade.deleteMany({ where: { userId } }),
      prisma.agentSignal.deleteMany({ where: { symbol: "BTCUSDT" } }),
      prisma.executionLog.deleteMany({ where: { userId } }),
      prisma.portfolioMetrics.deleteMany({ where: { userId } }),
      prisma.passwordResetToken.deleteMany({ where: { userId } }),
      prisma.portfolio.deleteMany({ where: { userId } }),
    ]);

    // 3. Reseed clean portfolio state
    await prisma.portfolio.create({
      data: {
        userId,
        totalValue: 100000.0,
        cash: 100000.0,
        unrealizedPnL: 0.0,
        realizedPnL: 0.0,
        winRate: 0.0,
        sharpeRatio: 0.0,
        maxDrawdown: 0.0,
        leverage: 1.0,
        exposure: 0.0,
        netBeta: 0.0,
        valueAtRisk: 0.0,
        equityCurve: [{ time: new Date().toISOString().split("T")[0], value: 100000.0 }],
      }
    });

    // 4. Create default user settings
    await prisma.userSettings.create({
      data: {
        userId,
        theme: "dark",
        defaultSymbol: "BTCUSDT",
        defaultTimeframe: "60",
        riskPreferences: "moderate",
        tradingPreferences: "manual",
      }
    });

    // 5. Create default watchlist
    await prisma.watchlist.create({
      data: {
        userId,
        symbols: ["BTCUSDT", "ETHUSDT", "SOLUSDT"]
      }
    });

    return NextResponse.json({
      ok: true,
      message: `Database state reset successfully for ${email}`,
      user: { id: userId, email }
    });
  } catch (error: any) {
    console.error("[TestReset] Database reset error:", error);
    return NextResponse.json(
      { ok: false, error: String(error.message || error) },
      { status: 500 }
    );
  }
}
