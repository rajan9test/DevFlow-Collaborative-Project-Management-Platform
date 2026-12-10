import { listOrganizationsForUser } from '../services/organization.service.js';
import { parsePagination } from '../utils/pagination.js';

export async function listMyOrganizations(req, res, next) {
  try {
    const pagination = parsePagination(req.query);
    const data = await listOrganizationsForUser(req.user.id, pagination);
    return res
      .status(200)
      .json({ success: true, message: 'Organizations fetched successfully', data });
  } catch (error) {
    return next(error);
  }
}
