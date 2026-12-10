import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import healthRoutes from './routes/health.routes.js';
import organizationRoutes from './routes/organization.routes.js';
import passwordResetRoutes from './routes/password-reset.routes.js';
import { notFound } from './middleware/not-found.js';
import { errorHandler } from './middleware/error-handler.js';

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));
app.get('/', (_req, res) => res.json({ success: true, message: 'Welcome to DevFlow API' }));
// Version new API routes under /api/v1 while preserving the legacy health URL.
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/organizations', organizationRoutes);
app.use('/api/v1/auth', passwordResetRoutes);
app.use('/api/auth', passwordResetRoutes);
app.use('/api/health', healthRoutes);
app.use(notFound);
app.use(errorHandler);
export default app;