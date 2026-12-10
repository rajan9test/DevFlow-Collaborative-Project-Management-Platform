import { Router } from 'express';
import { createPasswordController } from '../controllers/password.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validatePasswordChange } from '../validators/password-change.schema.js';

export function createPasswordRouter({ authenticate = requireAuth, passwordService } = {}) {
  const router = Router();
  router.patch(
    '/me/password',
    authenticate,
    validatePasswordChange,
    createPasswordController(passwordService)
  );
  return router;
}

export default createPasswordRouter();
