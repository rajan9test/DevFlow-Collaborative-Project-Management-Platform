import { Router } from 'express';
import {
  createLabel,
  deleteLabel,
  listLabels,
  updateLabel
} from '../controllers/label.controller.js';
import { validate } from '../middleware/validate.js';
import {
  createLabelSchema,
  labelIdParamSchema,
  listLabelsSchema,
  updateLabelSchema
} from '../validators/label.validator.js';

const router = Router();

router.get('/', validate(listLabelsSchema), listLabels);
router.post('/', validate(createLabelSchema), createLabel);
router.patch('/:id', validate(updateLabelSchema), updateLabel);
router.delete('/:id', validate(labelIdParamSchema), deleteLabel);

export default router;
