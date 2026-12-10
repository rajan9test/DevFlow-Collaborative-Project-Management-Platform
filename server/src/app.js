import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import healthRoutes from './routes/health.routes.js';
import taskRoutes, { createTaskRouter } from './routes/task.routes.js';
import { notFound } from './middleware/not-found.js';
import { errorHandler } from './middleware/error-handler.js';

/**
 * Builds the Express application. Optional service overrides enable clean
 * HTTP-level integration testing without mutating module state.
 */
export function createApp({ taskService } = {}) {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
  app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));
  app.get('/', (_req, res) => res.json({ success: true, message: 'Welcome to DevFlow API' }));
  app.use('/api/health', healthRoutes);

  const resolvedTaskRouter = taskService ? createTaskRouter(taskService) : taskRoutes;
  app.use('/api/tasks', resolvedTaskRouter);
  app.use('/api/projects/:projectId/tasks', resolvedTaskRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export default createApp();
