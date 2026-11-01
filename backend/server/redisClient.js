import Redis from 'ioredis';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({
  path: [
    path.resolve(__dirname, '../../.env.local'),
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '.env')
  ]
});

let redisClient = null;

if (process.env.REDIS_URL) {
  const redisOptions = {
    family: 4,
    tls: { rejectUnauthorized: false }, 
    connectTimeout: 10000,
    keepAlive: 10000,
    maxRetriesPerRequest: null,
    retryStrategy(times) {
      if (times > 5) {
        console.warn('⚠️ Express Redis Client: Reconnect limit reached (5 attempts). Stopping retries.');
        return null;
      }
      return Math.min(times * 200, 2000);
    },
  };
  
  try {
    redisClient = new Redis(process.env.REDIS_URL, redisOptions);
    
    redisClient.on('error', (err) => {
      console.error('Express Redis Client Error:', err.message || err);
    });
  } catch (err) {
    console.error('Failed to create Express Redis Client:', err.message);
    redisClient = null;
  }
}

export default redisClient;

