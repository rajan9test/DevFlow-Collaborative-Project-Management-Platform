import { changePassword } from '../services/password.service.js';

export function createPasswordController(passwordService = changePassword) {
  return async function updatePassword(req, res, next) {
    try {
      const data = await passwordService({
        userId: req.user.id,
        currentPassword: req.body.currentPassword,
        newPassword: req.body.newPassword
      });

      return res.status(200).json({
        success: true,
        message: 'Password changed successfully',
        data
      });
    } catch (error) {
      return next(error);
    }
  };
}
