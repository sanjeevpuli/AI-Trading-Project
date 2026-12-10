"use client";

import { useTradingStore } from "@/lib/store/tradingStore";
import RiskMetricsGrid from "@/components/portfolio/RiskMetricsGrid";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

interface RiskValidationResponse {
  allowed: boolean;
  error?: string;
  riskRewardRatio: number | null;
  riskPerTradePct: number | null;
  projectedExposurePct: number;
  projectedLeverage: number;
  recommendedMaxAmount: number;
  checks: { rule: string; passed: boolean; detail: string }[];
}

interface RiskLog {
  id: string;
  level: string;
  message: string;
  details: string | null;
  timestamp: string;
}

export default function RiskPage() {
  const getStats = useTradingStore((s) => s.getStats);
  const positions = useTradingStore((s) => s.positions);
  const prices = useTradingStore((s) => s.prices);
  const router = useRouter();

  const [mounted, setMounted] = useState(false);
  const [riskProfile, setRiskProfile] = useState("moderate");
  const [dailyPnl, setDailyPnl] = useState(0);
  const [limits, setLimits] = useState({
    maxRiskPerTradePct: 5,
    maxDailyLossPct: 8,
    maxSingleExposurePct: 50,
    maxTotalExposurePct: 85,
  });
  const [logs, setLogs] = useState<RiskLog[]>([]);

  // Pre-trade risk calculator state
  const [calcSymbol, setCalcSymbol] = useState("BTCUSDT");
  const [calcSide, setCalcSide] = useState<"LONG" | "SHORT">("LONG");
  const [calcAmount, setCalcAmount] = useState("0.2");
  const [calcPrice, setCalcPrice] = useState("");
  const [calcSL, setCalcSL] = useState("");
  const [calcTP, setCalcTP] = useState("");
  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<RiskValidationResponse | null>(null);

  const loadRiskInfo = useCallback(async () => {
    try {
      const res = await fetch("/api/risk", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setRiskProfile(data.riskProfile || "moderate");
        if (data.limits) setLimits(data.limits);
        setDailyPnl(data.dailyPnl ?? 0);
        setLogs(data.logs || []);
      }
    } catch (err) {
      console.error("Failed to fetch risk state:", err);
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    loadRiskInfo();
  }, [loadRiskInfo]);

  useEffect(() => {
    const live = prices[calcSymbol];
    if (live && !calcPrice) {
      setCalcPrice(live.toFixed(2));
      setCalcSL((live * (calcSide === "LONG" ? 0.97 : 1.03)).toFixed(2));
      setCalcTP((live * (calcSide === "LONG" ? 1.06 : 0.94)).toFixed(2));
    }
  }, [prices, calcSymbol, calcPrice, calcSide]);

  const handleValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidating(true);
    try {
      const entry = parseFloat(calcPrice) || prices[calcSymbol] || 68000;
      const res = await fetch("/api/risk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: calcSymbol,
          type: calcSide,
          amount: parseFloat(calcAmount) || 0,
          price: entry,
          stopLoss: calcSL ? parseFloat(calcSL) : undefined,
          takeProfit: calcTP ? parseFloat(calcTP) : undefined,
        }),
      });
      if (res.ok) {
        setValidation(await res.json());
      }
    } finally {
      setValidating(false);
    }
  };

  if (!mounted) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="h-10 w-10 border-4 border-zinc-800 border-t-blue-500 rounded-full animate-spin" />
      </div>
    );
  }

  const stats = getStats();
  const riskLevel =
    stats.exposure > 80
      ? { label: "HIGH RISK", color: "text-rose-400", bg: "bg-rose-500/10 border-rose-500/30" }
      : stats.exposure > 40
      ? { label: "MODERATE", color: "text-amber-400", bg: "bg-amber-500/10 border-amber-500/30" }
      : { label: "LOW RISK", color: "text-emerald-400", bg: "bg-emerald-500/10 border-emerald-500/30" };

  return (
    <div className="flex flex-col gap-6 max-w-[1400px] mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Risk Management</h1>
          <p className="text-zinc-500 text-sm mt-1">
            Active Profile: <span className="text-zinc-200 font-semibold capitalize">{riskProfile}</span> ·
            Max Risk/Trade {limits.maxRiskPerTradePct}% · Daily Loss Cap {limits.maxDailyLossPct}%
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className={`px-4 py-2 rounded-lg border text-sm font-bold ${riskLevel.bg} ${riskLevel.color}`}>
            {riskLevel.label}
          </div>
          <button
            onClick={() => router.push("/settings")}
            className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-medium rounded-lg border border-zinc-700 transition"
          >
            Risk Settings
          </button>
        </div>
      </div>

      {/* Risk Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
          <div className="text-xs text-zinc-500 uppercase tracking-wider mb-2">Portfolio Exposure</div>
          <div className="text-3xl font-bold text-zinc-100">{stats.exposure.toFixed(1)}%</div>
          <div className="mt-3 h-2 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                stats.exposure > 80 ? "bg-rose-500" : stats.exposure > 40 ? "bg-amber-500" : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(stats.exposure, 100)}%` }}
            />
          </div>
          <div className="text-xs text-zinc-500 mt-1">Cap: {limits.maxTotalExposurePct}%</div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
          <div className="text-xs text-zinc-500 uppercase tracking-wider mb-2">Daily P&amp;L vs Limit</div>
          <div className={`text-3xl font-bold ${dailyPnl >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
            {dailyPnl >= 0 ? "+" : ""}${dailyPnl.toFixed(2)}
          </div>
          <div className="text-xs text-zinc-500 mt-2">
            Daily loss limit: -{limits.maxDailyLossPct}% of equity
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
          <div className="text-xs text-zinc-500 uppercase tracking-wider mb-2">Value at Risk (95%)</div>
          <div className="text-3xl font-bold text-amber-400">{stats.valueAtRisk.toFixed(2)}%</div>
          <div className="text-xs text-zinc-500 mt-2">Estimated daily downside threshold</div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
          <div className="text-xs text-zinc-500 uppercase tracking-wider mb-2">Open Positions</div>
          <div className="text-3xl font-bold text-zinc-100">{positions.length}</div>
          <div className="text-xs text-zinc-500 mt-2">
            Across {new Set(positions.map((p) => p.symbol)).size} unique assets
          </div>
        </div>
      </div>

      {/* Pre-Trade Risk Validator & Position Sizing Simulator */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-zinc-100">Pre-Trade Risk Validator &amp; Position Sizing</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            All paper trades must pass these deterministic checks before execution.
          </p>
        </div>

        <form onSubmit={handleValidate} className="grid grid-cols-2 md:grid-cols-7 gap-3 items-end">
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Symbol</label>
            <select
              value={calcSymbol}
              onChange={(e) => {
                setCalcSymbol(e.target.value);
                setCalcPrice("");
              }}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100"
            >
              {["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "ADAUSDT", "XRPUSDT"].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Side</label>
            <select
              value={calcSide}
              onChange={(e) => setCalcSide(e.target.value as "LONG" | "SHORT")}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100"
            >
              <option value="LONG">LONG</option>
              <option value="SHORT">SHORT</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Quantity</label>
            <input
              type="number"
              step="any"
              required
              value={calcAmount}
              onChange={(e) => setCalcAmount(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Entry Price ($)</label>
            <input
              type="number"
              step="any"
              required
              value={calcPrice}
              onChange={(e) => setCalcPrice(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Stop-Loss ($)</label>
            <input
              type="number"
              step="any"
              value={calcSL}
              onChange={(e) => setCalcSL(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Take-Profit ($)</label>
            <input
              type="number"
              step="any"
              value={calcTP}
              onChange={(e) => setCalcTP(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <button
            type="submit"
            disabled={validating}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg transition"
          >
            {validating ? "Checking..." : "Validate Risk"}
          </button>
        </form>

        {validation && (
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold border ${
                    validation.allowed
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                      : "bg-rose-500/10 text-rose-400 border-rose-500/30"
                  }`}
                >
                  {validation.allowed ? "APPROVED" : "REJECTED"}
                </span>
                <span className="text-xs text-zinc-300">
                  {validation.error || "All risk guard checks passed."}
                </span>
              </div>
              <div className="flex gap-4 text-xs text-zinc-400">
                <span>R/R: <strong className="text-zinc-100">{validation.riskRewardRatio ? `${validation.riskRewardRatio}:1` : "—"}</strong></span>
                <span>Risk/Trade: <strong className="text-zinc-100">{validation.riskPerTradePct !== null ? `${validation.riskPerTradePct}%` : "—"}</strong></span>
                <span>Max Safe Size: <strong className="text-blue-400">{validation.recommendedMaxAmount} {calcSymbol.replace("USDT", "")}</strong></span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {validation.checks.map((c) => (
                <div key={c.rule} className="bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-xs">
                  <div className="flex justify-between items-center font-semibold">
                    <span className="text-zinc-300">{c.rule}</span>
                    <span className={c.passed ? "text-emerald-400" : "text-rose-400"}>
                      {c.passed ? "PASS" : "FAIL"}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">{c.detail}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Full Risk Metrics Grid */}
      <div>
        <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-4">
          Detailed Risk Metrics
        </h2>
        <RiskMetricsGrid />
      </div>

      {/* Risk & Execution Events Log */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex justify-between items-center">
          <h2 className="text-sm font-semibold text-zinc-100">Recorded Risk &amp; Execution Events</h2>
          <span className="text-xs text-zinc-500">Persisted in PostgreSQL</span>
        </div>
        {logs.length === 0 ? (
          <div className="p-6 text-center text-zinc-500 text-sm">No risk or execution events recorded yet.</div>
        ) : (
          <div className="divide-y divide-zinc-800/60 max-h-72 overflow-y-auto">
            {logs.map((log) => (
              <div key={log.id} className="px-5 py-3 flex items-start justify-between gap-4 text-xs">
                <div>
                  <span
                    className={`inline-block px-2 py-0.5 rounded font-bold mr-2 ${
                      log.level === "WARN"
                        ? "bg-amber-500/10 text-amber-400"
                        : "bg-blue-500/10 text-blue-400"
                    }`}
                  >
                    {log.level}
                  </span>
                  <span className="text-zinc-200 font-medium">{log.message}</span>
                  {log.details && <p className="text-zinc-500 mt-1">{log.details}</p>}
                </div>
                <span className="text-zinc-500 whitespace-nowrap">
                  {new Date(log.timestamp).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
