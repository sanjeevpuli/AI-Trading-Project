"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useTradingStore } from "@/lib/store/tradingStore";
import { formatPrice } from "@/lib/binance";
import { useRouter } from "next/navigation";

interface AgentStepResult {
  agent_id: string;
  name: string;
  role: string;
  icon: string;
  mode: string;
  status: "IDLE" | "RUNNING" | "COMPLETED" | "ERROR";
  current_task: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  timestamp: string | null;
  duration_ms: number;
  logs: string[];
  error: string | null;
}

interface SupervisorProposal {
  symbol: string;
  action: "BUY" | "SELL" | "HOLD";
  side: "LONG" | "SHORT";
  orderType: "MARKET";
  amount: number;
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  notionalUsd: number;
  riskRewardRatio: number;
  riskPerTradePct: number;
  estimatedFeeUsd: number;
  approvedByRisk: boolean;
  rejectionReason: string | null;
  canAccept: boolean;
  isDemoMarketData: boolean;
}

interface WorkflowRunRecord {
  run_id: string;
  symbol: string;
  interval: string;
  workflow_status: string;
  mode: string;
  action: string;
  confidence: number;
  proposal: SupervisorProposal | null;
  summary: string;
  duration_ms: number;
  created_at: string;
  agents: AgentStepResult[];
}

interface MarketAnalystResult {
  symbol: string;
  market_direction: string;
  technical_interpretation: string;
  sentiment_interpretation: string;
  market_regime_interpretation: string;
  potential_risks: string;
  final_assessment: "BUY" | "SELL" | "WAIT";
  confidence_score: number;
  detailed_reasoning: string;
  model: string;
  advisory_only: boolean;
  generated_at: string;
}

interface OllamaStatus {
  connected: boolean;
  model: string;
  model_available: boolean;
  error?: string;
}

const SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "ADAUSDT", "XRPUSDT"];
const INTERVALS = ["15m", "1h", "4h", "1d"];

