import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { sendError, sendSuccess } from '../utils/api-response.js';

const paginationSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()
  .superRefine(({ page, limit }, context) => {
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip) || skip > 2_147_483_647) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['page'],
        message: 'Pagination offset is too large',
      });
    }
  });

const notificationParamsSchema = z
  .object({
    id: z.string().uuid(),
  })
  .strict();

function notificationScope(userId) {
  return {
    recipientId: userId,
    organization: {
      memberships: { some: { userId } },
    },
  };
}

export function createNotificationsRouter(prisma, { authenticate = requireAuth } = {}) {
  const router = Router();
  router.use(authenticate);

  router.get('/', validateRequest({ query: paginationSchema }), async (req, res, next) => {
    const { page, limit } = req.validated.query;
    const skip = (page - 1) * limit;
    const where = notificationScope(req.user.id);
    try {
      const [notifications, total] = await Promise.all([
        prisma.notification.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
        }),
        prisma.notification.count({ where }),
      ]);

      return sendSuccess(res, {
        message: 'Notifications retrieved successfully',
        data: {
          notifications,
          pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/unread-count', async (req, res, next) => {
    try {
      const count = await prisma.notification.count({
        where: { ...notificationScope(req.user.id), readAt: null },
      });
      return sendSuccess(res, {
        message: 'Unread notification count retrieved successfully',
        data: { count },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.patch(
    '/:id/read',
    validateRequest({ params: notificationParamsSchema }),
    async (req, res, next) => {
      const { id } = req.validated.params;
      const where = { id, ...notificationScope(req.user.id) };
      const readAt = new Date();
      try {
        const result = await prisma.notification.updateMany({
          where: { ...where, readAt: null },
          data: { readAt },
        });

        if (result.count > 0) {
          return sendSuccess(res, {
            message: 'Notification marked as read',
            data: { id, readAt },
          });
        }

        const existing = await prisma.notification.findFirst({
          where,
          select: { id: true, readAt: true },
        });
        if (!existing) {
          return sendError(res, {
            message: 'Notification not found',
            statusCode: 404,
            code: 'NOTIFICATION_NOT_FOUND',
          });
        }
        return sendSuccess(res, {
          message: 'Notification was already marked as read',
          data: existing,
        });
      } catch (error) {
        return next(error);
      }
    }
  );

  return router;
}
