
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';

import { createCalendarRouter } from '../src/routes/calendar.routes.js';
import { createRequireAuth } from '../src/middleware/require-auth.js';
import { errorHandler } from '../src/middleware/error-handler.js';

const secret = 'calendar-http-test-secret-with-32-characters';

function createTestApp({ events = [], pagination = {} } = {}) {
  const user = {
    id: 'user-1',
    name: 'Test User',
    email: 'test@example.test',
    isActive: true,
  };

  const db = {
    user: {
      findUnique: async ({ where }) =>
        where.id === user.id ? user : null,
    },
  };

  const token = jwt.sign(
    {},
    secret,
    {
      algorithm: 'HS256',
      subject: user.id,
      expiresIn: '5m',
    }
  );

  const app = express();

  const auth = createRequireAuth({
    db,
    getSecret: () => secret,
  });

  const handler = async (req, res, next) => {
    try {
      res.status(200).json({
        success: true,
        message: 'Calendar events retrieved successfully',
        data: events,
        pagination: {
          page: req.validated.query.page,
          limit: req.validated.query.limit,
          total: events.length,
          totalPages: events.length ? 1 : 0,
          hasNextPage: false,
          hasPrevPage: false,
          ...pagination,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  app.use('/api/v1/calendar', createCalendarRouter({ auth, handler }));
  app.use(errorHandler);

  return { app, token };
}

async function withServer(app, callback) {
  const server = app.listen(0);

  try {
    const { port } = server.address();
    await callback(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

describe('calendar HTTP routes', () => {
  it('rejects requests without authentication', async () => {
    const { app } = createTestApp();

    await withServer(app, async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/v1/calendar?from=2026-01-01&to=2026-01-10&timezone=UTC`
      );

      const body = await response.json();

      assert.equal(response.status, 401);
      assert.equal(body.success, false);
      assert.equal(body.code, 'UNAUTHENTICATED');
    });
  });

  it('rejects invalid calendar query parameters', async () => {
    const { app, token } = createTestApp();

    await withServer(app, async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/v1/calendar?from=2026-02-30&to=2026-03-01&timezone=UTC`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const body = await response.json();

      assert.equal(response.status, 400);
      assert.equal(body.success, false);
      assert.equal(body.message, 'Validation failed');
      assert.ok(body.errors.length > 0);
    });
  });

  it('returns calendar events and pagination for a valid request', async () => {
    const events = [
      {
        id: 'TASK_DUE_DATE:task-1',
        type: 'TASK_DUE_DATE',
        resourceId: 'task-1',
        title: 'Build login page',
        date: '2026-01-05T10:00:00.000Z',
      },
    ];

    const { app, token } = createTestApp({ events });

    await withServer(app, async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/v1/calendar?from=2026-01-01&to=2026-01-10&timezone=UTC`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data.length, 1);
      assert.equal(body.data[0].resourceId, 'task-1');
      assert.equal(body.pagination.page, 1);
      assert.equal(body.pagination.limit, 20);
    });
  });

  it('rejects an invalid timezone', async () => {
    const { app, token } = createTestApp();

    await withServer(app, async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/api/v1/calendar?from=2026-01-01&to=2026-01-10&timezone=Invalid/Zone`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      assert.equal(response.status, 400);
    });
  });
});
