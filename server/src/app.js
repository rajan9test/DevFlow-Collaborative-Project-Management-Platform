import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import healthRoutes from './routes/health.routes.js';
import passwordResetRoutes from './routes/password-reset.routes.js';
import registrationRoutes from './routes/registration.routes.js';
import taskRoutes from './routes/task.routes.js';
import { notFound } from './middleware/not-found.js';
import { errorHandler } from './middleware/error-handler.js';

const app = express();

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const apiLimiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_MAX) || 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const error = new Error('Not allowed by CORS');
      error.statusCode = 403;
      return callback(error);
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
app.use('/api', apiLimiter);
app.get('/', (_req, res) => res.json({ success: true, message: 'Welcome to DevFlow API' }));
// Version new API routes under /api/v1 while preserving the legacy health URL.
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', passwordResetRoutes);
app.use('/api/v1/auth', registrationRoutes);
app.use('/api/v1/tasks', taskRoutes);
app.use('/api/v1/projects/:projectId/tasks', taskRoutes);
app.use('/api/auth', passwordResetRoutes);
app.use('/api/auth', registrationRoutes);
// Legacy aliases remain available while clients migrate to /api/v1.
app.use('/api/tasks', taskRoutes);
app.use('/api/projects/:projectId/tasks', taskRoutes);
app.use('/api/health', healthRoutes);
app.use(notFound);
app.use(errorHandler);
export default app;