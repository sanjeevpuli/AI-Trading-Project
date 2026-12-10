import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

// GET – return user's trades from DB, or fallback to default
export async function GET(request: NextRequest) {
  const user = getSessionUser(request);
  
  const defaultTradesState = {
    activePositions: [],
    executionHistory: [],
  };

  if (!user) {
    return NextResponse.json(defaultTradesState, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  }

  try {
    const dbTrades = await prisma.trade.findMany({
      where: { userId: user.id },
      orderBy: { exitTime: "desc" },
    });

    const activePositions = await prisma.position.findMany({
      where: { userId: user.id },
    });

    return NextResponse.json({
      activePositions: activePositions.map((pos) => ({
        id: pos.id,
        symbol: pos.symbol,
        type: pos.type,
        entryPrice: pos.entryPrice,
        currentPrice: pos.currentPrice,
        amount: pos.amount,
        pnl: pos.pnl,
        pnlPercentage: pos.pnlPercentage,
        timestamp: pos.timestamp.toISOString(),
      })),
      executionHistory: dbTrades.map((t) => ({
        id: t.id,
        symbol: t.symbol,
        type: t.type,
        entryPrice: t.entryPrice,
        exitPrice: t.exitPrice,
        amount: t.amount,
        pnl: t.pnl,
        pnlPercentage: t.pnlPercentage,
        exitReason: t.exitReason,
        fee: t.fee,
        slippage: t.slippage,
        entryTime: t.entryTime.toISOString(),
        exitTime: t.exitTime.toISOString(),
        timestamp: t.exitTime.toISOString(),
      })),
    }, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("GET /api/trades DB error, returning empty list:", error);
  }

  return NextResponse.json(defaultTradesState, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
