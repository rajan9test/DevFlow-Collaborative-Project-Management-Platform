import { removeOrganizationMember } from '../services/organization.service.js';

export async function removeMember(req, res, next) {
  try {
    const { organizationId, userId } = req.params;

    const result = await removeOrganizationMember({
      organizationId,
      targetUserId: userId,
      actorUserId: req.user.id
    });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    return next(error);
  }
}