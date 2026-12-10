import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createUserRouter } from '../../src/routes/users.routes.js';
import { requestIdMiddleware } from '../../src/middleware/request-id.js';
import { notFound } from '../../src/middleware/not-found.js';
import { errorHandler } from '../../src/middleware/error-handler.js';

export const DEACTIVATE_PATH = '/api/v1/users/me/deactivate';

/**
 * The user routes on top of the app's real request-id middleware, body parser,
 * not-found and shared error handler, backed by the given database client (in-memory fake or real Prisma).
 */
export function buildTestApp(db) {
  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/v1/users', createUserRouter({ db }));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

/** Starts the Express app on a random free port. */
export async function startServer(app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return {
    baseUrl,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

/** Signs a token the same way the login endpoint is expected to (sub = user id). */
export function signToken(userId, options = {}) {
  return jwt.sign({}, process.env.JWT_SECRET, {
    subject: userId,
    algorithm: 'HS256',
    expiresIn: '1h',
    ...options,
  });
}

/** POST /api/v1/users/me/deactivate helper. `body` may be an object or a raw string. */
export async function postDeactivate(
  baseUrl,
  { token, body, headers = {}, path = DEACTIVATE_PATH } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body ?? {}),
  });
  return { status: res.status, body: await res.json() };
}
