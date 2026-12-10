import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { Position, Trade, Order, AgentSignal, AgentDiagnostic, PortfolioStats } from "../types/trading";
import { SocketStatus, binanceWebsocketService } from "../services/binanceService";
import { calculatePortfolioStats } from "../services/portfolioService";

let inFlightDashboardFetch: Promise<void> | null = null;

interface TradingStore {
  selectedAsset: string;
  setSelectedAsset: (symbol: string) => void;
  
  chartTimeframe: string;
  setChartTimeframe: (tf: string) => void;
  chartPreferences: Record<string, unknown> | null;
  setChartPreferences: (prefs: Record<string, unknown>) => void;

  // Real-time market prices streamed from socket (UI ONLY)
  prices: Record<string, number>;
  priceChanges: Record<string, number>;
  socketStatus: SocketStatus;
  updateSocketStatus: (status: SocketStatus) => void;

  // Authoritative Portfolio state from Backend
  balance: number;
  totalValue: number;
  unrealizedPnL: number;
  realizedPnL: number;
  positions: Position[];
  pendingOrders: Order[];
  history: Trade[];
  
  // AI Agent states
  agentDiagnostics: AgentDiagnostic[];
  agentSignals: Record<string, AgentSignal>;
  latestConsensusReasoning: string;
  latestConsensusConfidence: number;

  watchlistSymbols: string[];
  setWatchlistSymbols: (symbols: string[]) => void;
  portfolioMetrics: { timestamp: string; totalValue: number; cash: number; realizedPnL: number; unrealizedPnL: number; drawDown: number }[];
  portfolioStats: PortfolioStats | null;
  isDashboardLoading: boolean;
  dashboardError: string | null;
  isMarketLoading: boolean;
  marketError: string | null;

  // Actions
  fetchDashboardData: () => Promise<void>;
  fetchMarketData: (symbols: string[]) => Promise<void>;
  updatePrice: (symbol: string, price: number, changePercent: number) => void;
  
  // AI and Data History
  historicalKlines: Record<string, number[]>;
  isWarmingUp: boolean;
  setHistoricalKlines: (symbol: string, klines: number[]) => void;
  updateKlineClose: (symbol: string, price: number, historyPrices: number[]) => void;
  executeOrder: (order: { symbol: string; type: "LONG" | "SHORT"; orderType: "MARKET" | "LIMIT"; amount: number; price?: number; stopLoss?: number; takeProfit?: number }) => Promise<{ success: boolean; error?: string }>;
  cancelOrder: (id: string) => Promise<void>;
  closePosition: (id: string, reason?: "MANUAL" | "STOP_LOSS" | "TAKE_PROFIT" | "LIQUIDATION") => Promise<void>;
  resetStore: () => Promise<void>;
  
  // Analytics selector
  getStats: () => PortfolioStats;
}

const INITIAL_BALANCE = 100000;
const lastTickSyncBySymbol: Record<string, number> = {};
const TICK_SYNC_THROTTLE_MS = 5000;

