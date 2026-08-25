import { fetchOHLCV } from "./lib/services/ai/tools/marketData";
import { get_technical_indicators, get_volume_metrics, get_price_action } from "./lib/services/ai/tools/technicalTools";
import { get_volatility_metrics } from "./lib/services/ai/tools/regimeTools";
import { fetch_sentiment_evidence } from "./lib/services/ai/tools/sentimentTools";

async function main() {
    console.log("Testing Deterministic AI Tools...");
    const ohlcv = await fetchOHLCV("BTCUSDT", "1m", 100);
    console.log("OHLCV fetched: ", ohlcv.length > 0 ? "SUCCESS" : "FAIL");
    
    const tech = get_technical_indicators(ohlcv);
    console.log("Technical indicators:", tech.price > 0 ? "SUCCESS" : "FAIL");
    console.log("EMA 20/50:", tech.ema20, tech.ema50);
    console.log("RSI:", tech.rsi);
    console.log("MACD:", tech.macd);
    console.log("ATR:", tech.atr);
    
    const vol = get_volume_metrics(ohlcv);
    console.log("Volume metrics:", vol.currentVolume > 0 || vol.trend ? "SUCCESS" : "FAIL");
    
    const pa = get_price_action(ohlcv);
    console.log("Price Action metrics:", pa.trend ? "SUCCESS" : "FAIL");
    console.log("HH/HL/LH/LL:", pa.trend);
    console.log("Support/Resistance:", pa.support, pa.resistance);
    console.log("Breakout:", pa.breakout);

    const regime = get_volatility_metrics(ohlcv);
    console.log("Volatility metrics:", regime.atrPercent !== undefined ? "SUCCESS" : "FAIL");

    const sentiment = await fetch_sentiment_evidence("BTCUSDT");
    console.log("Sentiment fetch:", sentiment);
}
main();
