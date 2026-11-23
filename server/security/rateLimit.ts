/** In-memory token-bucket rate limiter (single server process). */
export class RateLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>();
  constructor(private capacity: number, private refillPerSec: number, private now: () => number = Date.now) {}

  private bucket(key: string) {
    const t = this.now();
    let b = this.buckets.get(key);
    if (!b) { b = { tokens: this.capacity, at: t }; this.buckets.set(key, b); }
    b.tokens = Math.min(this.capacity, b.tokens + ((t - b.at) / 1000) * this.refillPerSec);
    b.at = t;
    if (this.buckets.size > 50_000) this.sweep();
    return b;
  }

  /** Consume one token. */
  take(key: string): { ok: boolean; retryAfterMs: number } {
    const b = this.bucket(key);
    if (b.tokens >= 1) { b.tokens -= 1; return { ok: true, retryAfterMs: 0 }; }
    return { ok: false, retryAfterMs: Math.ceil(((1 - b.tokens) / this.refillPerSec) * 1000) };
  }

  /** Check without consuming. */
  peek(key: string): { ok: boolean; retryAfterMs: number } {
    const b = this.bucket(key);
    if (b.tokens >= 1) return { ok: true, retryAfterMs: 0 };
    return { ok: false, retryAfterMs: Math.ceil(((1 - b.tokens) / this.refillPerSec) * 1000) };
  }

  reset(key: string) { this.buckets.delete(key); }

  private sweep() {
    const t = this.now();
    for (const [k, b] of this.buckets) if (t - b.at > 10 * 60_000) this.buckets.delete(k);
  }
}
