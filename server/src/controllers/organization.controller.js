import { getOrganization, updateOrganization } from '../services/organization.service.js';

export function createOrganizationController(service = { getOrganization, updateOrganization }) {
  return {
    async get(req, res, next) {
      try {
        const organization = await service.getOrganization({
          organizationId: req.validated.params.organizationId,
          userId: req.user.id,
        });
        return res.status(200).json({
          success: true,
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
        return res.status(200).json({
          success: true,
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
