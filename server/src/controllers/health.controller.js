import { sendSuccess } from '../utils/api-response.js';

export function getHealth(_req, res) {
  return sendSuccess(res, {
    message: 'DevFlow API is running',
    data: {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    },
  });
}
