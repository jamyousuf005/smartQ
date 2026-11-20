import './instrument.js';
import * as Sentry from '@sentry/node';
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { randomUUID } from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Authoritatively load the single root .env.local file (located 2 levels up in clerk-nextjs)
dotenv.config({
  path: [
    path.resolve(__dirname, '../../.env.local'),
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '.env')
  ]
});

import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';


import { queueRouter } from './routes/queue.js';
import { tokensRouter } from './routes/tokens.js';
import { doctorsRouter } from './routes/doctors.js';
import { createAuthClient, createAdminClient, requireAuth, requireAdmin } from './supabase.js';

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 8001;
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// Middleware
app.use(cors({ origin: allowedOrigins.length ? allowedOrigins : false }));

// Correlate client reports with backend logs without recording request bodies or query strings.
app.use((req, res, next) => {
  const requestId = randomUUID();
  const startedAt = Date.now();
  req.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);

  res.on('finish', () => {
    if (res.statusCode < 400) return;

    const endpoint = req.route?.path
      ? `${req.baseUrl || ''}${req.route.path}`
      : 'unmatched';
    const details = {
      requestId,
      method: req.method,
      endpoint,
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
    };

    console[res.statusCode >= 500 ? 'error' : 'warn'](JSON.stringify(details));

    if (res.statusCode >= 500 && process.env.SENTRY_DSN && !req.sentryErrorCaptured) {
      Sentry.withScope((scope) => {
        scope.setLevel('error');
        scope.setTag('layer', 'express-api');
        scope.setTag('request_id', requestId);
        scope.setTag('http_method', req.method);
        scope.setTag('http_status', String(res.statusCode));
        scope.setTag('api_route', endpoint);
        scope.setContext('request', details);
        Sentry.captureMessage('Express API returned a server error');
      });
    }
  });

  next();
});
app.use(express.json());

// Socket.io initialization (forces websocket transport, disabling polling)
const io = new Server(server, {
  cors: {
    origin: allowedOrigins.length ? allowedOrigins : false,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  },
  transports: ['websocket'], // Disable polling for a pure WebSocket connection
});

if (process.env.REDIS_URL) {
  const redisOptions = {
    family: 4, // Force IPv4 to prevent Node.js DNS resolution errors
    tls: { rejectUnauthorized: false }, // Required for some Upstash instances
    connectTimeout: 10000, // 10 seconds timeout
    keepAlive: 10000,
    maxRetriesPerRequest: null,
    retryStrategy(times) {
      // Best Practice: Never return null (give up), because giving up causes ioredis 
      // to throw fatal "Connection is closed" errors on all io.emit() calls.
      // Instead, retry indefinitely but cap the delay at 5 seconds.
      const delay = Math.min(times * 1000, 5000);
      console.warn(`⚠️ Redis disconnected. Retrying in ${delay}ms... (Attempt ${times})`);
      return delay;
    },
    reconnectOnError(err) {
      const targetError = "READONLY";
      if (err.message && err.message.includes(targetError)) {
        return true;
      }
      return false; // Only reconnect for specific errors
    }
  };
  
  try {
    const pubClient = new Redis(process.env.REDIS_URL, redisOptions);
    const subClient = pubClient.duplicate();
    
    pubClient.on('error', (err) => {
      console.error('Redis Pub Client Error:', err.message || err);
      if (process.env.SENTRY_DSN) Sentry.captureException(err);
    });
    subClient.on('error', (err) => {
      console.error('Redis Sub Client Error:', err.message || err);
      if (process.env.SENTRY_DSN) Sentry.captureException(err);
    });

    io.adapter(createAdapter(pubClient, subClient));
    console.log('🔗 Redis Pub/Sub Adapter connected to Socket.io');
  } catch (err) {
    console.error('⚠️ Failed to initialize Redis Pub/Sub Adapter:', err.message);
  }
} else {
  console.log('⚠️ No REDIS_URL found. Socket.io running in isolated memory mode.');
}

// Make io accessible in routes
app.set('io', io);

// API Routes
app.use('/api/admin/queue', queueRouter);
app.use('/api/patient/queue', queueRouter);
app.use('/api/queue', queueRouter);
app.use('/api/patient/tokens', tokensRouter);
app.use('/api/admin/tokens', tokensRouter); // tokensRouter handles /walk-in
app.use('/api/admin/doctors', doctorsRouter);

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token || typeof token !== 'string') return next(new Error('Unauthorized'));
    const authClient = createAuthClient(token);
    const { data: { user }, error } = await authClient.auth.getUser(token);
    if (error || !user) return next(new Error('Unauthorized'));
    socket.data.userId = user.id;
    next();
  } catch {
    next(new Error('Unauthorized'));
  }
});

