import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const BACKEND_URL = process.env.BACKEND_API_URL || "http://127.0.0.1:8000";

export async function GET(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const token = request.cookies.get("auth_token")?.value || "";
    const [statusRes, histRes] = await Promise.all([
      fetch(`${BACKEND_URL}/api/v1/agents/status`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      }),
      fetch(`${BACKEND_URL}/api/v1/workflow/history?limit=15`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      }),
    ]);

    if (!statusRes.ok || !histRes.ok) {
      throw new Error(`Python backend returned HTTP ${statusRes.status}/${histRes.status}`);
    }

    const agents = await statusRes.json();
    const history = await histRes.json();
    const logs = await prisma.executionLog.findMany({
      where: { userId: user.id },
      orderBy: { timestamp: "desc" },
      take: 25,
    });

    return NextResponse.json({
      backendOnline: true,
      mode: "DEMO/SIMULATION MODE",
      agents,
      history,
      executionLogs: logs,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        backendOnline: false,
        mode: "DEMO/SIMULATION MODE",
        error: `Python backend service unreachable (${msg}). Start FastAPI backend on port 8000.`,
        agents: [],
        history: [],
        executionLogs: [],
      },
      { status: 503 }
    );
  }
}

export async function POST(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const symbol = String(body.symbol || "BTCUSDT").toUpperCase();
    const interval = String(body.interval || "1h");

    // Load user's live portfolio & risk profile from PostgreSQL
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

    const cash = portfolio?.cash ?? 100000.0;
    const positionCost = positions.reduce((s, p) => s + p.entryPrice * p.amount, 0);
    const unrealized = positions.reduce((s, p) => s + p.pnl, 0);
    const totalValue = cash + positionCost + unrealized;
    const currentExposurePct = totalValue > 0 ? (positionCost / totalValue) * 100 : 0;
    const dailyPnl = todayTrades.reduce((s, t) => s + t.pnl, 0) + unrealized;
    const riskProfile = settings?.riskPreferences || "moderate";

    const token = request.cookies.get("auth_token")?.value || "";
    const backendRes = await fetch(`${BACKEND_URL}/api/v1/workflow/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        user_id: user.id,
        symbol,
        interval,
        cash,
        total_value: totalValue,
        current_exposure_pct: currentExposurePct,
        daily_pnl: dailyPnl,
        risk_profile: riskProfile,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!backendRes.ok) {
      const errText = await backendRes.text();
      throw new Error(`Backend workflow error (${backendRes.status}): ${errText}`);
    }

    const result = await backendRes.json();

    // Persist agent signals & execution log into PostgreSQL
    const agents: Array<{
      agent_id: string;
      name: string;
      output?: Record<string, unknown>;
      status: string;
    }> = result.agents || [];

    const signalRows = agents
      .filter((a) =>
        [
          "market-data",
          "technical-analysis",
          "market-regime",
          "sentiment-analysis",
          "prediction-agent",
          "risk-management",
          "portfolio-allocation",
          "execution-agent",
          "supervisor-agent",
        ].includes(a.agent_id)
      )
      .map((a) => {
        const out = a.output || {};
        const sigType = String(
          out.signal ||
            out.action ||
            (out.predicted_direction === "BULLISH"
              ? "BUY"
              : out.predicted_direction === "BEARISH"
              ? "SELL"
              : "HOLD")
        ).toUpperCase();
        const normalizedType = sigType === "BUY" || sigType === "SELL" ? sigType : "HOLD";
        const conf = Number(out.confidence ?? result.confidence ?? 60);
        const reason = String(out.reasoning || `${a.name} executed in simulation mode.`);
        const riskScore = Number(out.risk_score ?? 25);

        return {
          userId: user.id,
          symbol,
          agentId: a.agent_id,
          type: normalizedType,
          confidence: conf,
          reason,
          riskScore,
        };
      });

    if (signalRows.length > 0) {
      await prisma.agentSignal.createMany({ data: signalRows });
    }

    await prisma.executionLog.create({
      data: {
        userId: user.id,
        level: result.workflow_status === "COMPLETED" ? "INFO" : "WARN",
        message: `[${symbol}] Multi-Agent Workflow: ${result.action} (${result.confidence}% conf)`,
        details: result.summary,
      },
    });

    await prisma.notification.create({
      data: {
        userId: user.id,
        title: `Supervisor Proposal: ${result.action} ${symbol}`,
        message: result.summary,
        type: "AI_CONSENSUS",
      },
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("POST /api/agents/workflow error:", msg);
    return NextResponse.json(
      { error: `Failed to execute Python agent workflow: ${msg}` },
      { status: 502 }
    );
  }
}
