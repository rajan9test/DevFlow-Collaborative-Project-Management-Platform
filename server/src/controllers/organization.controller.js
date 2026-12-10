import { getOrganization, listOrganizationsForUser, updateOrganization } from '../services/organization.service.js';
import { parsePagination } from '../utils/pagination.js';
import { sendSuccess } from '../utils/api-response.js';

export function createOrganizationController(service = { getOrganization, updateOrganization }) {
  return {
    async get(req, res, next) {
      try {
        const organization = await service.getOrganization({
          organizationId: req.validated.params.organizationId,
          userId: req.user.id,
        });
        return sendSuccess(res, {
          message: 'Organization fetched successfully',
          data: { organization },
        });
      } catch (error) {
        return next(error);
      }
    },

    async update(req, res, next) {
      try {
        const organization = await service.updateOrganization({
          organizationId: req.validated.params.organizationId,
          userId: req.user.id,
          payload: req.validated.body,
        });
        return sendSuccess(res, {
          message: 'Organization updated successfully',
          data: { organization },
        });
      } catch (error) {
        return next(error);
      }
    },
  };
}

export const organizationController = createOrganizationController();

export async function listMyOrganizations(req, res, next) {
  try {
    const pagination = parsePagination(req.query);
    const data = await listOrganizationsForUser(req.user.id, pagination);
    return sendSuccess(res, {
      message: 'Organizations fetched successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}


/**
 * Remove a member from the organization in the route scope.
 * Authentication is provided by the shared requireAuth middleware.
 */
export async function removeOrganizationMemberController(req, res, next) {
  try {
    const result = await removeOrganizationMember({
      organizationId: req.validated.params.organizationId,
      targetUserId: req.validated.params.userId,
      actorUserId: req.user.id,
    });
    return sendSuccess(res, {
      message: 'Organization member removed successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
