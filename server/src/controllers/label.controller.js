import { labelService } from '../services/label.service.js';

export async function listLabels(req, res, next) {
  try {
    const { project, labels } = await labelService.listLabels(req.validated.query.projectId);
    res.status(200).json({ success: true, data: { project, labels } });
  } catch (err) {
    next(err);
  }
}

export async function createLabel(req, res, next) {
  try {
    const label = await labelService.createLabel(req.validated.body);
    res.status(201).json({ success: true, data: { label } });
  } catch (err) {
    next(err);
  }
}

export async function updateLabel(req, res, next) {
  try {
    const label = await labelService.updateLabel(req.validated.params.id, req.validated.body);
    res.status(200).json({ success: true, data: { label } });
  } catch (err) {
    next(err);
  }
}

export async function deleteLabel(req, res, next) {
  try {
    const result = await labelService.deleteLabel(req.validated.params.id);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
