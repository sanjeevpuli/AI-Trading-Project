export interface DemoCandle {
  time: string;
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketInstrument {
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

const BASE_INSTRUMENTS: Record<
  string,
  { name: string; basePrice: number; change24h: number; volume24h: number }
> = {
  BTCUSDT: { name: "Bitcoin", basePrice: 68420.5, change24h: 2.14, volume24h: 28450.2 },
  ETHUSDT: { name: "Ethereum", basePrice: 3485.2, change24h: 1.68, volume24h: 194200.5 },
  SOLUSDT: { name: "Solana", basePrice: 158.4, change24h: 3.45, volume24h: 2150400.0 },
  BNBUSDT: { name: "BNB", basePrice: 592.8, change24h: 0.92, volume24h: 312500.0 },
  ADAUSDT: { name: "Cardano", basePrice: 0.624, change24h: -1.15, volume24h: 98500000.0 },
  XRPUSDT: { name: "XRP", basePrice: 0.582, change24h: -0.64, volume24h: 145000000.0 },
  DOGEUSDT: { name: "Dogecoin", basePrice: 0.148, change24h: 4.12, volume24h: 620000000.0 },
  AVAXUSDT: { name: "Avalanche", basePrice: 36.75, change24h: 1.95, volume24h: 1850000.0 },
};

function seededRandom(seed: number): number {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

const INTERVAL_MS: Record<string, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "1h": 3_600_000,
  "4h": 14_400_000,
  "1d": 86_400_000,
};

export function getDemoMarketTickers(symbols: string[]): MarketInstrument[] {
  return symbols.map((raw) => {
    const symbol = raw.toUpperCase();
    const meta = BASE_INSTRUMENTS[symbol] ?? {
      name: symbol.replace("USDT", ""),
      basePrice: 100.0,
      change24h: 0.5,
      volume24h: 10000.0,
    };
    const high24h = Number((meta.basePrice * 1.028).toFixed(meta.basePrice < 2 ? 4 : 2));
    const low24h = Number((meta.basePrice * 0.974).toFixed(meta.basePrice < 2 ? 4 : 2));
    return {
      symbol,
      asset: symbol.replace("USDT", ""),
      name: meta.name,
      price: meta.basePrice,
      changePercent: meta.change24h,
      high24h,
      low24h,
      volume24h: meta.volume24h,
      quoteVolume24h: Number((meta.volume24h * meta.basePrice).toFixed(2)),
    };
  });
}

export function getDemoPriceMap(symbols: string[]): Record<string, number> {
  const result: Record<string, number> = {};
  getDemoMarketTickers(symbols).forEach((t) => {
    result[t.symbol] = t.price;
  });
  return result;
}

export function getDemoOHLCVCandles(
  symbol: string,
  interval: string = "1h",
  limit: number = 100
): DemoCandle[] {
  const norm = symbol.toUpperCase();
  const meta = BASE_INSTRUMENTS[norm] ?? {
    name: norm.replace("USDT", ""),
    basePrice: 100.0,
    change24h: 0.5,
    volume24h: 10000.0,
  };

  const stepMs = INTERVAL_MS[interval] ?? 3_600_000;
  const now = Date.now();
  const candles: DemoCandle[] = [];
  let price = meta.basePrice * 0.94;
  const decimals = meta.basePrice < 2 ? 4 : 2;

  const symbolSeed = norm.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);

  for (let i = 0; i < limit; i++) {
    const openTime = now - (limit - i) * stepMs;
    const r1 = seededRandom(symbolSeed + i * 1.37);
    const r2 = seededRandom(symbolSeed + i * 2.91);
    const wave = Math.sin(i / 6) * 0.008;
    const drift = 0.0007 + wave + (r1 - 0.48) * 0.018;

    const open = price;
    const close = Math.max(open * (1 + drift), 0.0001);
    const wickHigh = Math.max(open, close) * (1 + r2 * 0.007);
    const wickLow = Math.min(open, close) * (1 - (1 - r2) * 0.007);
    const volume = (meta.volume24h / 24) * (0.6 + r1 * 0.9);

    candles.push({
      openTime,
      time: new Date(openTime).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      open: Number(open.toFixed(decimals)),
      high: Number(wickHigh.toFixed(decimals)),
      low: Number(wickLow.toFixed(decimals)),
      close: Number(close.toFixed(decimals)),
      volume: Number(volume.toFixed(2)),
    });

    price = close;
  }

  return candles;
}