export default function AgentsDashboard() {
  const router = useRouter();
  const executeOrder = useTradingStore((s) => s.executeOrder);
  const fetchDashboardData = useTradingStore((s) => s.fetchDashboardData);

  const [symbol, setSymbol] = useState("BTCUSDT");
  const [interval, setIntervalVal] = useState("1h");
  const [agents, setAgents] = useState<AgentStepResult[]>([]);
  const [history, setHistory] = useState<WorkflowRunRecord[]>([]);
  const [activeRun, setActiveRun] = useState<WorkflowRunRecord | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [executingTrade, setExecutingTrade] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tradeFeedback, setTradeFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [expandedAgent, setExpandedAgent] = useState<string | null>(null);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [analystResult, setAnalystResult] = useState<MarketAnalystResult | null>(null);
  const [analyzingLLM, setAnalyzingLLM] = useState(false);
  const [analystError, setAnalystError] = useState<string | null>(null);

  const loadWorkflowState = useCallback(async () => {
    try {
      const res = await fetch("/api/agents/workflow", { cache: "no-store" });
      const data = await res.json();
      setBackendOnline(Boolean(data.backendOnline));
      if (data.agents) setAgents(data.agents);
      if (data.history) {
        setHistory(data.history);
        if (data.history.length > 0) {
          setActiveRun(data.history[0]);
        }
      }
      if (!data.backendOnline) {
        setError(data.error || "Python backend service is offline.");
      } else {
        setError(null);
      }
    } catch (err) {
      setBackendOnline(false);
      setError(err instanceof Error ? err.message : "Failed to connect to agent backend.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOllamaStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/agents/analyst", { cache: "no-store" });
      const data = await res.json();
      setOllamaStatus(data);
    } catch {
      setOllamaStatus({ connected: false, model: "qwen2.5:3b", model_available: false });
    }
  }, []);

  useEffect(() => {
    loadWorkflowState();
    loadOllamaStatus();
  }, [loadWorkflowState, loadOllamaStatus]);

  const handleGenerateAIAnalysis = async () => {
    if (!activeRun || !activeRun.agents?.length) return;
    setAnalyzingLLM(true);
    setAnalystError(null);
    try {
      const res = await fetch("/api/agents/analyst", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: activeRun.symbol,
          interval: activeRun.interval,
          agents: activeRun.agents,
          consensus_action: activeRun.action,
          consensus_confidence: activeRun.confidence,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate AI Market Analysis");
      }
      setAnalystResult(data);
      loadOllamaStatus();
    } catch (err) {
      setAnalystError(err instanceof Error ? err.message : "AI Market Analyst failed");
    } finally {
      setAnalyzingLLM(false);
    }
  };

  const handleRunWorkflow = async () => {
    setRunning(true);
    setError(null);
    setTradeFeedback(null);
    // Show live running progress across all 9 agents
    setAgents((prev) =>
      prev.map((a) => ({
        ...a,
        status: "RUNNING",
        current_task: `Executing simulated Python logic for ${symbol}...`,
      }))
    );

    try {
      const res = await fetch("/api/agents/workflow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, interval }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Workflow run failed");
      }

      setBackendOnline(true);
      setAgents(data.agents || []);
      setActiveRun(data);
      setHistory((prev) => [data, ...prev.slice(0, 14)]);
      await fetchDashboardData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run multi-agent workflow");
      await loadWorkflowState();
    } finally {
      setRunning(false);
    }
  };

  const handleAcceptProposal = async (proposal: SupervisorProposal, overrideSide?: "LONG" | "SHORT") => {
    if (!proposal || proposal.amount <= 0) return;
    setExecutingTrade(true);
    setTradeFeedback(null);
    try {
      const side = overrideSide ?? proposal.side;
      const result = await executeOrder({
        symbol: proposal.symbol,
        type: side,
        orderType: "MARKET",
        amount: proposal.amount,
        stopLoss: proposal.stopLoss ?? undefined,
        takeProfit: proposal.takeProfit ?? undefined,
      });

      if (result.success) {
        setTradeFeedback({
          ok: true,
          msg: `Simulated paper ${side} order executed for ${proposal.amount} ${proposal.symbol} with SL/TP attached.`,
        });
        await fetchDashboardData();
      } else {
        setTradeFeedback({
          ok: false,
          msg: result.error || "Trade rejected by Risk Management.",
        });
      }
    } catch (err) {
      setTradeFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : "Paper trade execution failed",
      });
    } finally {
      setExecutingTrade(false);
    }
  };

  const completedCount = agents.filter((a) => a.status === "COMPLETED").length;
  const progressPct = agents.length > 0 ? Math.round((completedCount / agents.length) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Controls */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold text-zinc-100 flex items-center gap-2">
              <span>🤖</span> AI Agents Operations
            </h1>
            <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700">
              Execution Mode: Simulated
            </span>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                backendOnline
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : "bg-rose-500/10 text-rose-400 border-rose-500/30"
              }`}
            >
              {backendOnline === null ? "Checking Backend..." : backendOnline ? "Backend Online" : "Backend Offline"}
            </span>
          </div>
          <p className="text-zinc-400 text-xs mt-1.5">
            Supervisor coordinates 9 deterministic Python agents: Market Data → Technical → Regime → Sentiment → Prediction → Portfolio → Risk → Execution → Supervisor
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            disabled={running}
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-blue-500"
          >
            {SYMBOLS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={interval}
            onChange={(e) => setIntervalVal(e.target.value)}
            disabled={running}
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-blue-500"
          >
            {INTERVALS.map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>

          <button
            onClick={handleRunWorkflow}
            disabled={running}
            className="px-5 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition flex items-center gap-2"
          >
            {running ? (
              <>
                <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Running 9 Agents...
              </>
            ) : (
              "Run Multi-Agent Workflow"
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-sm flex justify-between items-center gap-4">
          <span>⚠️ {error}</span>
          <button
            onClick={loadWorkflowState}
            className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs rounded border border-zinc-700"
          >
            Retry
          </button>
        </div>
      )}

      {/* Workflow Status & Progress Bar */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-2 text-sm">
          <div className="flex items-center gap-3">
            <span className="text-zinc-400 font-medium">Workflow Status:</span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                running
                  ? "bg-blue-500/10 text-blue-400 border-blue-500/30"
                  : activeRun?.workflow_status === "COMPLETED"
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : "bg-zinc-800 text-zinc-300 border-zinc-700"
              }`}
            >
              {running ? "RUNNING" : activeRun?.workflow_status || "READY"}
            </span>
          </div>
          <div className="text-xs text-zinc-400">
            Execution Progress:{" "}
            <strong className="text-zinc-100">
              {completedCount}/{agents.length || 9} agents ({running ? 50 : progressPct}%)
            </strong>
            {activeRun?.duration_ms ? ` · ${activeRun.duration_ms}ms` : ""}
          </div>
        </div>

        <div className="h-2 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
          <div
            className={`h-full transition-all duration-500 ${running ? "bg-blue-500 animate-pulse" : "bg-emerald-500"}`}
            style={{ width: `${running ? 55 : progressPct}%` }}
          />
        </div>
      </div>

      {/* Supervisor Trading Proposal */}
      {activeRun && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border-b border-zinc-800 pb-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-400">
                Supervisor Trading Proposal ({activeRun.symbol} · {activeRun.interval})
              </span>
              <h2 className="text-lg font-bold text-zinc-100 mt-0.5 flex items-center gap-3">
                <span>Consensus Action:</span>
                <span
                  className={
                    activeRun.action === "BUY"
                      ? "text-emerald-400"
                      : activeRun.action === "SELL"
                      ? "text-rose-400"
                      : "text-amber-400"
                  }
                >
                  {activeRun.action}
                </span>
                <span className="text-sm font-semibold text-zinc-400">
                  ({activeRun.confidence}% confidence)
                </span>
              </h2>
            </div>

            {activeRun.proposal && (
              <div className="flex flex-wrap gap-2">
                {activeRun.proposal.approvedByRisk && activeRun.proposal.amount > 0 && (
                  <button
                    onClick={() => handleAcceptProposal(activeRun.proposal!)}
                    disabled={executingTrade}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition"
                  >
                    {executingTrade
                      ? "Executing Paper Trade..."
                      : activeRun.proposal.action === "HOLD"
                      ? `Accept & Paper Trade (${activeRun.proposal.side} ${activeRun.proposal.symbol})`
                      : `Accept Proposal (${activeRun.proposal.side} ${activeRun.proposal.symbol})`}
                  </button>
                )}
                <button
                  onClick={() => router.push("/trading")}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium rounded-lg border border-zinc-700 transition"
                >
                  Open Paper Trading →
                </button>
              </div>
            )}
          </div>

          <p className="text-sm text-zinc-300 font-mono bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
            {activeRun.summary}
          </p>

          {tradeFeedback && (
            <div
              className={`p-3 rounded-lg text-xs font-medium border ${
                tradeFeedback.ok
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-400"
              }`}
            >
              {tradeFeedback.ok ? "✓ " : "⚠️ "}
              {tradeFeedback.msg}
            </div>
          )}

          {activeRun.proposal && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500">Proposed Size</div>
                <div className="font-bold text-zinc-100 mt-1">
                  {activeRun.proposal.amount} {activeRun.proposal.symbol.replace("USDT", "")}
                </div>
                <div className="text-zinc-500">${activeRun.proposal.notionalUsd.toLocaleString()}</div>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500">Entry Price</div>
                <div className="font-bold text-zinc-100 mt-1">
                  {formatPrice(activeRun.proposal.entryPrice)}
                </div>
                <div className="text-zinc-500">
                  {activeRun.proposal.isDemoMarketData ? "Demo Fallback" : "Live Feed"}
                </div>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500">Stop-Loss</div>
                <div className="font-bold text-rose-400 mt-1">
                  {activeRun.proposal.stopLoss ? formatPrice(activeRun.proposal.stopLoss) : "—"}
                </div>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500">Take-Profit</div>
                <div className="font-bold text-emerald-400 mt-1">
                  {activeRun.proposal.takeProfit ? formatPrice(activeRun.proposal.takeProfit) : "—"}
                </div>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500">Risk / Reward</div>
                <div className="font-bold text-blue-400 mt-1">
                  {activeRun.proposal.riskRewardRatio}:1
                </div>
                <div className="text-zinc-500">Risk {activeRun.proposal.riskPerTradePct}%</div>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500">Risk Validation</div>
                <div
                  className={`font-bold mt-1 ${
                    activeRun.proposal.approvedByRisk ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {activeRun.proposal.approvedByRisk ? "APPROVED" : "REJECTED"}
                </div>
                {activeRun.proposal.rejectionReason && (
                  <div className="text-rose-400 text-[10px] truncate" title={activeRun.proposal.rejectionReason}>
                    {activeRun.proposal.rejectionReason}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* AEGIS AI MARKET ANALYST (Ollama LLM) */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border-b border-zinc-800 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-zinc-100 tracking-wide">
                AEGIS AI MARKET ANALYST
              </h2>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/30">
                LLM-GENERATED ANALYSIS — OLLAMA QWEN 2.5 3B
              </span>
              <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700">
                ADVISORY ONLY — NOT AN EXECUTABLE TRADING SIGNAL
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400 mt-1.5">
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  ollamaStatus?.connected && ollamaStatus?.model_available
                    ? "text-emerald-400"
                    : "text-rose-400"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    ollamaStatus?.connected && ollamaStatus?.model_available
                      ? "bg-emerald-400"
                      : "bg-rose-400"
                  }`}
                />
                {ollamaStatus === null
                  ? "Checking Ollama..."
                  : ollamaStatus.connected && ollamaStatus.model_available
                  ? `Ollama Connected (${ollamaStatus.model})`
                  : ollamaStatus.connected
                  ? `Ollama Connected (Model ${ollamaStatus.model} missing)`
                  : "Ollama Disconnected"}
              </span>
              <span>·</span>
              <span>
                Selected Symbol: <strong className="text-zinc-200">{activeRun?.symbol || symbol}</strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerateAIAnalysis}
            disabled={analyzingLLM || !activeRun?.agents?.length}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:bg-zinc-800 disabled:text-zinc-500 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition flex items-center gap-2 shrink-0"
          >
            {analyzingLLM ? (
              <>
                <span className="h-3.5 w-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Generating Analysis...
              </>
            ) : (
              "Generate AI Analysis"
            )}
          </button>
        </div>

        {analystError && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-xs text-rose-400">
            ⚠️ {analystError}
          </div>
        )}

        {!analystResult && !analyzingLLM && !analystError && (
          <div className="text-xs text-zinc-400 bg-zinc-950 border border-zinc-800 rounded-lg p-4">
            {activeRun?.agents?.length
              ? `Click "Generate AI Analysis" to send the 9 deterministic agent outputs for ${activeRun.symbol} to local Ollama (${ollamaStatus?.model || "qwen2.5:3b"}) for structured LLM interpretation.`
              : "Run the 9-agent workflow first to generate inputs for the AI Market Analyst."}
          </div>
        )}

        {analystResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500">Market Direction</div>
                <div className="text-sm font-bold text-zinc-100 mt-1">
                  {analystResult.market_direction}
                </div>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500">Final Assessment (Advisory)</div>
                <div
                  className={`text-sm font-extrabold mt-1 ${
                    analystResult.final_assessment === "BUY"
                      ? "text-emerald-400"
                      : analystResult.final_assessment === "SELL"
                      ? "text-rose-400"
                      : "text-amber-400"
                  }`}
                >
                  {analystResult.final_assessment}
                </div>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500">LLM Confidence Assessment</div>
                <div className="text-sm font-bold text-blue-400 mt-1">
                  {analystResult.confidence_score}%
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
                <div className="text-zinc-400 font-semibold mb-1">Technical Interpretation</div>
                <p className="text-zinc-300 leading-relaxed">{analystResult.technical_interpretation}</p>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
                <div className="text-zinc-400 font-semibold mb-1">Sentiment Interpretation</div>
                <p className="text-zinc-300 leading-relaxed">{analystResult.sentiment_interpretation}</p>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
                <div className="text-zinc-400 font-semibold mb-1">Market Regime Interpretation</div>
                <p className="text-zinc-300 leading-relaxed">{analystResult.market_regime_interpretation}</p>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
                <div className="text-rose-400 font-semibold mb-1">Potential Risks</div>
                <p className="text-zinc-300 leading-relaxed">{analystResult.potential_risks}</p>
              </div>
            </div>

            <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5 text-xs">
              <div className="text-zinc-400 font-semibold mb-1">Detailed Reasoning</div>
              <p className="text-zinc-200 leading-relaxed">{analystResult.detailed_reasoning}</p>
            </div>
          </div>
        )}
      </div>

      {/* 9 Simulated Agents Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className="h-64 bg-zinc-900 border border-zinc-800 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {agents.map((agent, idx) => {
            const isExpanded = expandedAgent === agent.agent_id;
            const statusStyle =
              agent.status === "COMPLETED"
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                : agent.status === "RUNNING"
                ? "bg-blue-500/10 text-blue-400 border-blue-500/30"
                : agent.status === "ERROR"
                ? "bg-rose-500/10 text-rose-400 border-rose-500/30"
                : "bg-zinc-800 text-zinc-400 border-zinc-700";

            const reasoning =
              typeof agent.output?.reasoning === "string"
                ? agent.output.reasoning
                : agent.current_task;

            return (
              <div
                key={agent.agent_id}
                className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex justify-between items-start gap-3">
                    <div className="flex items-center gap-3">
                      <span className="text-2xl bg-zinc-950 p-2 rounded-lg border border-zinc-800">
                        {agent.icon}
                      </span>
                      <div>
                        <div className="text-xs text-zinc-500 font-semibold">Agent #{idx + 1}</div>
                        <h3 className="font-bold text-sm text-zinc-100">{agent.name}</h3>
                        <p className="text-[11px] text-zinc-500">{agent.role}</p>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${statusStyle}`}>
                      {agent.status}
                    </span>
                  </div>

                  <div className="mt-4 space-y-2">
                    <div className="text-xs text-zinc-400">
                      <span className="text-zinc-500 font-semibold">Task:</span> {agent.current_task}
                    </div>
                    <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-xs text-zinc-300 leading-relaxed">
                      {agent.error ? (
                        <span className="text-rose-400">Error: {agent.error}</span>
                      ) : (
                        reasoning
                      )}
                    </div>
                  </div>
                </div>

                {/* Structured Output Summary + Expandable Logs/IO */}
                <div className="space-y-3">
                  {Object.keys(agent.output || {}).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(agent.output)
                        .filter(([k, v]) => k !== "reasoning" && k !== "headlines" && k !== "checks" && k !== "proposal" && (typeof v === "string" || typeof v === "number" || typeof v === "boolean"))
                        .slice(0, 6)
                        .map(([k, v]) => (
                          <span
                            key={k}
                            className="text-[10px] px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-300 font-mono"
                          >
                            {k}: {String(v)}
                          </span>
                        ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-2 border-t border-zinc-800">
                    <span>
                      {agent.timestamp
                        ? new Date(agent.timestamp).toLocaleTimeString()
                        : "Not yet executed"}{" "}
                      {agent.duration_ms > 0 ? `· ${agent.duration_ms}ms` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedAgent(isExpanded ? null : agent.agent_id)}
                      className="text-blue-400 hover:text-blue-300 font-medium"
                    >
                      {isExpanded ? "Hide I/O & Logs" : "View I/O & Logs"}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2 text-[11px] font-mono max-h-48 overflow-y-auto">
                      <div className="text-zinc-400">
                        <strong className="text-zinc-200">Input:</strong>{" "}
                        {JSON.stringify(agent.input)}
                      </div>
                      <div className="text-zinc-400">
                        <strong className="text-zinc-200">Logs:</strong>
                        {agent.logs?.map((log, i) => (
                          <div key={i} className="text-zinc-500 mt-0.5">
                            &gt; {log}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Workflow Execution History */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex justify-between items-center">
          <h2 className="text-sm font-semibold text-zinc-100">
            Workflow Execution History ({history.length})
          </h2>
          <span className="text-xs text-zinc-500">Persisted in backend database</span>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-zinc-500 text-sm">
            No workflow runs yet. Click &quot;Run Multi-Agent Workflow&quot; above to execute all 9 simulated agents.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left min-w-[680px]">
              <thead className="bg-zinc-950 border-b border-zinc-800 text-zinc-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Symbol</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Confidence</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {history.map((run) => (
                  <tr
                    key={run.run_id}
                    onClick={() => {
                      setActiveRun(run);
                      if (run.agents?.length) setAgents(run.agents);
                    }}
                    className="hover:bg-zinc-800/30 cursor-pointer transition"
                  >
                    <td className="px-4 py-3 text-zinc-400 whitespace-nowrap">
                      {new Date(run.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-semibold text-zinc-100">
                      {run.symbol} ({run.interval})
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-bold px-2 py-0.5 rounded ${
                          run.action === "BUY"
                            ? "bg-emerald-500/10 text-emerald-400"
                            : run.action === "SELL"
                            ? "bg-rose-500/10 text-rose-400"
                            : "bg-amber-500/10 text-amber-400"
                        }`}
                      >
                        {run.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-200">{run.confidence}%</td>
                    <td className="px-4 py-3 text-emerald-400">{run.workflow_status}</td>
                    <td className="px-4 py-3 text-zinc-400 font-mono">{run.duration_ms}ms</td>
                    <td className="px-4 py-3 text-zinc-400 max-w-md truncate">{run.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
