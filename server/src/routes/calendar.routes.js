
import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { calendarQuerySchema } from '../validators/calendar.schema.js';
import { getCalendar } from '../controllers/calendar.controller.js';

export function createCalendarRouter({
  auth = requireAuth,
  handler = getCalendar,
} = {}) {
  const router = Router();

  // All calendar endpoints require authentication.
  router.use(auth);

  // Validate calendar query parameters using shared middleware.
  router.get(
    '/',
    validateRequest({ query: calendarQuerySchema }),
    handler
  );

  return router;
}

const router = createCalendarRouter();

export default router;
