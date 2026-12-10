import jwt from 'jsonwebtoken';

const unauthorized = (res) => res.status(401).json({
  success: false,
  message: 'Authentication required'
});

export function requireAuth(req, res, next) {
  const authorization = req.get('authorization');
  const match = typeof authorization === 'string'
    ? authorization.match(/^Bearer\s+([^\s]+)$/i)
    : null;

  if (!match) return unauthorized(res);
  if (!process.env.JWT_SECRET) return next(new Error('JWT_SECRET is not configured'));

  jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ['HS256'] }, (error, payload) => {
    if (error || !payload || typeof payload === 'string' || typeof payload.sub !== 'string' || !payload.sub) {
      return unauthorized(res);
    }

    req.user = { id: payload.sub };
    return next();
  });
}
