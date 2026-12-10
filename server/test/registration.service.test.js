import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { createRegistrationService } from '../src/services/registration.service.js';
import { registerSchema } from '../src/schemas/registration.schema.js';

const validInput = {
  name: 'Example User',
  email: 'example@example.com',
  password: 'StrongPassword123!',
};

test('registration normalizes identity and returns only public user fields', async () => {
  let createArgs;
  const userRepository = {
    async create(args) {
      createArgs = args;
      return {
        id: 'user-1',
        name: args.data.name,
        email: args.data.email,
        createdAt: new Date('2026-12-10T00:00:00.000Z'),
        updatedAt: new Date('2026-12-10T00:00:00.000Z'),
      };
    },
  };
  const service = createRegistrationService({ userRepository });

  const parsed = registerSchema.parse({
    ...validInput,
    name: '  Example User  ',
    email: '  EXAMPLE@EXAMPLE.COM ',
  });
  const user = await service.registerUser(parsed);

  assert.equal(createArgs.data.name, 'Example User');
  assert.equal(createArgs.data.email, 'example@example.com');
  assert.equal(typeof createArgs.data.passwordHash, 'string');
  assert.notEqual(createArgs.data.passwordHash, validInput.password);
  assert.equal(await bcrypt.compare(validInput.password, createArgs.data.passwordHash), true);
  assert.deepEqual(createArgs.select, {
    id: true,
    name: true,
    email: true,
    createdAt: true,
    updatedAt: true,
  });
  assert.equal('passwordHash' in user, false);
});

test('duplicate email unique-constraint race becomes HTTP 409', async () => {
  const userRepository = {
    async create() {
      const error = new Error('Unique constraint failed');
      error.code = 'P2002';
      throw error;
    },
  };
  const service = createRegistrationService({ userRepository });

  await assert.rejects(
    () => service.registerUser(validInput),
    (error) => error.statusCode === 409 && error.code === 'EMAIL_ALREADY_REGISTERED',
  );
});

test('does not trim or silently mutate passwords', async () => {
  let storedPasswordHash;
  const userRepository = {
    async create({ data }) {
      storedPasswordHash = data.passwordHash;
      return { id: 'user-2', name: data.name, email: data.email };
    },
  };
  const service = createRegistrationService({ userRepository });
  const password = ' StrongPassword123! ';
  await service.registerUser({ ...validInput, password });

  assert.equal(await bcrypt.compare(password, storedPasswordHash), true);
});

test('registration schema rejects weak passwords and oversized UTF-8 passwords', () => {
  assert.equal(registerSchema.safeParse({ ...validInput, password: 'short' }).success, false);
  assert.equal(
    registerSchema.safeParse({ ...validInput, password: 'Aa1!😀'.repeat(13) }).success,
    false,
  );
});

test('registration schema rejects unknown fields', () => {
  assert.equal(registerSchema.safeParse({ ...validInput, isAdmin: true }).success, false);
});
