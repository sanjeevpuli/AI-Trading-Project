"use client";

import { useTradingStore } from "@/lib/store/tradingStore";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function SignalsPage() {
  const agentDiagnostics = useTradingStore((s) => s.agentDiagnostics);
  const agentSignals = useTradingStore((s) => s.agentSignals);
  const latestConsensusReasoning = useTradingStore((s) => s.latestConsensusReasoning);
  const latestConsensusConfidence = useTradingStore((s) => s.latestConsensusConfidence);
  const selectedAsset = useTradingStore((s) => s.selectedAsset);
  const fetchDashboardData = useTradingStore((s) => s.fetchDashboardData);
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [symbol, setSymbol] = useState(selectedAsset || "BTCUSDT");
  const [genError, setGenError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleGenerateSignals = async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch("/api/agents/workflow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, interval: "1h" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate signals");
      await fetchDashboardData();
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Failed to generate signals");
    } finally {
      setGenerating(false);
    }
  };

  if (!mounted) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="h-10 w-10 border-4 border-zinc-800 border-t-blue-500 rounded-full animate-spin" />
      </div>
    );
  }

  const signals = Object.values(agentSignals);
  const buySignals = signals.filter((s) => s.type === "BUY").length;
  const sellSignals = signals.filter((s) => s.type === "SELL").length;
  const holdSignals = signals.filter((s) => s.type === "HOLD").length;

  const consensusAction = buySignals > sellSignals ? "BUY" : sellSignals > buySignals ? "SELL" : "HOLD";
  const consensusColor =
    consensusAction === "BUY"
      ? "text-emerald-400"
      : consensusAction === "SELL"
      ? "text-rose-400"
      : "text-amber-400";

  return (
    <div className="flex flex-col gap-6 max-w-[1400px] mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-zinc-100">Trading Signals Center</h1>
            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
              Simulated Signals
            </span>
          </div>
          <p className="text-zinc-500 text-sm mt-1">
            Backend multi-agent signals generated for {symbol}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="bg-zinc-900 border border-zinc-800 text-zinc-100 text-sm rounded-lg px-3 py-2"
          >
            {["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "ADAUSDT", "XRPUSDT"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            onClick={handleGenerateSignals}
            disabled={generating}
            className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-sm font-medium rounded-lg border border-zinc-700 transition"
          >
            {generating ? "Generating..." : "Generate Backend Signals"}
          </button>
          <button
            onClick={() => router.push("/trading")}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition"
          >
            Execute Paper Trade →
          </button>
        </div>
      </div>

      {genError && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-400 rounded-lg text-sm">
          ⚠️ {genError}
        </div>
      )}

      {/* Consensus Box */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="text-xs text-zinc-500 uppercase tracking-wider mb-1">
              Supervisor Consensus Signal
            </div>
            <div className={`text-4xl font-extrabold ${consensusColor}`}>{consensusAction}</div>
            <div className="text-sm text-zinc-400 mt-1">{latestConsensusConfidence}% confidence</div>
          </div>
          <div className="flex gap-6">
            <div className="text-center">
              <div className="text-2xl font-bold text-emerald-400">{buySignals}</div>
              <div className="text-xs text-zinc-500">BUY</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-zinc-400">{holdSignals}</div>
              <div className="text-xs text-zinc-500">HOLD</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-rose-400">{sellSignals}</div>
              <div className="text-xs text-zinc-500">SELL</div>
            </div>
          </div>
        </div>
        <div className="mt-4 pt-4 border-t border-zinc-800">
          <p className="text-sm text-zinc-400 leading-relaxed">{latestConsensusReasoning}</p>
        </div>
      </div>

      {/* 9 Agent Signals */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {agentDiagnostics.map((agent) => {
          const signal = agentSignals[agent.id];
          const signalType = signal?.type || "HOLD";
          const signalColor =
            signalType === "BUY"
              ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/30"
              : signalType === "SELL"
              ? "text-rose-400 bg-rose-500/10 border-rose-500/30"
              : "text-zinc-400 bg-zinc-500/10 border-zinc-700";
          const conf = signal?.confidence ?? agent.confidence;

          return (
            <div key={agent.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{agent.icon}</span>
                    <div>
                      <div className="text-sm font-semibold text-zinc-100">{agent.name}</div>
                      <div className="text-xs text-zinc-500">{agent.role}</div>
                    </div>
                  </div>
                  <div className={`text-xs font-bold px-2 py-1 rounded-full border ${signalColor}`}>
                    {signalType}
                  </div>
                </div>

                <div className="mb-3">
                  <div className="flex justify-between text-xs text-zinc-500 mb-1">
                    <span>Confidence</span>
                    <span>{conf}%</span>
                  </div>
                  <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 rounded-full transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, conf))}%` }}
                    />
                  </div>
                </div>

                <div className="text-xs text-zinc-400 leading-relaxed">
                  {signal ? signal.reason : agent.activity[0] || "Click 'Generate Backend Signals' to run."}
                </div>
              </div>

              <div className="mt-3 pt-3 border-t border-zinc-800/50 flex justify-between text-xs text-zinc-500">
                <span>{signal?.symbol || symbol}</span>
                <span>{signal?.timestamp ? new Date(signal.timestamp).toLocaleTimeString() : "Ready"}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
