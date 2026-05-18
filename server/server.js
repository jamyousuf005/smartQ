import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import connectDB from './config/mongodb.js';
import { clerkMiddleware } from '@clerk/express';
import { handleClerkWebhook } from './controllers/authcontrollers/webhookController.js';

const app = express();
const PORT = process.env.PORT || 5000;

// Connect to MongoDB
connectDB();

// Middleware
app.use(cors());

// Clerk webhook route (must be before body-parser!)
app.post(
  '/api/webhook/clerk',
  express.raw({ type: 'application/json' }),
  handleClerkWebhook
);

app.use(express.json());
app.use(clerkMiddleware());

// Basic health check
app.get('/', (req, res) => {
  res.send('API is running...');
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
