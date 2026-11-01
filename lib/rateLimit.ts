// Lightweight in-memory rate limiter for Next.js Route Handlers
interface RateRecord {
  count: number;
  resetTime: number;
}

const memoryRateLimit = new Map<string, RateRecord>();

// Cleanup stale keys every 5 minutes
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of memoryRateLimit.entries()) {
      if (record.resetTime <= now) {
        memoryRateLimit.delete(key);
      }
    }
  }, 5 * 60 * 1000).unref?.();
}

/**
 * Check if a request exceeds rate limits.
 * @returns { allowed: boolean, remaining: number, limit: number }
 */
export function checkRateLimit(
  identifier: string,
  limit: number = 30,
  windowMs: number = 60 * 1000
): { allowed: boolean; remaining: number; limit: number } {
  const now = Date.now();
  let record = memoryRateLimit.get(identifier);

  if (!record || record.resetTime <= now) {
    record = {
      count: 1,
      resetTime: now + windowMs,
    };
    memoryRateLimit.set(identifier, record);
    return { allowed: true, remaining: limit - 1, limit };
  }

  record.count += 1;
  const remaining = Math.max(0, limit - record.count);
  return {
    allowed: record.count <= limit,
    remaining,
    limit,
  };
}

