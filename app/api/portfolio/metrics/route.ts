import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json([], { status: 401 });
  }

  try {
    const metrics = await prisma.portfolioMetrics.findMany({
      where: { userId: user.id },
      orderBy: { timestamp: "asc" },
      // Optional: limit to last 30 days or similar
    });

    return NextResponse.json(metrics, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("GET /api/portfolio/metrics error:", error);
    return NextResponse.json([], { status: 500 });
  }
}
