import bcrypt from 'bcryptjs';

export function createChangePasswordController({
  db: injectedDb,
  passwordHasher = bcrypt
} = {}) {
  return async function changePassword(req, res, next) {
    try {
      const { currentPassword, newPassword } = req.validated.body;
      const db = injectedDb || (await import('../config/database.js')).prisma;

      const user = await db.user.findUnique({
        where: { id: req.user.id },
        select: { passwordHash: true }
      });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found'
        });
      }

      const currentMatches = await passwordHasher.compare(
        currentPassword,
        user.passwordHash
      );

      if (!currentMatches) {
        return res.status(400).json({
          success: false,
          message: 'Current password is incorrect'
        });
      }

      const sameAsCurrent = await passwordHasher.compare(
        newPassword,
        user.passwordHash
      );

      if (sameAsCurrent) {
        return res.status(400).json({
          success: false,
          message: 'New password must differ from the current password'
        });
      }

      const passwordHash = await passwordHasher.hash(newPassword, 12);

      await db.user.update({
        where: { id: req.user.id },
        data: { passwordHash }
      });

      return res.status(200).json({
        success: true,
        message: 'Password changed successfully'
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const changePassword = createChangePasswordController();
