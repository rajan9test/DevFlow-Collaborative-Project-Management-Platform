import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  createPasswordResetConfirmationHandler,
  createPasswordResetRequestHandler,
} from '../src/controllers/password-reset.controller.js';
import { createPasswordResetService } from '../src/services/password-reset.service.js';
import { validateRequest } from '../src/middleware/validate-request.js';
import {
  passwordResetConfirmationSchema,
  passwordResetRequestSchema,
} from '../src/schemas/password-reset.schema.js';

const fixedNow = new Date('2026-12-10T12:00:00.000Z');
const rawToken = 'a'.repeat(43);
const tokenHash = createHash('sha256').update(rawToken).digest('hex');

function makeHarness({
  user = { id: 'user-1', email: 'person@example.com' },
  initialTokens = [],
} = {}) {
  const state = {
    tokens: [...initialTokens],
    delivered: [],
    userUpdates: [],
    logs: [],
    hashCalls: 0,
  };

  const tokenModel = {
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const record of state.tokens) {
        const matchesId =
          typeof where.id === 'string' ? record.id === where.id : true;
        const matchesUser = where.userId ? record.userId === where.userId : true;
        const matchesHash = where.tokenHash
          ? record.tokenHash === where.tokenHash
          : true;
        const matchesConsumed = Object.hasOwn(where, 'consumedAt')
          ? record.consumedAt === where.consumedAt
          : true;
        const matchesOtherId = where.id?.not
          ? record.id !== where.id.not
          : true;
        const matchesExpiration = where.expiresAt?.gt
          ? record.expiresAt > where.expiresAt.gt
          : true;

        if (
          matchesId &&
          matchesUser &&
          matchesHash &&
          matchesConsumed &&
          matchesOtherId &&
          matchesExpiration
        ) {
          Object.assign(record, data);
          count += 1;
        }
      }
      return { count };
    },
    create: async ({ data }) => {
      const record = {
        id: `token-${state.tokens.length + 1}`,
        consumedAt: null,
        ...data,
      };
      state.tokens.push(record);
      return record;
    },
    findUnique: async ({ where }) =>
      state.tokens.find((record) => record.tokenHash === where.tokenHash) || null,
    deleteMany: async ({ where }) => {
      const before = state.tokens.length;
      state.tokens = state.tokens.filter(
        (record) => record.tokenHash !== where.tokenHash,
      );
      return { count: before - state.tokens.length };
    },
  };

  const transaction = async (callback) =>
    callback({
      passwordResetToken: tokenModel,
      user: {
        update: async (args) => {
          state.userUpdates.push(args);
          return args;
        },
      },
    });

  const service = createPasswordResetService({
    userRepository: { findFirst: async () => user },
    resetTokenRepository: tokenModel,
    runTransaction: transaction,
    deliverEmail: async (message) => {
      state.delivered.push(message);
      return true;
    },
    passwordHasher: {
      hash: async (password, rounds) => {
        state.hashCalls += 1;
        return `bcrypt-${rounds}-${password}`;
      },
    },
    logger: {
      info: (message) => state.logs.push(message),
      error: (message) => state.logs.push(message),
    },
    clock: () => new Date(fixedNow),
    generateToken: () => rawToken,
  });

  return { service, state };
}

function responseRecorder() {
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
    },
  };
}

test('request stores only a token hash and delivers a 30-minute reset link', async () => {
  const { service, state } = makeHarness();

  assert.deepEqual(await service.requestPasswordReset('person@example.com'), {
    accepted: true,
  });
  assert.equal(state.tokens.length, 1);
  assert.equal(state.tokens[0].tokenHash, tokenHash);
  assert.notEqual(state.tokens[0].tokenHash, rawToken);
  assert.equal(state.tokens[0].expiresAt.toISOString(), '2026-12-10T12:30:00.000Z');
  assert.equal(state.delivered.length, 1);
  assert.equal(
    new URLSearchParams(new URL(state.delivered[0].resetUrl).hash.slice(1)).get(
      'token',
    ),
    rawToken,
  );
  assert.equal(state.logs.length, 1);
  assert.doesNotMatch(state.logs[0], /person@example\.com|a{20}/);
});

test('unknown emails receive the same accepted result without disclosure', async () => {
  const { service, state } = makeHarness({ user: null });

  assert.deepEqual(await service.requestPasswordReset('missing@example.com'), {
    accepted: true,
  });
  assert.equal(state.delivered.length, 0);
  assert.equal(state.tokens.length, 0);
  assert.equal(state.logs.length, 1);
});

test('request handler responds generically before account lookup', async () => {
  let job;
  let lookupStarted = false;
  const handler = createPasswordResetRequestHandler({
    request: async () => {
      lookupStarted = true;
    },
    schedule: (callback) => {
      job = callback;
    },
    logger: { error: () => {} },
  });
  const res = responseRecorder();

  handler({ validated: { body: { email: 'person@example.com' } } }, res);

  assert.equal(res.statusCode, 202);
  assert.deepEqual(res.body, {
    success: true,
    message:
      'If an account exists for that email, password reset instructions will be sent.',
    data: null,
  });
  assert.equal(lookupStarted, false);
  job();
  await Promise.resolve();
  assert.equal(lookupStarted, true);
});

