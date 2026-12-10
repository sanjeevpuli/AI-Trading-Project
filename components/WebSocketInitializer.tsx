"use client";

import { useEffect } from "react";
import { marketDataAgent } from "@/lib/services/ai/marketData";
import { useTradingStore } from "@/lib/store/tradingStore";
import { useAuth } from "@/context/AuthContext";

/**
 * WebSocketInitializer — Mounts once at the app root level.
 * Wires the Market Data Agent to the Zustand trading store when authenticated.
 */
export default function WebSocketInitializer() {
  const { user } = useAuth();
  const updatePrice = useTradingStore((s) => s.updatePrice);
  const updateKlineClose = useTradingStore((s) => s.updateKlineClose);
  const updateSocketStatus = useTradingStore((s) => s.updateSocketStatus);

  const fetchMarketData = useTradingStore((s) => s.fetchMarketData);
  const watchlistSymbols = useTradingStore((s) => s.watchlistSymbols);

  useEffect(() => {
    return () => {
      marketDataAgent.shutdown();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      marketDataAgent.shutdown();
      return;
    }

    let cancelled = false;
    const baseSymbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "ADAUSDT", "XRPUSDT"];
    const allSymbols = Array.from(new Set([...baseSymbols, ...watchlistSymbols]));

    fetchMarketData(allSymbols);

    marketDataAgent.initialize(allSymbols, {
      onStatusChange: (status) => updateSocketStatus(status),
      onTick: (symbol, price, changePercent) => updatePrice(symbol, price, changePercent),
      onCandleClose: (symbol, closePrice, isClosed, historyPrices) => {
        if (isClosed && historyPrices && historyPrices.length > 0) {
          updateKlineClose(symbol, closePrice, historyPrices);
        }
      },
    });

    const warmupAsset = async (symbol: string) => {
      try {
        const history = await marketDataAgent.fetchHistoricalCandles(symbol);
        if (!cancelled) {
          useTradingStore.getState().setHistoricalKlines(symbol, history);
        }
      } catch (error) {
        console.error(`Failed to fetch history for ${symbol}:`, error);
      }
    };

    allSymbols.forEach((symbol) => warmupAsset(symbol));

    return () => {
      cancelled = true;
      marketDataAgent.shutdown();
    };
  }, [user, watchlistSymbols, fetchMarketData, updateSocketStatus, updatePrice, updateKlineClose]);

  return null;
}
