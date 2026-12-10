import { prisma as defaultPrisma } from '../config/database.js';
import { deactivateAccount } from '../services/users.service.js';

export function createUsersController({ db = defaultPrisma } = {}) {
  return {
    /** POST /users/me/deactivate: the target is always the authenticated user. */
    async deactivateMe(req, res, next) {
      try {
        const result = await deactivateAccount(db, req.user.id);
        return res
          .status(200)
          .json({ success: true, message: 'Account deactivated', data: result });
      } catch (error) {
        return next(error);
      }
    },
  };
}

export const usersController = createUsersController();
