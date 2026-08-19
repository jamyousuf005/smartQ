import Redis from 'ioredis';

let redis: Redis | null = null;

if (process.env.REDIS_URL) {
  const redisOptions = {
    family: 4, // Force IPv4
    tls: { rejectUnauthorized: false }, 
    connectTimeout: 15000,
    keepAlive: 10000,
    retryStrategy(times: number) {
      return Math.min(times * 100, 3000);
    },
    reconnectOnError(err: Error) {
      if (err.message.includes("READONLY")) {
        return true;
      }
      return false;
    }
  };
  
  // Use global singleton in development to prevent hot-reload connection leaks
  if (process.env.NODE_ENV === 'development') {
    const globalWithRedis = global as typeof globalThis & {
      _redisClient?: Redis;
    };
    if (!globalWithRedis._redisClient) {
      globalWithRedis._redisClient = new Redis(process.env.REDIS_URL, redisOptions);
    }
    redis = globalWithRedis._redisClient;
  } else {
    redis = new Redis(process.env.REDIS_URL, redisOptions);
  }
} else {
  console.warn('⚠️ REDIS_URL is not defined. Caching will be disabled.');
}

export default redis;
