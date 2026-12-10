"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useTradingStore } from "@/lib/store/tradingStore";
import { formatPrice } from "@/lib/binance";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

interface MarketRow {
  symbol: string;
  asset: string;
  name: string;
  price: number;
  changePercent: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  quoteVolume24h: number;
}

interface CandleRow {
  openTime: number;
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const ALL_SYMBOLS = [
  "BTCUSDT",
  "ETHUSDT",
  "SOLUSDT",
  "BNBUSDT",
  "ADAUSDT",
  "XRPUSDT",
  "DOGEUSDT",
  "AVAXUSDT",
];

const TIMEFRAMES = [
  { label: "5m", value: "5m" },
  { label: "15m", value: "15m" },
  { label: "1H", value: "1h" },
  { label: "4H", value: "4h" },
  { label: "1D", value: "1d" },
];

export default function MarketsPage() {
  const router = useRouter();
  const prices = useTradingStore((s) => s.prices);
  const priceChanges = useTradingStore((s) => s.priceChanges);
  const watchlistSymbols = useTradingStore((s) => s.watchlistSymbols);
  const setWatchlistSymbols = useTradingStore((s) => s.setWatchlistSymbols);
  const setSelectedAsset = useTradingStore((s) => s.setSelectedAsset);

  const [rows, setRows] = useState<MarketRow[]>([]);
  const [candles, setCandles] = useState<CandleRow[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState("BTCUSDT");
  const [timeframe, setTimeframe] = useState("1h");
  const [search, setSearch] = useState("");
  const [isDemoTickers, setIsDemoTickers] = useState(false);
  const [isDemoCandles, setIsDemoCandles] = useState(false);
  const [providerLabel, setProviderLabel] = useState("Loading...");
  const [loading, setLoading] = useState(true);
  const [candlesLoading, setCandlesLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTickers = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch(`/api/market?symbols=${encodeURIComponent(JSON.stringify(ALL_SYMBOLS))}`);
      if (!res.ok) throw new Error("Failed to fetch market overview");
      const data = await res.json();
      setRows(data.symbols || []);
      setIsDemoTickers(Boolean(data.isDemo));
      setProviderLabel(data.provider || "Market Feed");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load market data");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCandles = useCallback(async (sym: string, tf: string) => {
    setCandlesLoading(true);
    try {
      const res = await fetch(`/api/market?action=candles&symbol=${sym}&interval=${tf}&limit=60`);
      if (!res.ok) throw new Error("Failed to fetch OHLCV candles");
      const data = await res.json();
      setCandles(data.candles || []);
      setIsDemoCandles(Boolean(data.isDemo));
    } catch {
      setCandles([]);
    } finally {
      setCandlesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickers();
    const timer = setInterval(loadTickers, 15000);
    return () => clearInterval(timer);
  }, [loadTickers]);

  useEffect(() => {
    loadCandles(selectedSymbol, timeframe);
  }, [selectedSymbol, timeframe, loadCandles]);

  const toggleWatchlist = async (symbol: string) => {
    const next = watchlistSymbols.includes(symbol)
      ? watchlistSymbols.filter((s) => s !== symbol)
      : [...watchlistSymbols, symbol];
    setWatchlistSymbols(next);
    try {
      await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbols: next }),
      });
    } catch (err) {
      console.error("Watchlist update error:", err);
    }
  };

  const filteredRows = rows.filter(
    (r) =>
      r.symbol.toLowerCase().includes(search.toLowerCase()) ||
      r.name.toLowerCase().includes(search.toLowerCase())
  );

  const activeRow = rows.find((r) => r.symbol === selectedSymbol) || filteredRows[0];
  const isDemoMode = isDemoTickers || isDemoCandles;

  return (
    <div className="flex flex-col gap-6 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold text-zinc-100">Markets &amp; OHLCV</h1>
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                isDemoMode
                  ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                  : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
              }`}
            >
              {isDemoMode ? "DEMO DATA FALLBACK" : "LIVE MARKET DATA"}
            </span>
          </div>
          <p className="text-zinc-500 text-sm mt-1">
            Source: {providerLabel} · Real-time instrument prices, OHLCV candles, volume &amp; watchlists
          </p>
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter instruments..."
            className="w-full md:w-64 bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-sm text-zinc-100 focus:outline-none focus:border-blue-500 placeholder:text-zinc-500"
          />
          <button
            onClick={() => {
              loadTickers();
              loadCandles(selectedSymbol, timeframe);
            }}
            className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-medium rounded-lg border border-zinc-700 transition shrink-0"
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-sm">
          {error}
        </div>
      )}

      {/* Selected Instrument OHLCV Chart & Summary */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-zinc-800 pb-4">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold text-zinc-100">
                {selectedSymbol} ({activeRow?.name || selectedSymbol.replace("USDT", "")})
              </h2>
              {activeRow && (
                <span
                  className={`text-xs font-bold px-2 py-0.5 rounded ${
                    (priceChanges[selectedSymbol] ?? activeRow.changePercent) >= 0
                      ? "bg-emerald-500/10 text-emerald-400"
                      : "bg-rose-500/10 text-rose-400"
                  }`}
                >
                  {(priceChanges[selectedSymbol] ?? activeRow.changePercent) >= 0 ? "+" : ""}
                  {(priceChanges[selectedSymbol] ?? activeRow.changePercent).toFixed(2)}%
                </span>
              )}
            </div>
            {activeRow && (
              <div className="flex flex-wrap gap-4 text-xs text-zinc-400 mt-1.5">
                <span>
                  Price:{" "}
                  <strong className="text-zinc-100 font-mono">
                    {formatPrice(prices[selectedSymbol] ?? activeRow.price)}
                  </strong>
                </span>
                <span>
                  24h High: <strong className="text-zinc-200 font-mono">{formatPrice(activeRow.high24h)}</strong>
                </span>
                <span>
                  24h Low: <strong className="text-zinc-200 font-mono">{formatPrice(activeRow.low24h)}</strong>
                </span>
                <span>
                  24h Volume:{" "}
                  <strong className="text-zinc-200 font-mono">
                    {activeRow.volume24h.toLocaleString("en-US", { maximumFractionDigits: 2 })}{" "}
                    {activeRow.asset}
                  </strong>
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-zinc-950 border border-zinc-800 rounded-lg p-1 gap-1">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf.value}
                  onClick={() => setTimeframe(tf.value)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded transition ${
                    timeframe === tf.value
                      ? "bg-blue-600 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                setSelectedAsset(selectedSymbol);
                router.push("/trading");
              }}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition"
            >
              Trade {selectedSymbol.replace("USDT", "")} →
            </button>
          </div>
        </div>

        <div className="h-[320px] w-full">
          {candlesLoading ? (
            <div className="h-full flex items-center justify-center text-zinc-500 text-sm">
              Loading {selectedSymbol} {timeframe} OHLCV data...
            </div>
          ) : candles.length === 0 ? (
            <div className="h-full flex items-center justify-center text-zinc-500 text-sm">
              No OHLCV candle data available.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={candles}>
                <defs>
                  <linearGradient id="mktPriceGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="time" stroke="#71717a" fontSize={11} minTickGap={30} />
                <YAxis
                  yAxisId="price"
                  domain={["auto", "auto"]}
                  stroke="#71717a"
                  fontSize={11}
                  tickFormatter={(v) => `$${Number(v).toLocaleString()}`}
                  width={75}
                />
                <YAxis yAxisId="vol" orientation="right" hide domain={[0, (max: number) => max * 4]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#09090b",
                    border: "1px solid #27272a",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Bar yAxisId="vol" dataKey="volume" fill="#3f3f46" opacity={0.45} />
                <Area
                  yAxisId="price"
                  type="monotone"
                  dataKey="close"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  fill="url(#mktPriceGrad)"
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Market Instruments Table */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex justify-between items-center">
          <h2 className="text-sm font-semibold text-zinc-100">Tracked Instruments ({filteredRows.length})</h2>
          <span className="text-xs text-zinc-500">Click any row to inspect OHLCV chart</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-zinc-500 text-sm">Loading market prices...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left min-w-[720px]">
              <thead className="bg-zinc-950 border-b border-zinc-800 text-xs text-zinc-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Watch</th>
                  <th className="px-4 py-3">Instrument</th>
                  <th className="px-4 py-3 text-right">Last Price</th>
                  <th className="px-4 py-3 text-right">24h Change</th>
                  <th className="px-4 py-3 text-right">24h High</th>
                  <th className="px-4 py-3 text-right">24h Low</th>
                  <th className="px-4 py-3 text-right">24h Volume</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {filteredRows.map((item) => {
                  const livePrice = prices[item.symbol] ?? item.price;
                  const liveChange = priceChanges[item.symbol] ?? item.changePercent;
                  const isWatched = watchlistSymbols.includes(item.symbol);
                  const isSelected = selectedSymbol === item.symbol;

                  return (
                    <tr
                      key={item.symbol}
                      onClick={() => setSelectedSymbol(item.symbol)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-blue-600/10" : "hover:bg-zinc-800/30"
                      }`}
                    >
                      <td
                        className="px-4 py-3"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWatchlist(item.symbol);
                        }}
                      >
                        <button
                          type="button"
                          className={`text-base ${isWatched ? "text-amber-400" : "text-zinc-600 hover:text-amber-400"}`}
                          title={isWatched ? "Remove from watchlist" : "Add to watchlist"}
                        >
                          {isWatched ? "★" : "☆"}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-zinc-100">{item.symbol}</div>
                        <div className="text-xs text-zinc-500">{item.name}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-zinc-100">
                        {formatPrice(livePrice)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-semibold ${
                          liveChange >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {liveChange >= 0 ? "+" : ""}
                        {liveChange.toFixed(2)}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-zinc-400">
                        {formatPrice(item.high24h)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-zinc-400">
                        {formatPrice(item.low24h)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-zinc-300">
                        {item.volume24h.toLocaleString("en-US", { maximumFractionDigits: 1 })}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAsset(item.symbol);
                            router.push("/trading");
                          }}
                          className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-md transition"
                        >
                          Trade
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