test('confirmation returns the same response for invalid and successful tokens', async () => {
  const invalidRes = responseRecorder();
  const invalidHandler = createPasswordResetConfirmationHandler({
    confirm: async () => ({ changed: false }),
  });
  await invalidHandler(
    {
      validated: {
        body: {
          token: 'x'.repeat(43),
          newPassword: 'NewSecurePassword!42',
        },
      },
    },
    invalidRes,
    assert.fail,
  );
  assert.equal(invalidRes.statusCode, 400);
  assert.deepEqual(invalidRes.body, {
    success: false,
    message: 'Invalid or expired reset token',
  });

  const successRes = responseRecorder();
  const successHandler = createPasswordResetConfirmationHandler({
    confirm: async () => ({ changed: true }),
  });
  await successHandler(
    {
      validated: {
        body: { token: rawToken, newPassword: 'NewSecurePassword!42' },
      },
    },
    successRes,
    assert.fail,
  );
  assert.equal(successRes.statusCode, 200);
  assert.deepEqual(successRes.body, {
    success: true,
    message: 'Password reset successfully',
    data: null,
  });
});

test('a new reset request invalidates earlier outstanding tokens', async () => {
  const { service, state } = makeHarness({
    initialTokens: [
      {
        id: 'old',
        userId: 'user-1',
        tokenHash: 'old-hash',
        expiresAt: new Date('2026-12-11T00:00:00Z'),
        consumedAt: null,
      },
    ],
  });

  await service.requestPasswordReset('person@example.com');
  assert.equal(
    state.tokens.find((record) => record.id === 'old').consumedAt.toISOString(),
    fixedNow.toISOString(),
  );
});

test('valid reset changes password and consumes the token and sibling tokens', async () => {
  const { service, state } = makeHarness({
    initialTokens: [
      {
        id: 'valid',
        userId: 'user-1',
        tokenHash,
        expiresAt: new Date('2026-12-10T12:15:00Z'),
        consumedAt: null,
      },
      {
        id: 'sibling',
        userId: 'user-1',
        tokenHash: 'sibling-hash',
        expiresAt: new Date('2026-12-10T12:20:00Z'),
        consumedAt: null,
      },
    ],
  });

  assert.deepEqual(
    await service.confirmPasswordReset({
      token: rawToken,
      newPassword: 'NewSecurePassword!42',
    }),
    { changed: true },
  );
  assert.deepEqual(state.userUpdates, [
    {
      where: { id: 'user-1' },
      data: { passwordHash: 'bcrypt-12-NewSecurePassword!42' },
    },
  ]);
  assert.equal(
    state.tokens.every(
      (record) => record.consumedAt?.toISOString() === fixedNow.toISOString(),
    ),
    true,
  );
  assert.deepEqual(
    await service.confirmPasswordReset({
      token: rawToken,
      newPassword: 'NewSecurePassword!42',
    }),
    { changed: false },
  );
  assert.equal(state.userUpdates.length, 1);
});

test('expired and already-used tokens are rejected without changing passwords', async () => {
  const { service, state } = makeHarness({
    initialTokens: [
      {
        id: 'expired',
        userId: 'user-1',
        tokenHash,
        expiresAt: new Date('2026-12-10T11:59:59Z'),
        consumedAt: null,
      },
    ],
  });

  assert.deepEqual(
    await service.confirmPasswordReset({
      token: rawToken,
      newPassword: 'NewSecurePassword!42',
    }),
    { changed: false },
  );
  assert.equal(state.hashCalls, 0);
  assert.equal(state.userUpdates.length, 0);

  state.tokens[0].expiresAt = new Date('2026-12-11T00:00:00Z');
  state.tokens[0].consumedAt = fixedNow;
  assert.deepEqual(
    await service.confirmPasswordReset({
      token: rawToken,
      newPassword: 'NewSecurePassword!42',
    }),
    { changed: false },
  );
  assert.equal(state.userUpdates.length, 0);
});

test('invalid inputs are rejected by the strict request schemas', () => {
  const invalidEmail = responseRecorder();
  validateRequest({ body: passwordResetRequestSchema })(
    { body: { email: 'not-an-email', extra: true } },
    invalidEmail,
    () => assert.fail('invalid request passed'),
  );
  assert.equal(invalidEmail.statusCode, 400);

  const invalidConfirmation = responseRecorder();
  validateRequest({ body: passwordResetConfirmationSchema })(
    { body: { token: 'bad', newPassword: 'weak', other: 'ignored' } },
    invalidConfirmation,
    () => assert.fail('invalid confirmation passed'),
  );
  assert.equal(invalidConfirmation.statusCode, 400);
});

test('delivery failure removes unusable token and preserves generic service result', async () => {
  const { state } = makeHarness();
  const service = createPasswordResetService({
    userRepository: {
      findFirst: async () => ({ id: 'user-1', email: 'person@example.com' }),
    },
    resetTokenRepository: {
      updateMany: async () => ({ count: 0 }),
      create: async ({ data }) => {
        state.tokens.push({ id: 'failed-delivery', ...data });
      },
      deleteMany: async ({ where }) => {
        state.tokens = state.tokens.filter(
          ({ tokenHash: hash }) => hash !== where.tokenHash,
        );
      },
    },
    runTransaction: async (callback) =>
      callback({
        passwordResetToken: {
          updateMany: async () => ({ count: 0 }),
          create: async ({ data }) => {
            state.tokens.push({ id: 'failed-delivery', ...data });
          },
        },
      }),
    deliverEmail: async () => {
      throw new Error('sensitive mail transport detail');
    },
    logger: {
      info: (message) => state.logs.push(message),
      error: (message) => state.logs.push(message),
    },
    clock: () => new Date(fixedNow),
    generateToken: () => rawToken,
  });

  assert.deepEqual(await service.requestPasswordReset('person@example.com'), {
    accepted: true,
  });
  assert.equal(state.tokens.length, 0);
  assert.equal(state.logs.length, 1);
  assert.doesNotMatch(state.logs[0], /person@example\.com|sensitive|a{20}/);
});
