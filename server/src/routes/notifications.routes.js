import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
}).strict();

const notificationIdSchema = z.string().uuid();

function notificationScope(userId) {
  return {
    recipientId: userId,
    organization: {
      memberships: { some: { userId } }
    }
  };
}

function invalidInput(res) {
  return res.status(400).json({ success: false, message: 'Invalid request input' });
}

export function createNotificationsRouter(prisma, { authenticate = requireAuth } = {}) {
  const router = Router();
  router.use(authenticate);

  router.get('/', async (req, res, next) => {
    const parsed = paginationSchema.safeParse(req.query);
    if (!parsed.success) return invalidInput(res);

    const { page, limit } = parsed.data;
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip) || skip > 2_147_483_647) return invalidInput(res);
    const where = notificationScope(req.user.id);
    try {
      const [notifications, total] = await Promise.all([
        prisma.notification.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: limit
        }),
        prisma.notification.count({ where })
      ]);

      return res.json({
        success: true,
        data: {
          notifications,
          pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        }
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/unread-count', async (req, res, next) => {
    try {
      const count = await prisma.notification.count({
        where: { ...notificationScope(req.user.id), readAt: null }
      });
      return res.json({ success: true, data: { count } });
    } catch (error) {
      return next(error);
    }
  });

  router.patch('/:id/read', async (req, res, next) => {
    if (!notificationIdSchema.safeParse(req.params.id).success) return invalidInput(res);

    const where = { id: req.params.id, ...notificationScope(req.user.id) };
    const readAt = new Date();
    try {
      const result = await prisma.notification.updateMany({
        where: { ...where, readAt: null },
        data: { readAt }
      });

      if (result.count > 0) {
        return res.json({ success: true, data: { id: req.params.id, readAt } });
      }

      const existing = await prisma.notification.findFirst({
        where,
        select: { id: true, readAt: true }
      });
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Notification not found' });
      }
      return res.json({ success: true, data: existing });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
