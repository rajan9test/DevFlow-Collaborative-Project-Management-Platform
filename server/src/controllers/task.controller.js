import { createPaginatedResult, parsePagination } from '../utils/pagination.js';
import { listProjectTasks, updateTaskStatus } from '../services/task.service.js';

export async function getProjectTasks(req, res, next) {
  try {
    const { page, limit, skip, take } = parsePagination(req.validated?.query ?? req.query, { defaultLimit: 100, maxLimit: 100 });
    const result = await listProjectTasks({ db: req.app.locals.prisma, userId: req.user.id, projectId: req.validated.params.projectId, skip, take });
    res.json({ success: true, data: createPaginatedResult(result.items, { page, limit, total: result.total }) });
  } catch (error) { next(error); }
}

export async function patchTaskStatus(req, res, next) {
  try {
    const task = await updateTaskStatus({ db: req.app.locals.prisma, userId: req.user.id, taskId: req.validated.params.taskId, status: req.validated.body.status });
    res.json({ success: true, data: task });
  } catch (error) { next(error); }
}
