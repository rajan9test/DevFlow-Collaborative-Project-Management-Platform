import { deleteTask } from '../services/task.service.js';

/**
 * Factory creating the DELETE task controller with an injectable service/db for testing.
 */
export function createDeleteTaskController(service = { deleteTask }) {
  return async function handleDeleteTask(req, res, next) {
    try {
      const result = await service.deleteTask({
        taskId: req.params.taskId,
        projectId: req.params.projectId,
        organizationId: req.headers['x-organization-id'] || req.query.organizationId,
        actorId: req.user.id
      });

      return res.status(200).json({
        success: true,
        message: 'Task deleted successfully',
        data: result
      });
    } catch (err) {
      return next(err);
    }
  };
}

export const deleteTaskController = createDeleteTaskController();
