export interface OHLCV {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
}

export async function fetchOHLCV(
  symbol: string,
  interval: string = '1h',
  limit: number = 100
): Promise<OHLCV[]> {
  try {
    const baseUrl = process.env.TEST_MOCK_BINANCE_URL || "https://api.binance.com";
    const url = `${baseUrl}/api/v3/klines?symbol=${symbol.toUpperCase()}&interval=${interval}&limit=${limit}`;
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`Binance API returned ${response.status}: ${response.statusText}`);
    }
    const data = await response.json();
    return data.map((kline: any[]) => ({
      openTime: kline[0],
      open: parseFloat(kline[1]),
      high: parseFloat(kline[2]),
      low: parseFloat(kline[3]),
      close: parseFloat(kline[4]),
      volume: parseFloat(kline[5]),
      closeTime: kline[6],
    }));
  } catch (error) {
    console.error("Failed to fetch OHLCV:", error);
    return [];
  }
}