export const useTradingStore = create<TradingStore>()(
  persist(
    (set, get) => {
      // Pre-seed agent diagnostic states matching the beautiful UI
      const initialDiagnostics: AgentDiagnostic[] = [
        {
          id: "market-data", name: "Market Data Agent", role: "OHLCV & Ticker Collector", icon: "📡", status: "ACTIVE", confidence: 95, health: "HEALTHY", latency: "12ms", uptime: "99.98%",
          activity: ["Collecting OHLCV candles and 24h market volume."],
        },
        {
          id: "technical-analysis", name: "Technical Analysis Agent", role: "Indicators & Trend Signals", icon: "📈", status: "EXECUTING", confidence: 88, health: "HEALTHY", latency: "8ms", uptime: "100.0%",
          activity: ["Computing EMA, SMA, RSI, MACD, and ATR signals."],
        },
        {
          id: "market-regime", name: "Market Regime Agent", role: "Volatility & Trend Regime Classifier", icon: "🧭", status: "ANALYZING", confidence: 82, health: "HEALTHY", latency: "10ms", uptime: "99.95%",
          activity: ["Classifying market trend and volatility regime."],
        },
        {
          id: "sentiment-analysis", name: "Sentiment Analysis Agent", role: "Simulated News & Sentiment Scorer", icon: "💬", status: "ACTIVE", confidence: 76, health: "HEALTHY", latency: "22ms", uptime: "99.92%",
          activity: ["Evaluating simulated news & market momentum polarity."],
        },
        {
          id: "prediction-agent", name: "Prediction Agent", role: "Short-Horizon Return Forecaster", icon: "🔮", status: "ANALYZING", confidence: 79, health: "HEALTHY", latency: "15ms", uptime: "99.95%",
          activity: ["Projecting short-horizon directional move and target price."],
        },
        {
          id: "risk-management", name: "Risk Management Agent", role: "Position Sizing, SL/TP & Exposure Guard", icon: "🛡️", status: "ACTIVE", confidence: 98, health: "HEALTHY", latency: "5ms", uptime: "100.0%",
          activity: ["Validating exposure caps, stop-loss, R/R, and daily loss limits."],
        },
        {
          id: "portfolio-allocation", name: "Portfolio Allocation Agent", role: "Capital Weight & Exposure Optimizer", icon: "💼", status: "ACTIVE", confidence: 88, health: "HEALTHY", latency: "14ms", uptime: "99.95%",
          activity: ["Calculating optimal capital allocation and cash reserve."],
        },
        {
          id: "execution-agent", name: "Trade Execution Agent", role: "Paper Order Staging & Fee Estimator", icon: "⚡", status: "ACTIVE", confidence: 99, health: "HEALTHY", latency: "2ms", uptime: "100.0%",
          activity: ["Staging simulated paper orders with fee and slippage estimates."],
        },
        {
          id: "supervisor-agent", name: "Supervisor Agent", role: "Multi-Agent Workflow Coordinator", icon: "🧠", status: "ACTIVE", confidence: 95, health: "HEALTHY", latency: "4ms", uptime: "100.0%",
          activity: ["Coordinating all 9 simulated agents in DEMO/SIMULATION MODE."],
        },
      ];

      return {
        selectedAsset: "BTCUSDT",
        chartTimeframe: "60",
        prices: {},
        priceChanges: {},
        socketStatus: "DISCONNECTED",
        
        balance: INITIAL_BALANCE,
        totalValue: INITIAL_BALANCE,
        unrealizedPnL: 0,
        realizedPnL: 0,
        positions: [],
        pendingOrders: [],
        history: [],
        
        agentDiagnostics: initialDiagnostics,
        agentSignals: {},
        latestConsensusReasoning: "Awaiting candle closing indicators to form weighted consensus trade actions.",
        latestConsensusConfidence: 50,
        watchlistSymbols: [],
        portfolioMetrics: [],
        portfolioStats: null,
        isDashboardLoading: true,
        dashboardError: null,
        isMarketLoading: true,
        marketError: null,

        fetchDashboardData: async () => {
          if (inFlightDashboardFetch) {
            return inFlightDashboardFetch;
          }
          set({ isDashboardLoading: true, dashboardError: null });
          inFlightDashboardFetch = (async () => {
          try {
            const [dashRes, sigRes, agentsRes, ordersRes] = await Promise.all([
              fetch("/api/dashboard"),
              fetch("/api/signals"),
              fetch("/api/agents"),
              fetch("/api/orders")
            ]);

            let dashData: any = {};
            if (dashRes.ok) {
              dashData = await dashRes.json();
            } else {
              console.warn("Dashboard API failed.");
            }

            const sigData = sigRes.ok ? await sigRes.json() : { signals: [] };
            const agentsData = agentsRes.ok ? await agentsRes.json() : { agents: [] };
            const ordersData = ordersRes.ok ? await ordersRes.json() : [];

            // Strict Backend as Single Source of Truth
            const nextBalance = dashData.portfolio?.balance ?? INITIAL_BALANCE;
            const nextTotalValue = dashData.portfolio?.totalValue ?? INITIAL_BALANCE;
            const nextUnrealizedPnL = dashData.portfolio?.unrealizedPnL ?? 0;
            const nextRealizedPnL = dashData.portfolio?.realizedPnL ?? 0;
            const nextPositions = dashData.activePositions ?? [];
            const nextOrders = ordersData.length > 0 ? ordersData : [];
            const nextHistory = dashData.executionHistory ?? [];
            
            const mergedDiagnostics = initialDiagnostics.map(diag => {
              const dbAgent = agentsData.agents?.find((a: any) => a.id === diag.id);
              return {
                ...diag,
                status: dbAgent?.status || diag.status,
                health: dbAgent?.health || diag.health,
                activity: dbAgent?.activity && dbAgent.activity.length > 0 ? dbAgent.activity : diag.activity,
              };
            });

            const parsedSignals = sigData.signals || {};
            const consensusStr = sigData.consensus?.reasoning || "Awaiting signal computations...";
            const consensusConf = sigData.consensus?.confidence || 50;

            const prevWatchlist = get().watchlistSymbols;
            const nextWatchlistRaw: string[] = Array.isArray(dashData.watchlist) ? dashData.watchlist : [];
            const watchlistChanged =
              prevWatchlist.length !== nextWatchlistRaw.length ||
              prevWatchlist.some((sym, idx) => sym !== nextWatchlistRaw[idx]);

            set({
              balance: nextBalance,
              totalValue: nextTotalValue,
              unrealizedPnL: nextUnrealizedPnL,
              realizedPnL: nextRealizedPnL,
              positions: nextPositions,
              pendingOrders: nextOrders,
              history: nextHistory,
              watchlistSymbols: watchlistChanged ? nextWatchlistRaw : prevWatchlist,
              portfolioMetrics: dashData.metrics || [],
              portfolioStats: dashData.portfolio ? {
                totalValue: nextTotalValue,
                cash: nextBalance,
                unrealizedPnL: nextUnrealizedPnL,
                realizedPnL: nextRealizedPnL,
                winRate: dashData.portfolio.winRate ?? 0,
                sharpeRatio: dashData.portfolio.sharpeRatio ?? 0,
                maxDrawdown: dashData.portfolio.maxDrawdown ?? 0,
                leverage: dashData.portfolio.systemLeverage ?? 0,
                exposure: dashData.portfolio.netExposure ?? 0,
                netBeta: dashData.portfolio.netBeta ?? 0,
                valueAtRisk: dashData.portfolio.valueAtRisk ?? 0,
                equityCurve: dashData.portfolio.equityCurve ?? [],
              } : null,
              agentDiagnostics: mergedDiagnostics,
              agentSignals: parsedSignals,
              latestConsensusReasoning: consensusStr,
              latestConsensusConfidence: consensusConf,
              isDashboardLoading: false,
            });

          } catch (err) {
            console.error("Dashboard fetch error:", err);
            set({ isDashboardLoading: false, dashboardError: String(err) });
          } finally {
            inFlightDashboardFetch = null;
          }
          })();
          return inFlightDashboardFetch;
        },

        fetchMarketData: async (symbols) => {
          set({ isMarketLoading: true, marketError: null });
          try {
            const res = await fetch(`/api/market?symbols=${encodeURIComponent(JSON.stringify(symbols))}`);
            if (!res.ok) throw new Error("Failed to load market data");
            const data = await res.json();
            
            const state = get();
            const nextPrices = { ...state.prices };
            const nextPriceChanges = { ...state.priceChanges };
            
            if (data.symbols && Array.isArray(data.symbols)) {
              data.symbols.forEach((s: any) => {
                nextPrices[s.symbol] = s.price;
                nextPriceChanges[s.symbol] = s.changePercent;
              });
            }

            set({
              prices: nextPrices,
              priceChanges: nextPriceChanges,
              isMarketLoading: false,
            });

            binanceWebsocketService.connect(symbols);
          } catch (err) {
            console.error("Market fetch error:", err);
            set({ isMarketLoading: false, marketError: String(err) });
          }
        },

        setSelectedAsset: (symbol) => set({ selectedAsset: symbol }),
        updateSocketStatus: (status) => set({ socketStatus: status }),

        // Prices are updated strictly for UI (chart/ticker), and throttled for backend tick evaluation
        updatePrice: (symbol, price, changePercent) => {
          const state = get();
          
          set({
            prices: { ...state.prices, [symbol]: price },
            priceChanges: { ...state.priceChanges, [symbol]: changePercent },
          });

          // Only forward ticks to backend engine every 5s per symbol (and only if positions or pending orders exist)
          if (state.positions.length === 0 && state.pendingOrders.length === 0) {
            return;
          }
          const now = Date.now();
          if (now - (lastTickSyncBySymbol[symbol] || 0) < TICK_SYNC_THROTTLE_MS) {
            return;
          }
          lastTickSyncBySymbol[symbol] = now;

          fetch("/api/engine/tick", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              symbol,
              price,
              isKlineClosed: false
            })
          }).then(res => res.json()).then(result => {
             // If limits or liquidations triggered on the backend, fetch fresh portfolio state
             if (result.ok && result.actionTriggered) {
                 get().fetchDashboardData();
             }
          }).catch(() => {});
        },

        updateKlineClose: async (symbol, closePrice, historyPrices) => {
          const state = get();
          
          let combinedHistory = state.historicalKlines[symbol] || [];
          if (historyPrices && historyPrices.length > 0) {
            combinedHistory = [...combinedHistory, ...historyPrices];
          } else {
            combinedHistory = [...combinedHistory, closePrice];
          }

          if (combinedHistory.length > 100) {
            combinedHistory = combinedHistory.slice(combinedHistory.length - 100);
          }
          
          set({ historicalKlines: { ...state.historicalKlines, [symbol]: combinedHistory } });

          // Forward kline close to backend engine for authoritative AI consensus
          try {
            const res = await fetch("/api/engine/tick", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                symbol,
                price: closePrice,
                isKlineClosed: true,
                historyPrices: combinedHistory
              })
            });
            if (!res.ok) {
              return;
            }
            const result = await res.json();
            
            // Re-fetch dashboard state to get fresh signals, agent states, and any new executions
            if (result.ok && (result.aiTriggered || result.limitsChecked)) {
                get().fetchDashboardData();
            }
          } catch (err) {
            console.error("Engine tick error:", err);
          }
        },

        executeOrder: async (order) => {
          try {
            const res = await fetch("/api/orders", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(order)
            });
            
            const result = await res.json().catch(() => ({}));
            
            if (!res.ok || !result.success) {
              return { success: false, error: result.error || "Order execution failed on server" };
            }

            get().fetchDashboardData();
            return { success: true };
          } catch (err: any) {
            return { success: false, error: err.message || String(err) };
          }
        },

        cancelOrder: async (id) => {
          try {
            await fetch(`/api/orders?id=${id}`, { method: "DELETE" });
            get().fetchDashboardData();
          } catch (err) {
            console.error("Cancel order error:", err);
          }
        },

        closePosition: async (id, reason = "MANUAL") => {
          const state = get();
          const pos = state.positions.find((p) => p.id === id);
          if (!pos) return;
          
          // Optimistically remove for snappier UI
          set({ positions: state.positions.filter((p) => p.id !== id) });

          try {
            await fetch(`/api/positions?id=${id}&reason=${reason}`, { method: "DELETE" });
            get().fetchDashboardData();
          } catch (err) {
            console.error("Close position error:", err);
            get().fetchDashboardData(); // revert optimistic on error
          }
        },

        resetStore: async () => {
          try {
            const res = await fetch("/api/portfolio/reset", { method: "POST" });
            if (res.ok) {
              await get().fetchDashboardData();
              return;
            }
          } catch (err) {
            console.error("Reset portfolio error:", err);
          }
          set({
            balance: INITIAL_BALANCE,
            totalValue: INITIAL_BALANCE,
            unrealizedPnL: 0,
            realizedPnL: 0,
            positions: [],
            pendingOrders: [],
            history: [],
            portfolioStats: null,
          });
        },

        // Portfolio metrics aggregator (uses live calculated stats)
        getStats: () => {
          const state = get();
          if (state.portfolioStats && state.positions.length === 0 && state.history.length === 0 && state.portfolioMetrics.length === 0) {
            return state.portfolioStats;
          }
          return calculatePortfolioStats(
            state.balance,
            state.positions,
            state.history,
            state.portfolioMetrics
          );
        },
        
        historicalKlines: {},
        isWarmingUp: false,
        
        setChartTimeframe: (tf) => set({ chartTimeframe: tf }),
        chartPreferences: null,
        setChartPreferences: (prefs) => set({ chartPreferences: prefs }),

        setHistoricalKlines: (symbol: string, klines: number[]) => {
          set((state) => ({
            historicalKlines: { ...state.historicalKlines, [symbol]: klines },
            isWarmingUp: false,
          }));
        },

        setWatchlistSymbols: (symbols) => set({ watchlistSymbols: symbols }),
      };
    },
    {
      name: "quant-store",
      partialize: (state) => ({
        // ONLY persist UI preferences
        selectedAsset: state.selectedAsset,
        chartTimeframe: state.chartTimeframe,
        chartPreferences: state.chartPreferences,
        watchlistSymbols: state.watchlistSymbols,
      }),
    }
  )
);
