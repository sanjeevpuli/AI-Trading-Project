import { calculateEMA, calculateRSI, calculateMACD } from "../../../indicators";
import { OHLCV } from "./marketData";

export interface TechnicalIndicators {
  price: number;
  ema20: number;
  ema50: number;
  rsi: number;
  macd: { line: number; signal: number; histogram: number };
  atr: number;
}

export interface VolumeMetrics {
  currentVolume: number;
  averageVolume: number;
  volumeSpike: boolean;
  trend: 'increasing' | 'decreasing' | 'flat';
}

export interface PriceActionMetrics {
  trend: 'HH/HL' | 'LH/LL' | 'RANGING';
  support: number;
  resistance: number;
  candlePattern: 'BULLISH_ENGULFING' | 'BEARISH_ENGULFING' | 'DOJI' | 'NONE';
  breakout: 'UP' | 'DOWN' | 'NONE';
}

export function get_technical_indicators(klines: OHLCV[]): TechnicalIndicators {
  const prices = klines.map((k) => k.close);
  const currentPrice = prices[prices.length - 1] || 0;

  const ema20Arr = calculateEMA(prices, 20);
  const ema50Arr = calculateEMA(prices, 50);
  const rsiArr = calculateRSI(prices, 14);
  const macdData = calculateMACD(prices, 12, 26, 9);

  const ema20 = ema20Arr[ema20Arr.length - 1] || currentPrice;
  const ema50 = ema50Arr[ema50Arr.length - 1] || currentPrice;
  const rsi = rsiArr[rsiArr.length - 1] || 50;
  
  const macd = {
    line: macdData.macdLine[macdData.macdLine.length - 1] || 0,
    signal: macdData.signalLine[macdData.signalLine.length - 1] || 0,
    histogram: macdData.histogram[macdData.histogram.length - 1] || 0,
  };

  // Basic ATR calculation
  let atr = 0;
  if (klines.length > 14) {
    let trueRanges = [];
    for (let i = 1; i < klines.length; i++) {
      const high = klines[i].high;
      const low = klines[i].low;
      const prevClose = klines[i - 1].close;
      const tr = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
      trueRanges.push(tr);
    }
    const sumTr = trueRanges.slice(-14).reduce((a, b) => a + b, 0);
    atr = sumTr / 14;
  }

  return { price: currentPrice, ema20, ema50, rsi, macd, atr };
}

export function get_volume_metrics(klines: OHLCV[]): VolumeMetrics {
  if (klines.length < 20) {
    return { currentVolume: 0, averageVolume: 0, volumeSpike: false, trend: 'flat' };
  }
  const volumes = klines.map((k) => k.volume);
  const currentVolume = volumes[volumes.length - 1];
  const recentVolumes = volumes.slice(-21, -1);
  const averageVolume = recentVolumes.reduce((a, b) => a + b, 0) / 20;

  const volumeSpike = currentVolume > averageVolume * 2;
  const prevVolume = volumes[volumes.length - 2];
  
  let trend: 'increasing' | 'decreasing' | 'flat' = 'flat';
  if (currentVolume > prevVolume * 1.1) trend = 'increasing';
  else if (currentVolume < prevVolume * 0.9) trend = 'decreasing';

  return { currentVolume, averageVolume, volumeSpike, trend };
}

export function get_price_action(klines: OHLCV[]): PriceActionMetrics {
  if (klines.length < 10) {
    return { trend: 'RANGING', support: 0, resistance: 0, candlePattern: 'NONE', breakout: 'NONE' };
  }
  
  const highs = klines.map((k) => k.high);
  const lows = klines.map((k) => k.low);
  const current = klines[klines.length - 1];
  const previous = klines[klines.length - 2];

  // Basic support/resistance using 20-period min/max
  const recentHighs = highs.slice(-20);
  const recentLows = lows.slice(-20);
  const resistance = Math.max(...recentHighs);
  const support = Math.min(...recentLows);

  // Simple HH/HL trend logic
  let trend: 'HH/HL' | 'LH/LL' | 'RANGING' = 'RANGING';
  if (current.high > previous.high && current.low > previous.low) {
    trend = 'HH/HL';
  } else if (current.high < previous.high && current.low < previous.low) {
    trend = 'LH/LL';
  }

  // Basic candle patterns
  let candlePattern: 'BULLISH_ENGULFING' | 'BEARISH_ENGULFING' | 'DOJI' | 'NONE' = 'NONE';
  const currentBody = Math.abs(current.close - current.open);
  const previousBody = Math.abs(previous.close - previous.open);
  const currentSize = current.high - current.low;
  
  if (currentSize > 0 && currentBody / currentSize < 0.1) {
    candlePattern = 'DOJI';
  } else if (current.close > current.open && previous.close < previous.open && current.open < previous.close && current.close > previous.open) {
    candlePattern = 'BULLISH_ENGULFING';
  } else if (current.close < current.open && previous.close > previous.open && current.open > previous.close && current.close < previous.open) {
    candlePattern = 'BEARISH_ENGULFING';
  }

  // Breakout detection
  let breakout: 'UP' | 'DOWN' | 'NONE' = 'NONE';
  if (current.close > resistance * 0.999) {
    breakout = 'UP';
  } else if (current.close < support * 1.001) {
    breakout = 'DOWN';
  }

  return { trend, support, resistance, candlePattern, breakout };
}
