import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { changePassword } from '../controllers/change-password.controller.js';

const router = Router();

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters')
});

router.patch(
  '/password',
  requireAuth,
  validateRequest({ body: changePasswordSchema }),
  changePassword
);

export default router;