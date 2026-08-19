import redis from './redis';

export async function setCache(key: string, data: any, ttlSeconds: number = 300) {
  if (!redis) return;
  try {
    await redis.set(key, typeof data === 'string' ? data : JSON.stringify(data), 'EX', ttlSeconds);
  } catch (err) {
    console.error('Redis cache write error:', err);
  }
}