io.on('connection', (socket) => {
  console.log(`⚡ Socket connected: ${socket.id}`);

  socket.on('error', (err) => {
    console.error(`Socket error on ${socket.id}:`, err);
    if (process.env.SENTRY_DSN) Sentry.captureException(err);
  });

  const queryClient = createAdminClient();
  const joinRoom = async (type, id) => {
    if (typeof id !== 'string' || id.length > 64) return;
    try {
      if (type === 'token') {
        const { data } = await queryClient.from('tokens').select('id, patient_id, clinic_id').eq('id', id).maybeSingle();
        if (data && (data.patient_id === socket.data.userId || await isClinicAdmin(socket.data.userId, data.clinic_id))) {
          socket.join(`token:${id}`);
        }
        return;
      }
      if (type === 'doctor') {
        const { data } = await queryClient.from('doctors').select('id, clinic_id').eq('id', id).maybeSingle();
        if (data && await isClinicAdmin(socket.data.userId, data.clinic_id)) socket.join(`doctor:${id}`);
        return;
      }
      if (type === 'clinic' && await isClinicAdmin(socket.data.userId, id)) socket.join(`clinic:${id}`);
    } catch (err) {
      console.error('Socket room authorization failed:', err?.message || err);
    }
  };
  const isClinicAdmin = async (userId, clinicId) => {
    const { data } = await queryClient.from('profiles').select('clinic_id, role').eq('id', userId).maybeSingle();
    return data?.role === 'admin' && data.clinic_id === clinicId;
  };

  socket.on('join:clinic', (id) => void joinRoom('clinic', id));
  socket.on('join:doctor', (id) => void joinRoom('doctor', id));
  socket.on('join:token', (id) => void joinRoom('token', id));

  socket.on('disconnect', () => {
    console.log(`⚡ Socket disconnected: ${socket.id}`);
  });
});

// Protected broadcast endpoint for server-to-server or admin events
// Accepts either an internal server SECRET key (for Next.js server-to-server calls) or Bearer JWT auth for admins
app.post('/broadcast-event', (req, res, next) => {
  const secretKey = req.headers['x-internal-secret'] || req.headers['x-api-key'];
  const expectedSecret = process.env.INTERNAL_SERVICE_SECRET || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (secretKey && expectedSecret && secretKey === expectedSecret) {
    return next();
  }
  return requireAuth(req, res, () => requireAdmin(req, res, next));
}, (req, res) => {
  const { event, room, data } = req.body;

  if (!event || !data) {
    return res.status(400).json({ error: 'Missing event or data parameter' });
  }

  if (room) {
    io.to(room).emit(event, data);
    console.log(`📢 Emitted '${event}' to room '${room}'`);
  } else {
    io.emit(event, data);
    console.log(`📢 Broadcasted '${event}' to all clients`);
  }

  return res.json({ success: true, event, room });
});

// Basic health check
app.get('/api/express/health', (req, res) => {
  res.json({ status: 'online', service: 'ClinicQ WebSocket & Express API Server', port: PORT });
});

// Phase 4: Dev-only Sentry verification endpoint
app.get('/api/express/debug-sentry', (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).json({ error: 'Endpoint disabled in production' });
  }

  const testError = new Error('Verification: Sentry Express backend test error');
  if (process.env.SENTRY_DSN) {
    Sentry.captureException(testError, {
      tags: { layer: 'express-backend', test: 'verification' },
      extra: { timestamp: new Date().toISOString() },
    });
  }

  return res.json({
    status: 'ok',
    message: 'Express test error captured to Sentry (dev only). Check your Sentry Issues dashboard.',
    sentryConfigured: Boolean(process.env.SENTRY_DSN),
  });
});

// Sentry error handler (must be before any default custom error handlers)
if (process.env.SENTRY_DSN) {
  Sentry.setupExpressErrorHandler(app);
}

// Global safety net to prevent the entire server from crashing on unhandled Redis/Socket errors
process.on('uncaughtException', (err) => {
  console.error('🚨 [Safety Net] Caught Unhandled Exception:', err.message);
  if (process.env.SENTRY_DSN) Sentry.captureException(err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('🚨 [Safety Net] Caught Unhandled Rejection:', reason);
  if (process.env.SENTRY_DSN) {
    Sentry.captureException(reason instanceof Error ? reason : new Error(String(reason)));
  }
});

// Vercel serverless function expects the express app, standalone servers listen on server
if (!process.env.VERCEL) {
  server.listen(PORT, () => {
    console.log(`🚀 ClinicQ WebSocket & API Server running on port ${PORT}`);
  });
}

export { app, server };
export default app;
