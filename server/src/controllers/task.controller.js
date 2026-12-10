import { createTask, deleteTask, listProjectTasks } from '../services/task.service.js';
import { changeTaskStatus } from '../services/task-status.service.js';
import { sendSuccess } from '../utils/api-response.js';
import { createPaginatedResult, parsePagination } from '../utils/pagination.js';

export function createListProjectTasksController(
  service = { listProjectTasks: (...args) => listProjectTasks(...args) },
) {
  return async function listProjectTasksHandler(req, res, next) {
    try {
      const query = req.validated?.query ?? req.query;
      const { page, limit, skip, take } = parsePagination(query, { defaultLimit: 100, maxLimit: 100 });
      const result = await service.listProjectTasks({
        projectId: req.validated?.params?.projectId ?? req.params.projectId,
        userId: req.user.id,
        skip,
        take,
        statuses: Array.isArray(query.status) ? query.status : [],
        sortBy: query.sortBy ?? 'dueDate',
        sortOrder: query.sortOrder ?? 'asc',
      });
      return sendSuccess(res, {
        message: 'Project tasks fetched successfully',
        data: createPaginatedResult(result.items, { page, limit, total: result.total }),
      });
    } catch (error) {
      return next(error);
    }
  };
}

export function createCreateTaskController(
  service = { createTask: (...args) => createTask(...args) },
) {
  return async function createTaskHandler(req, res, next) {
    try {
      const task = await service.createTask({
        projectId: req.validated?.params?.projectId ?? req.params.projectId,
        userId: req.user.id,
        ...req.validated.body,
      });
      return sendSuccess(res, {
        statusCode: 201,
        message: 'Task created successfully',
        data: { task },
      });
    } catch (error) {
      return next(error);
    }
  };
}

export function createDeleteTaskController(service = { deleteTask: (...args) => deleteTask(...args) }) {
  return async function deleteTaskHandler(req, res, next) {
    try {
      const result = await service.deleteTask({
        taskId: req.params.taskId,
        projectId: req.params.projectId,
        organizationId: req.organizationScopeId || req.validated?.query?.organizationId,
        actorId: req.user.id,
      });
      return sendSuccess(res, { message: 'Task deleted successfully', data: result });
    } catch (error) {
      return next(error);
    }
  };
}

export const deleteTaskController = createDeleteTaskController();

export function createTaskController({ changeStatus = changeTaskStatus } = {}) {
  return {
    async updateStatus(req, res, next) {
      try {
        const task = await changeStatus({
          taskId: req.validated.params.taskId,
          projectId: req.validated.params.projectId,
          status: req.validated.body.status,
          userId: req.user.id,
        });
        return sendSuccess(res, {
          message: 'Task status updated successfully',
          data: { task },
        });
      } catch (error) {
        return next(error);
      }
    },
  };
}

export const taskController = createTaskController();
