import { Router } from 'express';
import {
  addTaskLabels,
  createTask,
  deleteTask,
  getTask,
  listTasks,
  removeTaskLabel,
  setTaskLabels,
  updateTask
} from '../controllers/task.controller.js';
import { validate } from '../middleware/validate.js';
import {
  addTaskLabelsSchema,
  createTaskSchema,
  listTasksSchema,
  removeTaskLabelParamSchema,
  setTaskLabelsSchema,
  taskIdParamSchema,
  updateTaskSchema
} from '../validators/task.validator.js';

const router = Router();

router.get('/', validate(listTasksSchema), listTasks);
router.post('/', validate(createTaskSchema), createTask);
router.get('/:id', validate(taskIdParamSchema), getTask);
router.patch('/:id', validate(updateTaskSchema), updateTask);
router.delete('/:id', validate(taskIdParamSchema), deleteTask);

router.put('/:id/labels', validate(setTaskLabelsSchema), setTaskLabels);
router.post('/:id/labels', validate(addTaskLabelsSchema), addTaskLabels);
router.delete('/:id/labels/:labelId', validate(removeTaskLabelParamSchema), removeTaskLabel);

export default router;
