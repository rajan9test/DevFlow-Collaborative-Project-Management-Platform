import { prisma } from '../config/database.js';
import { changeMemberRole } from '../services/membership.service.js';
import { sendSuccess } from '../utils/api-response.js';

export function createUpdateMemberRole({ db = prisma } = {}) {
  return async function updateMemberRole(req, res, next) {
    try {
      const { organizationId, memberId } = req.validated.params;
      const { role } = req.validated.body;
      const membership = await changeMemberRole({
        prisma: db,
        actorId: req.user.id,
        organizationId,
        memberId,
        role,
      });

      return sendSuccess(res, {
        message: 'Organization member role updated',
        data: { membership },
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const updateMemberRole = createUpdateMemberRole();
