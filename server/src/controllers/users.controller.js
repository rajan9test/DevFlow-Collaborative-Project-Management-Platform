import { getCurrentUserProfile } from '../services/user-profile.service.js';

export function getCurrentUser(req, res) {
  res.set('Cache-Control', 'no-store');
  return res.status(200).json({
    success: true,
    message: 'Current user profile retrieved',
    data: getCurrentUserProfile(req.user)
  });
}
