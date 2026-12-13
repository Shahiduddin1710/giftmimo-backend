import express from 'express';
import compression from 'compression';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './modules/auth/auth.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import familyRoutes from './modules/family/family.routes.js';
import occasionsRoutes from './modules/occasions/occasions.routes.js';
import sendersRoutes from './modules/senders/senders.routes.js';
import giftsRoutes from './modules/gifts/gifts.routes.js';
import moneyRoutes from './modules/money/money.routes.js';

import contactRoutes from './modules/contact/contact.routes.js';
import deletionRequestRoutes from './modules/contact/deletionRequest.routes.js';

const app = express();

app.set('trust proxy', 1);

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow native mobile clients (no Origin header) and configured origins
      if (!origin || env.corsOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    optionsSuccessStatus: 204,
  })
);
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

if (!env.isTest) {
  app.use(
    morgan(env.isProduction ? 'combined' : 'dev', {
      skip: (req) => req.path === '/health' || req.path === '/api/v1/health',
    })
  );
}

app.get('/', (_req, res) => {
  res.status(200).json({
    success: true,
    name: 'GiftMimo API',
    version: 'v1',
    status: 'running',
    message: 'Welcome to the GiftMimo backend API.',
  });
});

// Root health endpoint for Render health monitoring without DB polling
app.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'giftmimo-api',
  });
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please slow down.',
    },
  },
});

app.use('/api/v1', apiLimiter);

// Health endpoint intentionally avoids querying Neon DB so compute can scale to zero
app.get('/api/v1/health', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      service: 'giftmimo-api',
      environment: env.NODE_ENV,
      integrations: {
        googleAuthConfigured: env.isGoogleAuthConfigured,
        emailConfigured: env.isEmailConfigured,
      },
    },
  });
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', usersRoutes);
app.use('/api/v1/family-profiles', familyRoutes);
app.use('/api/v1/occasions', occasionsRoutes);
app.use('/api/v1/senders', sendersRoutes);
app.use('/api/v1/gifts', giftsRoutes);
app.use('/api/v1/money', moneyRoutes);

app.use('/api/contact', contactRoutes);
app.use('/api/account-deletion-request', deletionRequestRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
