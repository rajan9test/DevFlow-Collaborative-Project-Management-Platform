import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  completePasswordReset,
  createPasswordResetRequest,
} from '../controllers/password-reset.controller.js';
import { validateRequest } from '../middleware/validate-request.js';
import {
  passwordResetConfirmationSchema,
  passwordResetRequestSchema,
} from '../schemas/password-reset.schema.js';

const router = Router();

const resetRequestLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many password reset requests. Try again later.',
  },
});

const resetConfirmationLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many reset attempts. Try again later.',
  },
});

router.post(
  '/password-reset-requests',
  resetRequestLimit,
  validateRequest({ body: passwordResetRequestSchema }),
  createPasswordResetRequest,
);

router.post(
  '/password-resets/confirm',
  resetConfirmationLimit,
  validateRequest({ body: passwordResetConfirmationSchema }),
  completePasswordReset,
);

export default router;
