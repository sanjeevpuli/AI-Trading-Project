import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";

const BACKEND_URL = process.env.BACKEND_API_URL || "http://127.0.0.1:8000";

export async function GET(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const res = await fetch(`${BACKEND_URL}/api/v1/analyst/status`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        connected: false,
        model: "qwen2.5:3b",
        model_available: false,
        error: `Backend analyst service unreachable: ${msg}`,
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
    const body = await request.json();
    if (!body?.symbol || !Array.isArray(body?.agents) || body.agents.length === 0) {
      return NextResponse.json(
        { error: "Missing symbol or 9-agent workflow outputs." },
        { status: 400 }
      );
    }

    const token = request.cookies.get("auth_token")?.value || "";
    const res = await fetch(`${BACKEND_URL}/api/v1/analyst/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        symbol: body.symbol,
        interval: body.interval || "1h",
        agents: body.agents,
        consensus_action: body.consensus_action,
        consensus_confidence: body.consensus_confidence,
      }),
      signal: AbortSignal.timeout(95000),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        { error: data.detail || data.error || `Analyst error (HTTP ${res.status})` },
        { status: res.status }
      );
    }

    return NextResponse.json(data);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `AI Market Analyst request failed: ${msg}` },
      { status: 502 }
    );
  }
}
