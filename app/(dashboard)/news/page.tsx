"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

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

interface SentimentAgentSignal {
  id: string;
  symbol: string;
  type: string;
  confidence: number;
  reason: string;
  timestamp: string;
}

export default function NewsPage() {
  const router = useRouter();
  const [items, setItems] = useState<NewsItem[]>([]);
  const [agentSignals, setAgentSignals] = useState<SentimentAgentSignal[]>([]);
  const [overallScore, setOverallScore] = useState(0);
  const [fearGreedIndex, setFearGreedIndex] = useState(50);
  const [overallLabel, setOverallLabel] = useState("Neutral");
  const [filterSymbol, setFilterSymbol] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNews = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/news", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to fetch news & sentiment feed");
      const data = await res.json();
      setItems(data.items || []);
      setAgentSignals(data.agentSignals || []);
      setOverallScore(data.overallScore ?? 0);
      setFearGreedIndex(data.fearGreedIndex ?? 50);
      setOverallLabel(data.overallLabel ?? "Neutral");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load news");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNews();
  }, [loadNews]);

  const filteredItems = items.filter((item) =>
    filterSymbol === "ALL" ? true : item.symbol === filterSymbol
  );

  return (
    <div className="flex flex-col gap-6 max-w-[1400px] mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-zinc-100">News &amp; Sentiment</h1>
            <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/30">
              DEMO / SIMULATED SENTIMENT FEED
            </span>
          </div>
          <p className="text-zinc-500 text-sm mt-1">
            Simulated market news polarity, Fear &amp; Greed gauge, and Sentiment Agent outputs
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadNews}
            className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium rounded-lg border border-zinc-700 transition"
          >
            Refresh Feed
          </button>
          <button
            onClick={() => router.push("/agents")}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition"
          >
            Run Sentiment Agent →
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/30 text-rose-400 rounded-xl text-sm">
          ⚠️ {error}
        </div>
      )}

      {/* Sentiment Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
          <div className="text-xs text-zinc-500 uppercase tracking-wider mb-1">
            Composite Sentiment
          </div>
          <div
            className={`text-3xl font-bold ${
              overallScore > 0.15
                ? "text-emerald-400"
                : overallScore < -0.15
                ? "text-rose-400"
                : "text-amber-400"
            }`}
          >
            {overallLabel} ({overallScore >= 0 ? "+" : ""}
            {overallScore})
          </div>
          <p className="text-xs text-zinc-500 mt-2">Aggregated across tracked briefings</p>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
          <div className="text-xs text-zinc-500 uppercase tracking-wider mb-1">
            Simulated Fear &amp; Greed Index
          </div>
          <div className="text-3xl font-bold text-zinc-100">{fearGreedIndex} / 100</div>
          <div className="mt-3 h-2 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-500 rounded-full transition-all"
              style={{ width: `${fearGreedIndex}%` }}
            />
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
          <div className="text-xs text-zinc-500 uppercase tracking-wider mb-1">
            Sentiment Agent Executions
          </div>
          <div className="text-3xl font-bold text-zinc-100">{agentSignals.length}</div>
          <p className="text-xs text-zinc-500 mt-2">Recent signals persisted from backend</p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {["ALL", "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "ADAUSDT", "XRPUSDT"].map((sym) => (
          <button
            key={sym}
            onClick={() => setFilterSymbol(sym)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
              filterSymbol === sym
                ? "bg-blue-600 text-white border-blue-500"
                : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200"
            }`}
          >
            {sym === "ALL" ? "All Markets" : sym.replace("USDT", "")}
          </button>
        ))}
      </div>

      {/* News Cards */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-36 bg-zinc-900 border border-zinc-800 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredItems.map((item) => {
            const badgeStyle =
              item.sentiment === "BULLISH"
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                : item.sentiment === "BEARISH"
                ? "bg-rose-500/10 text-rose-400 border-rose-500/30"
                : "bg-zinc-800 text-zinc-300 border-zinc-700";

            return (
              <div
                key={item.id}
                className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <span className="text-xs font-bold text-blue-400">
                      {item.symbol.replace("USDT", "")} · {item.source}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeStyle}`}>
                      {item.sentiment} ({item.score >= 0 ? "+" : ""}
                      {item.score.toFixed(2)})
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-zinc-100 leading-snug">{item.title}</h3>
                  <p className="text-xs text-zinc-400 mt-2 leading-relaxed">{item.summary}</p>
                </div>
                <div className="text-[11px] text-zinc-500 pt-2 border-t border-zinc-800/60">
                  {new Date(item.publishedAt).toLocaleString()}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Backend Sentiment Agent History */}
      {agentSignals.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-800">
            <h2 className="text-sm font-semibold text-zinc-100">
              Recent Sentiment Agent Evaluations
            </h2>
          </div>
          <div className="divide-y divide-zinc-800/60">
            {agentSignals.map((sig) => (
              <div key={sig.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <span className="font-bold text-zinc-100 mr-2">{sig.symbol}</span>
                  <span className="text-zinc-400">{sig.reason}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-semibold text-blue-400">
                    {sig.type} ({sig.confidence}%)
                  </span>
                  <span className="text-zinc-500">
                    {new Date(sig.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
