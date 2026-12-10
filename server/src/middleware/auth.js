// server/src/middleware/auth.js
import { prisma } from '../config/database.js';

export async function authMiddleware(req, res, next) {
  const userId = req.headers['x-user-id'];

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Missing X-User-Id header',
    });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User not found',
      });
    }

    const membership = await prisma.membership.findFirst({
      where: { userId: user.id },
      select: { organizationId: true, role: true },
    });

    req.user = { id: user.id, name: user.name, email: user.email };
    req.organizationId = membership?.organizationId || null;
    req.userRole = membership?.role || null;

    next();
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Authentication error',
    });
  }
}