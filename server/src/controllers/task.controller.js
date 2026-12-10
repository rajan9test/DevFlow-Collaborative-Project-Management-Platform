import { deleteTask } from '../services/task.service.js';

export function createDeleteTaskController(service = { deleteTask: (...args) => deleteTask(...args) }) {
  return async function deleteTaskHandler(req, res, next) {
    try {
      const result = await service.deleteTask({
        taskId: req.params.taskId,
        projectId: req.params.projectId,
        organizationId: req.organizationScopeId || req.validated?.query?.organizationId,
        actorId: req.user.id,
      });

      return res.status(200).json({
        success: true,
        message: 'Task deleted successfully',
        data: result,
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const deleteTaskController = createDeleteTaskController();
