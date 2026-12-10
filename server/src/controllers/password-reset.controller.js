import {
  confirmPasswordReset,
  requestPasswordReset,
} from '../services/password-reset.service.js';
import { sendError, sendSuccess } from '../utils/api-response.js';

export function createPasswordResetRequestHandler({
  request = requestPasswordReset,
  schedule = setImmediate,
  logger = console,
} = {}) {
  return (req, res) => {
    sendSuccess(res, {
      statusCode: 202,
      message: 'If an account exists for that email, password reset instructions will be sent.',
      data: null,
    });

    schedule(() => {
      Promise.resolve(request(req.validated.body.email)).catch(() => {
        logger.error('[password-reset] request processing failed (sensitive details omitted).');
      });
    });
  };
}

export const createPasswordResetRequest = createPasswordResetRequestHandler();

export function createPasswordResetConfirmationHandler({
  confirm = confirmPasswordReset,
} = {}) {
  return async (req, res, next) => {
    try {
      const result = await confirm(req.validated.body);
      if (!result.changed) {
        return sendError(res, {
          statusCode: 400,
          message: 'Invalid or expired reset token',
        });
      }

      return sendSuccess(res, {
        message: 'Password reset successfully',
        data: null,
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const completePasswordReset = createPasswordResetConfirmationHandler();
