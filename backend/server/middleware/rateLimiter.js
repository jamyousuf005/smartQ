import redisClient from '../redisClient.js';

// In-memory fallback bucket if Redis is not connected
const memoryStore = new Map();

// Periodic cleanup of expired entries in memoryStore every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of memoryStore.entries()) {
    if (record.resetTime <= now) {
      memoryStore.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

/**
 * Creates a lightweight rate limiting middleware.
 * Uses Redis if available, falls back to in-memory store.
 * 
 * @param {Object} options
 * @param {number} options.windowMs - Time window in milliseconds
 * @param {number} options.max - Maximum number of allowed hits per window
 * @param {string} options.message - Error message returned on limit breach
 * @param {string} options.errorCode - Specific error code for client
 * @param {function} [options.keyGenerator] - Custom key extraction function (defaults to IP or User ID)
 */
export function createRateLimiter({
  windowMs = 60 * 1000,
  max = 10,
  message = 'Too many requests, please try again later.',
  errorCode = 'RATE_LIMIT_EXCEEDED',
  keyGenerator
}) {
  const windowSec = Math.ceil(windowMs / 1000);

  return async function rateLimiterMiddleware(req, res, next) {
    try {
      const identifier = keyGenerator
        ? keyGenerator(req)
        : (req.user?.id || req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown');

      const rateKey = `rate_limit:${identifier}:${Math.floor(Date.now() / windowMs)}`;

      // 1. If Redis is ready and available
      if (redisClient && redisClient.status === 'ready') {
        const currentHits = await redisClient.incr(rateKey);
        if (currentHits === 1) {
          await redisClient.expire(rateKey, windowSec);
        }

        res.setHeader('X-RateLimit-Limit', max);
        res.setHeader('X-RateLimit-Remaining', Math.max(0, max - currentHits));

        if (currentHits > max) {
          return res.status(429).json({
            success: false,
            error: message,
            errorCode,
          });
        }
        return next();
      }

      // 2. In-memory fallback
      const now = Date.now();
      let record = memoryStore.get(identifier);

      if (!record || record.resetTime <= now) {
        record = {
          count: 1,
          resetTime: now + windowMs,
        };
        memoryStore.set(identifier, record);
      } else {
        record.count += 1;
      }

      res.setHeader('X-RateLimit-Limit', max);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, max - record.count));

      if (record.count > max) {
        return res.status(429).json({
          success: false,
          error: message,
          errorCode,
        });
      }

      return next();
    } catch (err) {
      console.error('Rate limiter error (failing open):', err);
      // Fail open so service is not disrupted if Redis/store has an error
      return next();
    }
  };
}

