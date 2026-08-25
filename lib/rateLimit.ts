export class RateLimiter {
  private cache = new Map<string, { count: number; timestamp: number }>();
  private limit: number;
  private windowMs: number;

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  public check(ip: string): boolean {
    const now = Date.now();
    const record = this.cache.get(ip);

    if (!record) {
      this.cache.set(ip, { count: 1, timestamp: now });
      return true;
    }

    if (now - record.timestamp > this.windowMs) {
      // Window expired, reset
      this.cache.set(ip, { count: 1, timestamp: now });
      return true;
    }

    if (record.count >= this.limit) {
      return false; // Rate limit exceeded
    }

    record.count++;
    this.cache.set(ip, record);
    return true;
  }
}

// Global instance: 100 requests per 60 seconds (1 minute)
export const globalRateLimiter = new RateLimiter(100, 60 * 1000);
