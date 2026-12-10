"use client";

import { useState } from "react";
import { runBacktest, StrategyType, BacktestResult } from "@/lib/services/backtestEngine";
import { getDemoOHLCVCandles } from "@/lib/services/demoMarketData";
import { formatPrice } from "@/lib/binance";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

const SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "ADAUSDT", "XRPUSDT"];

export default function BacktestDashboard() {
  const [symbol, setSymbol] = useState("BTCUSDT");
  const [interval, setIntervalVal] = useState("1h");
  const [capital, setCapital] = useState(10000);
  const [feePct, setFeePct] = useState(0.04);
  const [slippagePct, setSlippagePct] = useState(0.03);
  const [strategy, setStrategy] = useState<StrategyType>("MA_CROSSOVER");
  const [useDemoInput, setUseDemoInput] = useState(false);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRun = async () => {
    if (!capital || capital <= 0) {
      setError("Initial capital must be greater than 0.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      let candles: { time: string; close: number }[] = [];
      let source: "LIVE_BINANCE" | "DEMO_FALLBACK" = "DEMO_FALLBACK";

      if (!useDemoInput) {
        const res = await fetch(
          `/api/market?action=candles&symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(
            interval
          )}&limit=300`
        );
        if (res.ok) {
          const payload = await res.json();
          candles = (payload.candles || []).map((c: { time: string; close: number }) => ({
            time: c.time,
            close: c.close,
          }));
          source = payload.isDemo ? "DEMO_FALLBACK" : "LIVE_BINANCE";
        }
      }

      if (candles.length < 50) {
        const demoCandles = getDemoOHLCVCandles(symbol, interval, 240);
        candles = demoCandles.map((c) => ({ time: c.time, close: c.close }));
        source = "DEMO_FALLBACK";
      }

      const data = await runBacktest(symbol, candles, capital, strategy, {
        feePct,
        slippagePct,
        dataSource: source,
      });
      setResult(data);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : String(e));
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const exportCSV = () => {
    if (!result) return;
    const header =
      "id,symbol,type,entryPrice,exitPrice,amount,fee,slippage,pnl,pnlPercentage,entryTime,exitTime\n";
    const rows = result.trades
      .map(
        (t) =>
          `${t.id},${t.symbol},${t.type},${t.entryPrice.toFixed(4)},${t.exitPrice.toFixed(
            4
          )},${t.amount.toFixed(6)},${t.fee.toFixed(2)},${t.slippage.toFixed(2)},${t.pnl.toFixed(
            2
          )},${t.pnlPercentage.toFixed(2)},${t.entryTime},${t.exitTime}`
      )
      .join("\n");

    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aegis_backtest_${symbol}_${strategy}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-6 max-w-[1400px] mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Strategy Backtesting Engine</h1>
          <p className="text-zinc-500 text-sm mt-1">
            Simulate Moving Average Crossover, RSI, and MACD strategies with fees &amp; slippage
          </p>
        </div>
        {result && (
          <span
            className={`text-xs font-semibold px-3 py-1 rounded-full border ${
              result.dataSource === "DEMO_FALLBACK"
                ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
            }`}
          >
            {result.dataSource === "DEMO_FALLBACK"
              ? "Input: DEMO CANDLES"
              : "Input: LIVE HISTORICAL CANDLES"}
          </span>
        )}
      </div>

      {/* Parameters Form */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Symbol</label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm text-zinc-100"
            >
              {SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Strategy</label>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as StrategyType)}
              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm text-zinc-100"
            >
              <option value="MA_CROSSOVER">Moving Average Crossover (EMA 12/26)</option>
              <option value="RSI_STRATEGY">RSI Strategy (14-Period)</option>
              <option value="MACD_STRATEGY">MACD Strategy (12/26/9)</option>
              <option value="AI_CONSENSUS">Simulated AI Consensus</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Timeframe</label>
            <select
              value={interval}
              onChange={(e) => setIntervalVal(e.target.value)}
              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm text-zinc-100"
            >
              <option value="15m">15 Minutes</option>
              <option value="1h">1 Hour</option>
              <option value="4h">4 Hours</option>
              <option value="1d">1 Day</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Initial Capital ($)</label>
            <input
              type="number"
              min="100"
              value={capital}
              onChange={(e) => setCapital(parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm text-zinc-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Fee (% / side)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={feePct}
              onChange={(e) => setFeePct(parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm text-zinc-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Slippage (% / side)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={slippagePct}
              onChange={(e) => setSlippagePct(parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm text-zinc-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-zinc-800">
          <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
            <input
              type="checkbox"
              checked={useDemoInput}
              onChange={(e) => setUseDemoInput(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-950"
            />
            Force Demo Historical Candles (240 synthetic bars)
          </label>

          <div className="flex items-center gap-3">
            {result && (
              <button
                onClick={exportCSV}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs font-medium text-zinc-200 border border-zinc-700 transition"
              >
                Export Trades (CSV)
              </button>
            )}
            <button
              onClick={handleRun}
              disabled={loading}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 rounded-lg text-white text-sm font-semibold transition"
            >
              {loading ? "Running Backtest..." : "Run Backtest"}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/30 text-rose-400 rounded-xl text-sm">
          ⚠️ {error}
        </div>
      )}

      {result && (
        <div className="space-y-6">
          {/* Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4">
            <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
              <p className="text-zinc-500 text-[11px] uppercase font-bold">Total Return</p>
              <p
                className={`text-lg font-bold mt-1 ${
                  result.metrics.totalReturn >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {result.metrics.totalReturn >= 0 ? "+" : ""}
                ${result.metrics.totalReturn.toFixed(2)}
              </p>
              <p className="text-xs text-zinc-500">
                {result.metrics.totalReturnPct >= 0 ? "+" : ""}
                {result.metrics.totalReturnPct}%
              </p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
              <p className="text-zinc-500 text-[11px] uppercase font-bold">Final Equity</p>
              <p className="text-lg font-bold text-zinc-100 mt-1">
                ${result.portfolio.totalValue.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
              <p className="text-zinc-500 text-[11px] uppercase font-bold">Total Trades</p>
              <p className="text-lg font-bold text-zinc-100 mt-1">{result.metrics.totalTrades}</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
              <p className="text-zinc-500 text-[11px] uppercase font-bold">Win Rate</p>
              <p className="text-lg font-bold text-zinc-100 mt-1">{result.metrics.winRate.toFixed(1)}%</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
              <p className="text-zinc-500 text-[11px] uppercase font-bold">Profit Factor</p>
              <p className="text-lg font-bold text-blue-400 mt-1">{result.metrics.profitFactor.toFixed(2)}</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
              <p className="text-zinc-500 text-[11px] uppercase font-bold">Max Drawdown</p>
              <p className="text-lg font-bold text-rose-400 mt-1">-{result.metrics.maxDrawdown.toFixed(2)}%</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
              <p className="text-zinc-500 text-[11px] uppercase font-bold">Fees &amp; Slippage</p>
              <p className="text-lg font-bold text-amber-400 mt-1">
                ${(result.metrics.totalFees + result.metrics.totalSlippage).toFixed(2)}
              </p>
              <p className="text-[11px] text-zinc-500">
                Fee ${result.metrics.totalFees.toFixed(2)} · Slip ${result.metrics.totalSlippage.toFixed(2)}
              </p>
            </div>
          </div>

          {/* Equity Curve */}
          <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-xl">
            <h3 className="text-base font-semibold text-zinc-100 mb-4">Simulated Equity Curve</h3>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={result.portfolio.equityCurve}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="time" stroke="#71717a" fontSize={11} minTickGap={40} />
                  <YAxis
                    domain={["auto", "auto"]}
                    tickFormatter={(value) => `$${Number(value).toLocaleString()}`}
                    stroke="#71717a"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    width={75}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#09090b",
                      border: "1px solid #27272a",
                      borderRadius: "8px",
                    }}
                    formatter={(value) => [`$${Number(value).toFixed(2)}`, "Equity"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Simulated Trade History */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-800 flex justify-between items-center">
              <h3 className="text-sm font-semibold text-zinc-100">
                Simulated Trade History ({result.trades.length})
              </h3>
              <span className="text-xs text-zinc-500">All metrics derived from these trades</span>
            </div>

            {result.trades.length === 0 ? (
              <div className="p-8 text-center text-zinc-500 text-sm">
                No entry/exit triggers occurred during this candle window for {strategy}.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-xs text-left min-w-[700px]">
                  <thead className="bg-zinc-950 border-b border-zinc-800 text-zinc-500 uppercase sticky top-0">
                    <tr>
                      <th className="px-4 py-3">Entry Time</th>
                      <th className="px-4 py-3">Exit Time</th>
                      <th className="px-4 py-3">Side</th>
                      <th className="px-4 py-3 text-right">Entry Price</th>
                      <th className="px-4 py-3 text-right">Exit Price</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3 text-right">Fees + Slip</th>
                      <th className="px-4 py-3 text-right">Net P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/50">
                    {result.trades.map((t) => (
                      <tr key={t.id} className="hover:bg-zinc-800/30">
                        <td className="px-4 py-2.5 text-zinc-400">{t.entryTime}</td>
                        <td className="px-4 py-2.5 text-zinc-400">{t.exitTime}</td>
                        <td className="px-4 py-2.5">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-bold">
                            {t.type}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-zinc-300">
                          {formatPrice(t.entryPrice)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-zinc-200">
                          {formatPrice(t.exitPrice)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-zinc-300">
                          {t.amount.toFixed(4)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-amber-400">
                          ${(t.fee + t.slippage).toFixed(2)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-bold ${
                            t.pnl >= 0 ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {t.pnl >= 0 ? "+" : ""}${t.pnl.toFixed(2)} ({t.pnlPercentage >= 0 ? "+" : ""}
                          {t.pnlPercentage.toFixed(2)}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
