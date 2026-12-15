import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

import authRoutes from './routes/auth.routes.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createProfileRouter } from './routes/profile.routes.js';
import { createShopRouter } from './routes/shops.routes.js';
import { createReviewRouter } from './routes/reviews.routes.js';
import { createOrdersRouter } from './routes/orders.routes.js';
import { createOwnerApplicationsRouter } from './routes/owner-applications.routes.js';

import { sessionMiddleware } from './config/session.js';
import { requireAuth } from './middleware/require-auth.js';

import { checkDatabaseConnection, pool } from './db/pool.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';

const app = express();

const allowedOrigins = new Set(
  (process.env.FRONTEND_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);

app.disable('x-powered-by');

if (process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1);
}

app.use(helmet());

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('This origin is not allowed by the API CORS policy.'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '20kb' }));

// Initialize sessions before routes that require authentication.
app.use(sessionMiddleware);

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many authentication requests. Please try again later.' },
});

app.get('/api/health', async (_req, res) => {
  try {
    await checkDatabaseConnection();
    return res.json({ status: 'ok', database: 'connected' });
  } catch {
    return res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

app.use('/api', apiLimiter);

app.use('/api/auth', authLimiter, authRoutes);

app.use('/api/profile', createProfileRouter({ pool, requireAuth }));

app.use('/api/admin', createAdminRouter(pool));
app.use('/api/shops', createShopRouter(pool));
app.use('/api/shops', createReviewRouter({ pool, requireAuth }));
app.use('/api/orders', createOrdersRouter({ pool, requireAuth }));
app.use(
  '/api/owner-applications',
  createOwnerApplicationsRouter({ pool, requireAuth }),
);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;