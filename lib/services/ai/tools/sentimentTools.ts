export interface NewsArticle {
  title: string;
  source: string;
  publishedAt: string;
}

/**
 * Fetches recent crypto news. In a production environment, this would hit CryptoPanic or NewsAPI.
 * Since we don't have an API key injected, it tries a public unauthenticated endpoint or RSS proxy if available,
 * otherwise it returns 'UNKNOWN' to prevent the LLM from fabricating sentiment.
 */
export async function fetch_sentiment_evidence(symbol: string): Promise<string[] | "UNKNOWN"> {
  try {
    // We will attempt to fetch from a public free crypto news proxy or API.
    // E.g., CryptoCompare public news API
    const baseUrl = process.env.TEST_MOCK_NEWS_URL || "https://min-api.cryptocompare.com";
    const url = `${baseUrl}/data/v2/news/?lang=EN`;
    const response = await fetch(url, { cache: 'no-store' });
    
    if (!response.ok) {
      return "UNKNOWN";
    }

    const data = await response.json();
    if (!data.Data || !Array.isArray(data.Data)) {
      return "UNKNOWN";
    }

    // Filter news loosely related to the symbol if possible (e.g., BTCUSDT -> BTC)
    const baseAsset = symbol.replace("USDT", "").toLowerCase();
    
    const relevantNews = data.Data.filter((article: any) => {
      const text = (article.title + " " + article.categories + " " + article.body).toLowerCase();
      return text.includes(baseAsset) || text.includes("crypto") || text.includes("market");
    });

    // Normalize and deduplicate
    const titles = new Set<string>();
    const evidence: string[] = [];

    // Take top 5 most recent
    const recent = relevantNews.slice(0, 5);
    
    for (const article of recent) {
      if (!titles.has(article.title)) {
        titles.add(article.title);
        const dateStr = new Date(article.published_on * 1000).toISOString();
        evidence.push(`[${dateStr}] ${article.source_info?.name || 'News'}: ${article.title}`);
      }
    }

    if (evidence.length === 0) {
      return "UNKNOWN";
    }

    return evidence;
  } catch (error) {
    console.warn("Failed to fetch sentiment evidence:", error);
    return "UNKNOWN";
  }
}
