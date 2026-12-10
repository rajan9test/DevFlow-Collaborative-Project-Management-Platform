import { getProjectActivities } from '../services/activity.service.js';

export async function getActivities(req, res, next) {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    if (!Number.isInteger(page) || !Number.isInteger(limit) || page < 1 || limit < 1 || limit > 100) {
      return res.status(400).json({
        success: false,
        message: 'Page must be a positive integer and limit must be between 1 and 100',
      });
    }

    const data = await getProjectActivities({
      projectId: req.params.projectId,
      userId: req.user.id,
      page,
      limit,
    });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}
