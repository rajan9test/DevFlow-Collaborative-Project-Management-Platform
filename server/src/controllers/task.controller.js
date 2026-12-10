import { taskService } from '../services/task.service.js';

export async function listTasks(req, res, next) {
  try {
    const { project, items, total, page, limit } = await taskService.listTasks(req.validated.query);
    res.status(200).json({
      success: true,
      data: {
        project,
        tasks: items,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit))
        }
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function getTask(req, res, next) {
  try {
    const task = await taskService.getTaskById(req.validated.params.id);
    res.status(200).json({ success: true, data: { task } });
  } catch (err) {
    next(err);
  }
}

export async function createTask(req, res, next) {
  try {
    const task = await taskService.createTask(req.validated.body);
    res.status(201).json({ success: true, data: { task } });
  } catch (err) {
    next(err);
  }
}

export async function updateTask(req, res, next) {
  try {
    const task = await taskService.updateTask(req.validated.params.id, req.validated.body);
    res.status(200).json({ success: true, data: { task } });
  } catch (err) {
    next(err);
  }
}

export async function setTaskLabels(req, res, next) {
  try {
    const task = await taskService.setTaskLabels(
      req.validated.params.id,
      req.validated.body.labelIds
    );
    res.status(200).json({ success: true, data: { task } });
  } catch (err) {
    next(err);
  }
}

export async function addTaskLabels(req, res, next) {
  try {
    const { labelId, labelIds } = req.validated.body;
    const ids = labelIds || (labelId ? [labelId] : []);
    const task = await taskService.addTaskLabels(req.validated.params.id, ids);
    res.status(200).json({ success: true, data: { task } });
  } catch (err) {
    next(err);
  }
}

export async function removeTaskLabel(req, res, next) {
  try {
    const task = await taskService.removeTaskLabel(
      req.validated.params.id,
      req.validated.params.labelId
    );
    res.status(200).json({ success: true, data: { task } });
  } catch (err) {
    next(err);
  }
}

export async function deleteTask(req, res, next) {
  try {
    const result = await taskService.deleteTask(req.validated.params.id);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
