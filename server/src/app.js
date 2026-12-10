import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import healthRoutes from './routes/health.routes.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createRequestLogger } from './middleware/request-logger.js';
import { notFound } from './middleware/not-found.js';
import { createErrorHandler } from './middleware/error-handler.js';
import { logger as defaultLogger } from './utils/logger.js';

export function createApp(options = {}) {
  const activeLogger = options.logger ?? defaultLogger;
  const enableLogging = options.enableLogging ?? (Boolean(options.logger) || process.env.NODE_ENV !== 'test');

  const app = express();

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(cors({
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    exposedHeaders: ['X-Request-ID']
  }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (enableLogging) {
    app.use(createRequestLogger({ logger: activeLogger }));
  }

  app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));
  app.get('/', (_req, res) => res.json({ success: true, message: 'Welcome to DevFlow API' }));
  app.use('/api/health', healthRoutes);

  if (typeof options.configureRoutes === 'function') {
    options.configureRoutes(app);
  }

  app.use(notFound);
  app.use(createErrorHandler(activeLogger));

  return app;
}

const app = createApp();
export default app;