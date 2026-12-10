import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

interface NewsItem {
  id: string;
  title: string;
  summary: string;
  symbol: string;
  sentiment: "BULLISH" | "BEARISH" | "NEUTRAL";
  score: number;
  source: string;
  publishedAt: string;
}

const DEMO_NEWS_ITEMS: NewsItem[] = [
  {
    id: "news-1",
    title: "Bitcoin Institutional Inflows Remain Steady Amid Macro Rate Watch",
    summary:
      "Simulated news briefing: Spot BTC liquidity and institutional custody balances held steady while traders evaluate upcoming central bank commentary.",
    symbol: "BTCUSDT",
    sentiment: "BULLISH",
    score: 0.62,
    source: "Demo Financial Wire",
    publishedAt: new Date(Date.now() - 25 * 60_000).toISOString(),
  },
  {
    id: "news-2",
    title: "Ethereum Layer-2 Settlement Volume Reaches Weekly High",
    summary:
      "Simulated news briefing: Rollup batch transactions increased across major L2 ecosystems, keeping ETH fee burn stable.",
    symbol: "ETHUSDT",
    sentiment: "BULLISH",
    score: 0.54,
    source: "Demo On-Chain Digest",
    publishedAt: new Date(Date.now() - 65 * 60_000).toISOString(),
  },
  {
    id: "news-3",
    title: "Solana DEX Activity Moderates After High-Volatility Session",
    summary:
      "Simulated news briefing: Short-term perpetual funding rates cooled off following elevated intraday swings across SOL pairs.",
    symbol: "SOLUSDT",
    sentiment: "NEUTRAL",
    score: 0.08,
    source: "Demo Market Pulse",
    publishedAt: new Date(Date.now() - 120 * 60_000).toISOString(),
  },
  {
    id: "news-4",
    title: "Altcoin Leverage Ratios Signal Caution Across Mid-Cap Pairs",
    summary:
      "Simulated news briefing: Risk desks highlight tighter stop-loss discipline as open interest climbs in ADA and XRP perpetual contracts.",
    symbol: "ADAUSDT",
    sentiment: "BEARISH",
    score: -0.38,
    source: "Demo Risk Desk",
    publishedAt: new Date(Date.now() - 180 * 60_000).toISOString(),
  },
  {
    id: "news-5",
    title: "Cross-Border Settlement Pilot Expands Enterprise Liquidity Corridors",
    summary:
      "Simulated news briefing: Payment corridor participants continue testing multi-currency settlement rails with neutral near-term price impact.",
    symbol: "XRPUSDT",
    sentiment: "NEUTRAL",
    score: 0.11,
    source: "Demo Macro Monitor",
    publishedAt: new Date(Date.now() - 240 * 60_000).toISOString(),
  },
  {
    id: "news-6",
    title: "Exchange Token Burn Schedule Supports Deflationary Supply Narrative",
    summary:
      "Simulated news briefing: Quarterly token supply mechanics remain consistent with historical baseline projections.",
    symbol: "BNBUSDT",
    sentiment: "BULLISH",
    score: 0.41,
    source: "Demo Crypto Brief",
    publishedAt: new Date(Date.now() - 310 * 60_000).toISOString(),
  },
];

export async function GET(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const recentSentimentSignals = await prisma.agentSignal.findMany({
      where: { agentId: "sentiment-analysis" },
      orderBy: { timestamp: "desc" },
      take: 10,
    });

    const avgScore =
      DEMO_NEWS_ITEMS.reduce((acc, item) => acc + item.score, 0) / DEMO_NEWS_ITEMS.length;
    const fearGreedIndex = Math.round(Math.max(10, Math.min(90, 50 + avgScore * 45)));

    return NextResponse.json({
      mode: "SIMULATED / DEMO NEWS & SENTIMENT",
      isDemo: true,
      overallScore: Number(avgScore.toFixed(2)),
      fearGreedIndex,
      overallLabel:
        avgScore > 0.15 ? "Bullish" : avgScore < -0.15 ? "Bearish" : "Neutral",
      items: DEMO_NEWS_ITEMS,
      agentSignals: recentSentimentSignals,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("GET /api/news error:", error);
    return NextResponse.json({ error: "Failed to load news & sentiment" }, { status: 500 });
  }
}
