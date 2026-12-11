import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import healthRoutes from './routes/health.routes.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createRequestLogger } from './middleware/request-logger.js';
import passwordResetRoutes from './routes/password-reset.routes.js';
import registrationRoutes from './routes/registration.routes.js';
import mentionRoutes from './routes/mention.routes.js';
import organizationSettingsRoutes from './routes/organization-settings.routes.js';
import organizationRoutes from './routes/organization.routes.js';
import projectRoutes from './routes/project.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import projectReadRoutes from './routes/project-read.routes.js';
import taskRoutes from './routes/task.routes.js';
import userRoutes from './routes/users.routes.js';
import commentRoutes from './routes/comment.routes.js';
import taskImportRoutes from './routes/task-import.routes.js';
import attachmentRoutes from './routes/attachment.routes.js';
import { createNotificationsRouter } from './routes/notifications.routes.js';
import timeEntryRoutes from './routes/time-entry.routes.js';
import retentionRoutes from './routes/retention.routes.js';
import calendarRoutes from './routes/calendar.routes.js';
import onboardingRoutes from './routes/onboarding.routes.js';
import invitationRoutes from './routes/invitations.routes.js';
import projectCreateRoutes from './routes/projects.routes.js';
import authRoutes from './routes/auth.routes.js';
import passwordChangeRoutes from './routes/password-change.routes.js';
import milestoneRoutes from './routes/milestone.routes.js';
import { prisma } from './config/database.js';
import { notFound } from './middleware/not-found.js';
import { errorHandler } from './middleware/error-handler.js';
import { sendSuccess } from './utils/api-response.js';
import { apiDocumentation } from './config/api-docs.js';
import { parseClientOrigins } from './config/env.schema.js';

const app = express();
app.use(requestIdMiddleware);

const allowedOrigins = parseClientOrigins(process.env.CLIENT_URL || 'http://localhost:5173');

const apiLimiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_MAX) || 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

app.use(helmet());
if (process.env.NODE_ENV !== 'test') app.use(createRequestLogger());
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
app.use('/api', apiLimiter);
app.get('/', (_req, res) => sendSuccess(res, {
  message: 'Welcome to DevFlow API',
  data: { service: 'DevFlow API' },
}));
app.get('/api/docs', (_req, res) => sendSuccess(res, {
  message: 'API documentation loaded',
  data: apiDocumentation,
}));
// Version new API routes under /api/v1 while preserving the legacy health URL.
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/calendar', calendarRoutes);
app.use('/api/v1/onboarding', onboardingRoutes);
app.use('/api/v1/invitations', invitationRoutes);
app.use('/api/v1/auth', passwordResetRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/auth', passwordChangeRoutes);
app.use('/api/v1/organizations/:organizationId', timeEntryRoutes);
app.use('/api/v1/organizations/:organizationId/retention', retentionRoutes);
app.use('/api/v1/organizations', organizationRoutes);
app.use('/api/v1/organizations/:organizationId/projects', projectRoutes);
app.use('/api/v1/organizations/:organizationId/analytics', analyticsRoutes);
app.use('/api/v1/organizations', organizationSettingsRoutes);
app.use('/api/v1/organizations', mentionRoutes);
app.use('/api/v1/projects', projectCreateRoutes);
app.use('/api/v1/projects', projectReadRoutes);
app.use('/api/v1/projects/:projectId/milestones', milestoneRoutes);
app.use('/api/v1/tasks', taskRoutes);
app.use('/api/v1/projects/:projectId/tasks', taskRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1', commentRoutes);
app.use('/api/v1', taskImportRoutes);
app.use('/api/v1', attachmentRoutes);
app.use('/api/v1/notifications', createNotificationsRouter(prisma));
app.use('/api/auth', passwordResetRoutes);
app.use('/api/auth', registrationRoutes);
app.use('/api/organizations', organizationSettingsRoutes);
app.use('/api/organizations', organizationRoutes);
app.use('/api/organizations', mentionRoutes);
app.use('/api/projects', projectReadRoutes);
app.use('/api/projects/:projectId/milestones', milestoneRoutes);
// Legacy aliases remain available while clients migrate to /api/v1.
app.use('/api/tasks', taskRoutes);
app.use('/api/projects/:projectId/tasks', taskRoutes);
app.use('/api/users', userRoutes);
app.use('/api', commentRoutes);
app.use('/api', taskImportRoutes);
app.use('/api', attachmentRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/notifications', createNotificationsRouter(prisma));
app.use(notFound);
app.use(errorHandler);
export default app;