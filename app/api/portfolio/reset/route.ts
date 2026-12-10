import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.position.deleteMany({ where: { userId: user.id } });
      await tx.order.deleteMany({ where: { userId: user.id } });
      await tx.trade.deleteMany({ where: { userId: user.id } });
      await tx.portfolioMetrics.deleteMany({ where: { userId: user.id } });

      await tx.portfolio.upsert({
        where: { userId: user.id },
        update: {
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
        },
        create: {
          userId: user.id,
          totalValue: 100000.0,
          cash: 100000.0,
          equityCurve: [{ time: new Date().toISOString().split("T")[0], value: 100000.0 }],
        },
      });

      await tx.portfolioMetrics.create({
        data: {
          userId: user.id,
          totalValue: 100000.0,
          cash: 100000.0,
          realizedPnL: 0.0,
          unrealizedPnL: 0.0,
          drawDown: 0.0,
        },
      });

      await tx.notification.create({
        data: {
          userId: user.id,
          title: "Simulated Portfolio Reset",
          message: "Your paper trading account has been reset to $100,000.00 virtual capital.",
          type: "SYSTEM",
        },
      });
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/portfolio/reset error:", error);
    return NextResponse.json({ error: "Failed to reset portfolio" }, { status: 500 });
  }
}
