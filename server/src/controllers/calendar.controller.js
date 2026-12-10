
import { getCalendarEvents } from '../services/calendar.service.js';

export function createGetCalendar({ service = getCalendarEvents } = {}) {
  return async function getCalendar(req, res, next) {
    try {
      const result = await service({
        userId: req.user.id,
        query: req.validated.query,
      });

      return res.status(200).json({
        success: true,
        message: 'Calendar events retrieved successfully',
        data: result.events,
        pagination: result.pagination,
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const getCalendar = createGetCalendar();
