interface AttemptBucket {
  timestamps: number[];
  lockedUntil?: number;
}

export class LoginRateLimiter {
  private readonly buckets = new Map<string, AttemptBucket>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly lockMs: number;

  constructor(maxAttempts = 5, windowMs = 10 * 60 * 1000, lockMs = 10 * 60 * 1000) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
    this.lockMs = lockMs;
  }

  check(key: string): { allowed: boolean; retryAfterSec?: number; remainingAttempts: number } {
    const now = Date.now();
    const bucket = this.buckets.get(key);
    if (!bucket) {
      return { allowed: true, remainingAttempts: this.maxAttempts };
    }

    if (bucket.lockedUntil && bucket.lockedUntil > now) {
      return {
        allowed: false,
        retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1000),
        remainingAttempts: 0,
      };
    }

    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < this.windowMs);
    if (bucket.lockedUntil && bucket.lockedUntil <= now) {
      bucket.lockedUntil = undefined;
    }

    return {
      allowed: true,
      remainingAttempts: Math.max(0, this.maxAttempts - bucket.timestamps.length),
    };
  }

  recordFailure(key: string): { locked: boolean; retryAfterSec?: number; remainingAttempts: number } {
    const now = Date.now();
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      this.buckets.set(key, bucket);
    }

    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < this.windowMs);
    bucket.timestamps.push(now);

    if (bucket.timestamps.length >= this.maxAttempts) {
      bucket.lockedUntil = now + this.lockMs;
      return {
        locked: true,
        retryAfterSec: Math.ceil(this.lockMs / 1000),
        remainingAttempts: 0,
      };
    }

    return {
      locked: false,
      remainingAttempts: this.maxAttempts - bucket.timestamps.length,
    };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}
