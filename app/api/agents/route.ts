import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const AGENT_DEFS = [
  { id: "market-data", name: "Market Data Agent", status: "ACTIVE" },
  { id: "technical-analysis", name: "Technical Analysis Agent", status: "EXECUTING" },
  { id: "market-regime", name: "Market Regime Agent", status: "ANALYZING" },
  { id: "sentiment-analysis", name: "Sentiment Analysis Agent", status: "ACTIVE" },
  { id: "prediction-agent", name: "Prediction Agent", status: "ANALYZING" },
  { id: "risk-management", name: "Risk Management Agent", status: "ACTIVE" },
  { id: "portfolio-allocation", name: "Portfolio Allocation Agent", status: "ACTIVE" },
  { id: "execution-agent", name: "Trade Execution Agent", status: "ACTIVE" },
  { id: "supervisor-agent", name: "Supervisor Agent", status: "ACTIVE" },
];

export async function GET(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const recentSignals = await prisma.agentSignal.findMany({
      where: { userId: user.id },
      orderBy: { timestamp: "desc" },
      take: 60,
    });

    const getAgentActivity = (agentId: string) =>
      recentSignals
        .filter((s) => s.agentId === agentId)
        .slice(0, 5)
        .map((s) => `[${s.symbol} · ${s.type}] ${s.reason}`);

    const agents = AGENT_DEFS.map((def) => ({
      id: def.id,
      name: def.name,
      status: def.status,
      health: "HEALTHY",
      activity: getAgentActivity(def.id),
    }));

    return NextResponse.json(
      {
        mode: "DEMO/SIMULATION MODE",
        systemStatus: "All 9 simulated agents operational",
        activeAgentsCount: agents.length,
        agents,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("GET /api/agents error:", error);
    return NextResponse.json({ error: "Failed to fetch agents data" }, { status: 500 });
  }
}
