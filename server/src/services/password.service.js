import bcrypt from 'bcryptjs';
import { prisma } from '../config/database.js';
import { ApiError } from '../errors/api-error.js';

export function createPasswordService({
  database = prisma,
  comparePassword = bcrypt.compare,
  hashPassword = bcrypt.hash,
  saltRounds = 12
} = {}) {
  return async function changePassword({ userId, currentPassword, newPassword }) {
    const user = await database.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true }
    });

    if (!user) throw new ApiError(401, 'Authentication required');

    const currentPasswordMatches = await comparePassword(currentPassword, user.passwordHash);
    if (!currentPasswordMatches) throw new ApiError(400, 'Current password is incorrect');

    const newPasswordWasUsed = await comparePassword(newPassword, user.passwordHash);
    if (newPasswordWasUsed) throw new ApiError(400, 'New password must be different from the current password');

    const passwordHash = await hashPassword(newPassword, saltRounds);
    const update = await database.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash },
      data: { passwordHash }
    });

    if (update.count !== 1) {
      throw new ApiError(409, 'Password changed before this request completed; please try again');
    }

    return { passwordChanged: true };
  };
}

export const changePassword = createPasswordService();
