import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import 'dotenv/config';

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 8001;

// Middleware
app.use(cors());
app.use(express.json());

// Socket.io initialization
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PATCH'],
  },
});

io.on('connection', (socket) => {
  console.log(`⚡ Socket connected: ${socket.id}`);

  // Room subscriptions
  socket.on('join:clinic', (clinicId) => {
    if (clinicId) {
      socket.join(`clinic:${clinicId}`);
      console.log(`Socket ${socket.id} joined clinic room: clinic:${clinicId}`);
    }
  });

  socket.on('join:doctor', (doctorId) => {
    if (doctorId) {
      socket.join(`doctor:${doctorId}`);
      console.log(`Socket ${socket.id} joined doctor room: doctor:${doctorId}`);
    }
  });

  socket.on('join:token', (tokenId) => {
    if (tokenId) {
      socket.join(`token:${tokenId}`);
      console.log(`Socket ${socket.id} joined token room: token:${tokenId}`);
    }
  });

  socket.on('disconnect', () => {
    console.log(`⚡ Socket disconnected: ${socket.id}`);
  });
});

// Broadcast helper HTTP endpoint for Next.js backend to emit socket events
app.post('/broadcast-event', (req, res) => {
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
app.get('/', (req, res) => {
  res.json({ status: 'online', service: 'ClinicQ WebSocket Broadcast Server', port: PORT });
});

server.listen(PORT, () => {
  console.log(`🚀 ClinicQ WebSocket Server running on port ${PORT}`);
});
