import { NextResponse } from "next/server";
import { getDemoMarketTickers, getDemoOHLCVCandles } from "@/lib/services/demoMarketData";

const INSTRUMENT_NAMES: Record<string, string> = {
  BTCUSDT: "Bitcoin",
  ETHUSDT: "Ethereum",
  SOLUSDT: "Solana",
  BNBUSDT: "BNB",
  ADAUSDT: "Cardano",
  XRPUSDT: "XRP",
  DOGEUSDT: "Dogecoin",
  AVAXUSDT: "Avalanche",
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const action = searchParams.get("action") || "tickers";
  const symbolsParam = searchParams.get("symbols");

  if (action === "candles") {
    const symbol = (searchParams.get("symbol") || "BTCUSDT").toUpperCase();
    const interval = searchParams.get("interval") || "1h";
    const limit = Math.min(Math.max(Number(searchParams.get("limit") || 100), 10), 500);

    try {
      const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(
        symbol
      )}&interval=${encodeURIComponent(interval)}&limit=${limit}`;
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      if (!response.ok) {
        throw new Error(`Binance klines returned ${response.status}`);
      }
      const raw = await response.json();
      const candles = raw.map((c: (string | number)[]) => ({
        openTime: Number(c[0]),
        time: new Date(Number(c[0])).toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        open: parseFloat(String(c[1])),
        high: parseFloat(String(c[2])),
        low: parseFloat(String(c[3])),
        close: parseFloat(String(c[4])),
        volume: parseFloat(String(c[5])),
      }));

      return NextResponse.json(
        {
          symbol,
          interval,
          connection: "CONNECTED",
          provider: "Binance REST (Live)",
          isDemo: false,
          candles,
          timestamp: new Date().toISOString(),
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn("[Market API] Live candles unavailable, serving DEMO_FALLBACK:", msg);
      const candles = getDemoOHLCVCandles(symbol, interval, limit);
      return NextResponse.json(
        {
          symbol,
          interval,
          connection: "DEMO_FALLBACK",
          provider: "Demo Market Data Fallback (Live feed unavailable)",
          isDemo: true,
          candles,
          timestamp: new Date().toISOString(),
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }
  }

  let symbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "ADAUSDT", "XRPUSDT"];
  if (symbolsParam) {
    try {
      const parsed = JSON.parse(symbolsParam);
      if (Array.isArray(parsed) && parsed.length > 0) {
        symbols = parsed;
      }
    } catch {
      symbols = symbolsParam.split(",").map((s) => s.trim()).filter(Boolean);
    }
  }

  symbols = Array.from(new Set(symbols.map((s) => s.toUpperCase())));

  try {
    const formattedSymbols = JSON.stringify(symbols);
    const binanceUrl = `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(
      formattedSymbols
    )}`;

    const response = await fetch(binanceUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error(`Binance API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    const formattedData = data.map((ticker: Record<string, string>) => ({
      symbol: ticker.symbol,
      asset: ticker.symbol.replace("USDT", ""),
      name: INSTRUMENT_NAMES[ticker.symbol] || ticker.symbol.replace("USDT", ""),
      price: parseFloat(ticker.lastPrice),
      changePercent: parseFloat(ticker.priceChangePercent),
      high24h: parseFloat(ticker.highPrice),
      low24h: parseFloat(ticker.lowPrice),
      volume24h: parseFloat(ticker.volume),
      quoteVolume24h: parseFloat(ticker.quoteVolume),
    }));

    return NextResponse.json(
      {
        connection: "CONNECTED",
        provider: "Binance REST (Live)",
        isDemo: false,
        latency: "Live",
        symbols: formattedData,
        timestamp: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn("[Market API] Live tickers unavailable, serving DEMO_FALLBACK:", msg);

    return NextResponse.json(
      {
        connection: "DEMO_FALLBACK",
        provider: "Demo Market Data Fallback (Live feed unavailable)",
        isDemo: true,
        latency: "Demo",
        symbols: getDemoMarketTickers(symbols),
        timestamp: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
