import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createChangePasswordController } from './change-password.controller.js';

function makeResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

function makeRequest() {
  return {
    user: { id: 'user-1' },
    validated: {
      body: {
        currentPassword: 'old-password',
        newPassword: 'new-password-123'
      }
    }
  };
}

describe('change password controller', () => {
  it('changes the password successfully', async () => {
    const updates = [];
    const db = {
      user: {
        findUnique: async () => ({ passwordHash: 'old-hash' }),
        update: async (query) => updates.push(query)
      }
    };
    const passwordHasher = {
      compare: async (plain, hash) => plain === 'old-password' && hash === 'old-hash',
      hash: async (plain, rounds) => `${plain}-hashed-${rounds}`
    };
    const handler = createChangePasswordController({ db, passwordHasher });
    const res = makeResponse();

    await handler(makeRequest(), res, (error) => { throw error; });

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, {
      success: true,
      message: 'Password changed successfully'
    });
    assert.equal(updates.length, 1);
    assert.equal(updates[0].where.id, 'user-1');
    assert.equal(updates[0].data.passwordHash, 'new-password-123-hashed-12');
  });

  it('rejects an incorrect current password without updating it', async () => {
    let updateCalled = false;
    const db = {
      user: {
        findUnique: async () => ({ passwordHash: 'old-hash' }),
        update: async () => { updateCalled = true; }
      }
    };
    const passwordHasher = {
      compare: async () => false,
      hash: async () => 'unused'
    };
    const handler = createChangePasswordController({ db, passwordHasher });
    const res = makeResponse();

    await handler(makeRequest(), res, (error) => { throw error; });

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /current password is incorrect/i);
    assert.equal(updateCalled, false);
  });

  it('rejects reusing the current password', async () => {
    const db = {
      user: {
        findUnique: async () => ({ passwordHash: 'old-hash' }),
        update: async () => assert.fail('Should not update a reused password')
      }
    };
    const passwordHasher = {
      compare: async () => true,
      hash: async () => assert.fail('Should not hash a reused password')
    };
    const handler = createChangePasswordController({ db, passwordHasher });
    const req = makeRequest();
    req.validated.body.newPassword = 'old-password';
    const res = makeResponse();

    await handler(req, res, (error) => { throw error; });

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /must differ/i);
  });

  it('passes unexpected database errors to Express error handling', async () => {
    const db = {
      user: {
        findUnique: async () => { throw new Error('database unavailable'); }
      }
    };
    const handler = createChangePasswordController({ db });
    const res = makeResponse();
    let forwardedError;

    await handler(makeRequest(), res, (error) => { forwardedError = error; });

    assert.match(forwardedError.message, /database unavailable/);
  });
});
