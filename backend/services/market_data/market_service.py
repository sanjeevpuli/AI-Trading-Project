from typing import Dict, List, Any
from datetime import datetime, timedelta
import math
from .binance_provider import BinanceProvider
from .cache import Cache

DEMO_BASE = {
    "BTCUSDT": (68420.5, 2.14, 28450.2),
    "ETHUSDT": (3485.2, 1.68, 194200.5),
    "SOLUSDT": (158.4, 3.45, 2150400.0),
    "BNBUSDT": (592.8, 0.92, 312500.0),
    "ADAUSDT": (0.624, -1.15, 98500000.0),
    "XRPUSDT": (0.582, -0.64, 145000000.0),
    "DOGEUSDT": (0.148, 4.12, 620000000.0),
    "AVAXUSDT": (36.75, 1.95, 1850000.0),
}


def _demo_candles(symbol: str, limit: int = 100) -> List[Dict[str, Any]]:
    base_price, _, vol = DEMO_BASE.get(symbol, (100.0, 0.5, 10000.0))
    now = datetime.utcnow()
    candles: List[Dict[str, Any]] = []
    price = base_price * 0.95
    seed = sum(ord(c) for c in symbol)
    for i in range(limit):
        t = now - timedelta(hours=limit - i)
        r = (math.sin(seed + i * 1.37) + 1) / 2
        drift = 0.0006 + math.sin(i / 6.0) * 0.007 + (r - 0.48) * 0.015
        open_p = price
        close_p = max(open_p * (1 + drift), 0.0001)
        high_p = max(open_p, close_p) * 1.005
        low_p = min(open_p, close_p) * 0.995
        candles.append({
            "open_time": int(t.timestamp() * 1000),
            "open": round(open_p, 4),
            "high": round(high_p, 4),
            "low": round(low_p, 4),
            "close": round(close_p, 4),
            "volume": round((vol / 24.0) * (0.7 + r * 0.6), 2),
            "close_time": int((t + timedelta(hours=1)).timestamp() * 1000),
        })
        price = close_p
    return candles


class MarketService:
    def __init__(self, provider=None, cache=None):
        self.provider = provider or BinanceProvider()
        self.cache = cache or Cache()
        self.supported_symbols = set(DEMO_BASE.keys())

    def _normalize_and_validate_symbol(self, symbol: str) -> str:
        normalized = symbol.strip().upper()
        if normalized not in self.supported_symbols:
            raise ValueError(f"Symbol '{symbol}' is not supported. Supported symbols: {sorted(self.supported_symbols)}")
        return normalized

    def get_ticker(self, symbol: str) -> Dict[str, Any]:
        """Get ticker data with validation, caching, and demo fallback."""
        norm_symbol = self._normalize_and_validate_symbol(symbol)
        cache_key = f"ticker:{norm_symbol}"

        cached = self.cache.get(cache_key)
        if cached is not None:
            return cached

        try:
            data = self.provider.get_ticker(norm_symbol)
            result = {
                "symbol": norm_symbol,
                "current_price": float(data.get("lastPrice", 0.0)),
                "high_24h": float(data.get("highPrice", 0.0)),
                "low_24h": float(data.get("lowPrice", 0.0)),
                "volume_24h": float(data.get("volume", 0.0)),
                "price_change_percent_24h": float(data.get("priceChangePercent", 0.0)),
                "is_demo": False,
                "source": "Binance REST (Live)",
            }
        except Exception:
            base_price, change_24h, vol = DEMO_BASE.get(norm_symbol, (100.0, 0.5, 10000.0))
            result = {
                "symbol": norm_symbol,
                "current_price": base_price,
                "high_24h": round(base_price * 1.025, 4),
                "low_24h": round(base_price * 0.975, 4),
                "volume_24h": vol,
                "price_change_percent_24h": change_24h,
                "is_demo": True,
                "source": "Demo Fallback (Live feed unavailable)",
            }

        self.cache.set(cache_key, result, ttl=5.0)
        return result

    def get_candles(self, symbol: str, interval: str = "1h", limit: int = 100) -> List[Dict[str, Any]]:
        """Get candles data with validation, caching, and demo fallback."""
        norm_symbol = self._normalize_and_validate_symbol(symbol)
        cache_key = f"candles:{norm_symbol}:{interval}:{limit}"

        cached = self.cache.get(cache_key)
        if cached is not None:
            return cached

        try:
            data = self.provider.get_candles(norm_symbol, interval, limit)
            for row in data:
                row["is_demo"] = False
        except Exception:
            data = _demo_candles(norm_symbol, limit)
            for row in data:
                row["is_demo"] = True

        self.cache.set(cache_key, data, ttl=5.0)
        return data

    def get_orderbook(self, symbol: str, limit: int = 100) -> Dict[str, Any]:
        """Get order book data with validation, normalization, and 5s caching."""
        norm_symbol = self._normalize_and_validate_symbol(symbol)
        cache_key = f"orderbook:{norm_symbol}:{limit}"

        cached = self.cache.get(cache_key)
        if cached is not None:
            return cached

        data = self.provider.get_orderbook(norm_symbol, limit)
        self.cache.set(cache_key, data, ttl=5.0)
        return data


# Global MarketService instance to share cache
market_service = MarketService()
