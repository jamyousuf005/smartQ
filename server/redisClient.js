import Redis from 'ioredis';
import 'dotenv/config';

let redisClient = null;

if (process.env.REDIS_URL) {
  const redisOptions = {
    family: 4,
    tls: { rejectUnauthorized: false }, 
    connectTimeout: 15000,
    keepAlive: 10000,
  };
  
  redisClient = new Redis(process.env.REDIS_URL, redisOptions);
  
  redisClient.on('error', (err) => {
    console.error('Express Redis Client Error:', err);
  });
}

export default redisClient;
