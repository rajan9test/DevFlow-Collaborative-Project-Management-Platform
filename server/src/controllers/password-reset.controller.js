import {
  confirmPasswordReset,
  requestPasswordReset,
} from '../services/password-reset.service.js';

export function createPasswordResetRequestHandler({
  request = requestPasswordReset,
  schedule = setImmediate,
  logger = console,
} = {}) {
  return (req, res) => {
    res.status(202).json({
      success: true,
      message:
        'If an account exists for that email, password reset instructions will be sent.',
    });

    schedule(() => {
      Promise.resolve(request(req.validated.body.email)).catch(() => {
        logger.error(
          '[password-reset] request processing failed (sensitive details omitted).',
        );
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
        return res
          .status(400)
          .json({ success: false, message: 'Invalid or expired reset token' });
      }

      return res
        .status(200)
        .json({ success: true, message: 'Password reset successfully' });
    } catch (error) {
      return next(error);
    }
  };
}

export const completePasswordReset = createPasswordResetConfirmationHandler();
