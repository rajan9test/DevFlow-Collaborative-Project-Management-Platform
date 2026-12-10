import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { downloadAttachment, uploadAttachment } from '../controllers/attachment.controller.js';

const router = Router();

router.use(authenticate);

router.post('/', uploadAttachment);
router.post('/organizations/:organizationId', uploadAttachment);
router.get('/organizations/:organizationId/:filename', downloadAttachment);

export default router;
