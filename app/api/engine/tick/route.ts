import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { updateAuthoritativePrice, getAuthoritativePrices } from "@/lib/services/marketDataCache";
import { evaluatePendingOrders } from "@/lib/services/tradingEngine";
import { placeOrder, closePosition } from "@/lib/services/backendTradingEngine";
import { checkMarginLiquidation } from "@/lib/services/riskManager";
import { coordinateAgentConsensus } from "@/lib/services/agentCoordinator";
import { calculatePortfolioStats } from "@/lib/services/portfolioService";
import { fetchOHLCV } from "@/lib/services/ai/tools/marketData";
import { get_technical_indicators, get_volume_metrics, get_price_action } from "@/lib/services/ai/tools/technicalTools";
import { get_volatility_metrics } from "@/lib/services/ai/tools/regimeTools";
import { fetch_sentiment_evidence } from "@/lib/services/ai/tools/sentimentTools";
import { get_portfolio_metrics } from "@/lib/services/ai/tools/riskTools";
import { runTradingGraph } from "@/lib/services/ai/graph/orchestrator";
import { calculateExecutableQuantity } from "@/lib/services/riskManager";

export async function POST(request: NextRequest) {
  const user = getSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { symbol, price, isKlineClosed, historyPrices } = body;

    if (!symbol || price === undefined) {
      return NextResponse.json({ error: "Missing symbol or price" }, { status: 400 });
    }

    // 1. Update our backend cache with validation
    updateAuthoritativePrice(symbol, price);

    // Get current portfolio and active positions
    const portfolio = await prisma.portfolio.findUnique({ where: { userId: user.id } });
    if (!portfolio) {
      return NextResponse.json({ ok: true, msg: "No portfolio found" });
    }

    const positions = await prisma.position.findMany({ where: { userId: user.id } });
    const pendingOrders = await prisma.order.findMany({ 
      where: { userId: user.id, status: "PENDING" } 
    });

    // 2. Evaluate Auto Limits (Stop Loss / Take Profit)
    // We execute these sequentially to avoid transaction conflicts
    const positionsToClose: { id: string, trigger: "STOP_LOSS" | "TAKE_PROFIT" | "LIQUIDATION" }[] = [];
    
    let currentBalance = portfolio.cash;
    let evaluatedPositions = positions.map(pos => {
      // Map Prisma Position to our internal type
      const mappedPos = {
        ...pos,
        type: pos.type as "LONG" | "SHORT"
      };

      if (pos.symbol === symbol) {
        let trigger: "STOP_LOSS" | "TAKE_PROFIT" | null = null;
        if (pos.type === "LONG") {
          if (pos.stopLoss && price <= pos.stopLoss) trigger = "STOP_LOSS";
          if (pos.takeProfit && price >= pos.takeProfit) trigger = "TAKE_PROFIT";
        } else {
          if (pos.stopLoss && price >= pos.stopLoss) trigger = "STOP_LOSS";
          if (pos.takeProfit && price <= pos.takeProfit) trigger = "TAKE_PROFIT";
        }

        if (trigger) {
          positionsToClose.push({ id: pos.id, trigger });
          return null; // Will be removed
        }
      }
      return mappedPos;
    }).filter(Boolean) as any[];

    // 3. Margin Liquidation Check
    // Get all prices for active positions to check margin
    const symbolsToCheck = Array.from(new Set(evaluatedPositions.map(p => p.symbol)));
    const authoritativePrices = await getAuthoritativePrices(symbolsToCheck);
    
    // Update current prices for margin check
    evaluatedPositions = evaluatedPositions.map(pos => ({
      ...pos,
      currentPrice: authoritativePrices[pos.symbol] || pos.currentPrice,
    }));

    const liquidationCheck = checkMarginLiquidation(currentBalance, evaluatedPositions);
    if (liquidationCheck.liquidateAll) {
      evaluatedPositions.forEach(pos => {
        positionsToClose.push({ id: pos.id, trigger: "LIQUIDATION" });
      });
      evaluatedPositions = [];
      console.warn(`[Engine] User ${user.id} LIQUIDATION: ${liquidationCheck.message}`);
    }

    // Process all closings
    for (const action of positionsToClose) {
      try {
        await closePosition(user.id, action.id, price, action.trigger);
      } catch (err) {
        console.error(`[Engine] Failed to close position ${action.id}:`, err);
      }
    }

    // 4. Evaluate Pending Limit Orders
    // We pass our backend's authoritative prices here
    const pricesForOrders: Record<string, number> = { ...authoritativePrices, [symbol]: price };
    
    // Map Prisma orders to internal type 
    const mappedOrders = pendingOrders.map(o => ({
      ...o,
      type: o.type as "LONG" | "SHORT",
      orderType: o.orderType as "MARKET" | "LIMIT",
      status: o.status as "PENDING" | "FILLED" | "CANCELED",
      stopLoss: o.stopLoss ?? undefined,
      takeProfit: o.takeProfit ?? undefined,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString()
    }));

    const triggeredOrders = evaluatePendingOrders(mappedOrders, pricesForOrders);
    for (const order of triggeredOrders) {
      try {
        // Cancel the pending order first
        await prisma.order.delete({ where: { id: order.id } });
        // Execute market order at the trigger price
        await placeOrder(user.id, {
          symbol: order.symbol,
          type: order.type,
          orderType: "MARKET",
          amount: order.amount,
          price: pricesForOrders[order.symbol],
          stopLoss: order.stopLoss ?? undefined,
          takeProfit: order.takeProfit ?? undefined,
        });
      } catch (err) {
        console.error(`[Engine] Failed to execute pending order ${order.id}:`, err);
      }
    }

    // 5. AI Agent Consensus (only on Kline Close; uses deterministic consensus unless ENABLE_OLLAMA_GRAPH=true)
    let aiTriggered = false;
    if (isKlineClosed && historyPrices && historyPrices.length > 0 && process.env.ENABLE_OLLAMA_GRAPH === "true") {
      // Need history to calculate stats
      const history = await prisma.trade.findMany({ where: { userId: user.id } });
      const metricsHistory = await prisma.portfolioMetrics.findMany({ 
        where: { userId: user.id },
        orderBy: { timestamp: "asc" },
        take: 100
      });

      // Recalculate stats using latest evaluatedPositions and cash
      const freshPortfolio = await prisma.portfolio.findUnique({ where: { userId: user.id } });
      const freshPositions = await prisma.position.findMany({ where: { userId: user.id } });
      
      const mappedFreshPositions = freshPositions.map(pos => ({
        ...pos,
        type: pos.type as "LONG" | "SHORT",
        stopLoss: pos.stopLoss ?? undefined,
        takeProfit: pos.takeProfit ?? undefined,
        timestamp: pos.timestamp.toISOString()
      }));

      const mappedHistory = history.map(t => ({
        ...t,
        type: t.type as "LONG" | "SHORT",
        exitReason: t.exitReason as "MANUAL" | "STOP_LOSS" | "TAKE_PROFIT" | "LIQUIDATION",
        entryTime: t.entryTime.toISOString(),
        exitTime: t.exitTime.toISOString()
      }));

      const mappedMetrics = metricsHistory.map(m => ({
        ...m,
        timestamp: m.timestamp.toISOString()
      }));

      const stats = calculatePortfolioStats(
        freshPortfolio?.cash || 100000, 
        mappedFreshPositions, 
        mappedHistory,
        mappedMetrics
      );
      
      // AI INFRASTRUCTURE (WORKFLOW 4B)
      // 1. Deterministic Data Collection
      const ohlcv = await fetchOHLCV(symbol, "1m", 100);
      const technicalIndicators = get_technical_indicators(ohlcv);
      const volumeMetrics = get_volume_metrics(ohlcv);
      const priceActionMetrics = get_price_action(ohlcv);
      const volatilityMetrics = get_volatility_metrics(ohlcv);
      const sentimentEvidence = await fetch_sentiment_evidence(symbol);
      const aiPortfolioState = get_portfolio_metrics(stats);

      const initialState = {
        symbol,
        timeframe: "1m",
        marketData: { price, volume: volumeMetrics.currentVolume, timestamp: Date.now() },
        technicalIndicators,
        volumeMetrics,
        priceActionMetrics,
        volatilityMetrics,
        portfolioState: aiPortfolioState,
        sentimentEvidence,
      };

      // 2. Execute LangGraph Agents
      const finalState = await runTradingGraph(initialState, `tick_${symbol}_${Date.now()}`);
      
      // 3. Process Coordinator Decision
      const decision = finalState.coordinatorDecision;

      // Persist the AI signals for the frontend dashboard
      if (decision) {
        // Save Coordinator
        await prisma.agentSignal.create({
          data: {
            agentId: "supervisor-agent",
            symbol,
            type: decision.action,
            confidence: decision.confidence,
            reason: decision.thesis,
            riskScore: decision.action === "HOLD" ? 0 : 50,
          }
        });

        // Save Technical Agent
        if (finalState.technicalAnalysis) {
          await prisma.agentSignal.create({
            data: {
              agentId: "technical-analysis",
              symbol,
              type: finalState.technicalAnalysis.bias,
              confidence: finalState.technicalAnalysis.confidence,
              reason: finalState.technicalAnalysis.reasoning,
              riskScore: 50,
            }
          });
        }

        // Save Sentiment Agent
        if (finalState.sentimentAnalysis) {
          await prisma.agentSignal.create({
            data: {
              agentId: "sentiment-analysis",
              symbol,
              type: finalState.sentimentAnalysis.bias,
              confidence: finalState.sentimentAnalysis.confidence,
              reason: finalState.sentimentAnalysis.reasoning,
              riskScore: 50,
            }
          });
        }

        // Save Market Regime Agent (Mapped to Market Analysis for UI compatibility)
        if (finalState.regimeAnalysis) {
          await prisma.agentSignal.create({
            data: {
              agentId: "market-regime",
              symbol,
              type: "HOLD", // Regime doesn't have a buy/sell bias directly
              confidence: finalState.regimeAnalysis.volatility_score,
              reason: `Regime: ${finalState.regimeAnalysis.regime} - ${finalState.regimeAnalysis.reasoning}`,
              riskScore: finalState.regimeAnalysis.volatility_score,
            }
          });
        }

        // Save Risk Agent
        if (finalState.aiRiskAnalysis) {
          await prisma.agentSignal.create({
            data: {
              agentId: "risk-management",
              symbol,
              type: finalState.aiRiskAnalysis.veto ? "SELL" : "HOLD",
              confidence: 100,
              reason: finalState.aiRiskAnalysis.qualitative_risk,
              riskScore: 100 - finalState.aiRiskAnalysis.recommended_size_pct,
            }
          });
        }

      // 4. Evaluate Final Executable Quantity against Deterministic Risk Engine
        if (decision.action === "BUY" || decision.action === "SELL") {
          const { quantity, error } = calculateExecutableQuantity(
            symbol,
            decision.action,
            price,
            freshPortfolio?.cash || 100000,
            mappedFreshPositions,
            decision.recommendedRiskPct
          );

          if (quantity > 0 && !error) {
            console.log(`[AI Trade Proposed] ${decision.action} ${quantity} ${symbol}. Risk validated.`);
            
            const userSettings = await prisma.userSettings.findUnique({ where: { userId: user.id } });
            const isAutomated = userSettings?.tradingPreferences === "automated";

            if (isAutomated) {
              await placeOrder(user.id, {
                symbol,
                type: decision.action === "BUY" ? "LONG" : "SHORT",
                orderType: "MARKET",
                amount: quantity,
                price: price
              });
              console.log(`[AI Trade Executed] Automated order placed successfully for user ${user.id}.`);
            } else {
              console.log(`[AI Trade Skipped] User trading preference is set to manual.`);
            }
          } else {
            console.warn(`[AI Trade Rejected by Risk Engine] ${error}`);
          }
        }
      }

      aiTriggered = true;
    }

    return NextResponse.json({ ok: true, limitsChecked: true, aiTriggered });
  } catch (error: any) {
    console.error("POST /api/engine/tick error:", error);
    return NextResponse.json({ ok: false, error: String(error.message || error) }, { status: 500 });
  }
}
