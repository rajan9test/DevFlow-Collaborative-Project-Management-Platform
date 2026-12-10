import { listProjectTasks } from '../services/task.service.js';

export async function getProjectTasks(req, res, next) {
  try {
    const { projectId } = req.validated.params;
    const { statuses, page, limit, sortBy, sortOrder } = req.validated.query;
    const result = await listProjectTasks({
      projectId,
      userId: req.user.userId,
      statuses,
      page,
      limit,
      sortBy,
      sortOrder
    });

    res.status(200).json({
      success: true,
      message: 'Project tasks retrieved',
      data: result.tasks,
      pagination: result.pagination
    });
  } catch (error) {
    next(error);
  }
}
