import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { globalRateLimiter } from "@/lib/rateLimit";

// In-memory cache for DB results (keyed by userId)
const CACHE_TTL = 10 * 1000; // 10 seconds
const userPortfolioCache = new Map<string, { data: any; timestamp: number }>();

export async function GET(request: NextRequest) {
  // Rate Limiting
  const ip = request.headers.get("x-forwarded-for") || "127.0.0.1";
  if (!globalRateLimiter.check(ip)) {
    return NextResponse.json({ error: "Too Many Requests" }, { status: 429 });
  }

  const user = getSessionUser(request);
  
  const defaultPortfolio = {
    balance: 100000.0,
    startingBalance: 100000.0,
    unrealizedPnL: 0.0,
    realizedPnL: 0.0,
    netExposure: "0.0%",
    winRate: "0.0%",
    sharpeRatio: 0.0,
    maxDrawdown: "0.0%",
    systemLeverage: "1.00x",
    marginLevel: "Healthy",
    maintenanceMarginRequired: "10.0%",
    timestamp: new Date().toISOString(),
  };

  const headers = { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=59" };

  if (!user) {
    return NextResponse.json(defaultPortfolio, { headers });
  }

  try {
    const now = Date.now();
    // Check memory cache for this specific user
    const cached = userPortfolioCache.get(user.id);
    if (cached && (now - cached.timestamp < CACHE_TTL)) {
      return NextResponse.json(cached.data, { headers });
    }

    const dbPortfolio = await prisma.portfolio.findUnique({
      where: { userId: user.id },
    });

    if (dbPortfolio) {
      const responseData = {
        balance: dbPortfolio.cash,
        startingBalance: 100000.0,
        unrealizedPnL: dbPortfolio.unrealizedPnL,
        realizedPnL: dbPortfolio.realizedPnL,
        netExposure: `${(dbPortfolio.exposure * 100).toFixed(2)}%`,
        winRate: `${dbPortfolio.winRate.toFixed(1)}%`,
        sharpeRatio: dbPortfolio.sharpeRatio,
        maxDrawdown: `${dbPortfolio.maxDrawdown.toFixed(2)}%`,
        systemLeverage: `${dbPortfolio.leverage.toFixed(2)}x`,
        marginLevel: "Healthy",
        maintenanceMarginRequired: "10.0%",
        timestamp: new Date().toISOString(),
      };

      // Set memory cache
      userPortfolioCache.set(user.id, { data: responseData, timestamp: now });

      return NextResponse.json(responseData, { headers });
    }
  } catch (error) {
    console.error("GET /api/portfolio db error, using default fallback:", error);
  }

  return NextResponse.json(defaultPortfolio, { headers });
}
