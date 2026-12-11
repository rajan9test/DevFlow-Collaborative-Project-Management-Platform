import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMAIL_ERROR_CATEGORIES,
  EmailConfigurationError,
  EmailProviderError,
  EmailTemplateError,
  classifyProviderError,
} from '../src/email/errors.js';
import { createFakeEmailProvider } from '../src/email/providers/fake.provider.js';
import { createSmtpEmailProvider } from '../src/email/providers/smtp.provider.js';
import {
  createEmailService,
  createEmailServiceFromEnv,
} from '../src/services/email.service.js';
import { deliverPasswordResetEmail } from '../src/services/password-reset-delivery.service.js';
import { createPasswordResetService } from '../src/services/password-reset.service.js';

function createMemoryLogger() {
  const entries = [];
  return {
    entries,
    info: (message, meta) => entries.push({ level: 'info', message, meta }),
    warn: (message, meta) => entries.push({ level: 'warn', message, meta }),
    error: (message, meta) => entries.push({ level: 'error', message, meta }),
  };
}

test('fake provider records sent messages and supports simulated transient/permanent failures', async () => {
  const fakeProvider = createFakeEmailProvider({
    clock: () => new Date('2026-12-11T10:00:00.000Z'),
  });
  const logger = createMemoryLogger();
  const emailService = createEmailService({
    provider: fakeProvider,
    from: 'DevFlow <no-reply@devflow.test>',
    logger,
  });

  const result = await emailService.sendTemplate({
    to: 'alice@example.com',
    templateId: 'password-reset',
    variables: {
      resetUrl: 'https://app.devflow.test/reset#token=secret-token',
    },
  });

  assert.equal(result.provider, 'fake');
  assert.equal(result.templateId, 'password-reset');
  assert.equal(result.version, 'v1');
  assert.equal(fakeProvider.getSentMessages().length, 1);
  assert.equal(fakeProvider.getSentMessages()[0].to, 'alice@example.com');
  assert.match(fakeProvider.getSentMessages()[0].html, /Reset password/);

  fakeProvider.queueFailure({ category: 'transient', responseCode: 421 });
  await assert.rejects(
    () =>
      emailService.sendTemplate({
        to: 'alice@example.com',
        templateId: 'password-reset',
        variables: { resetUrl: 'https://app.devflow.test/reset#token=123' },
      }),
    (err) =>
      err instanceof EmailProviderError &&
      err.category === EMAIL_ERROR_CATEGORIES.TRANSIENT &&
      err.retryable === true &&
      err.responseCode === 421,
  );

  fakeProvider.queueFailure({ category: 'permanent', responseCode: 550 });
  await assert.rejects(
    () =>
      emailService.sendTemplate({
        to: 'alice@example.com',
        templateId: 'password-reset',
        variables: { resetUrl: 'https://app.devflow.test/reset#token=123' },
      }),
    (err) =>
      err instanceof EmailProviderError &&
      err.category === EMAIL_ERROR_CATEGORIES.PERMANENT &&
      err.retryable === false &&
      err.responseCode === 550,
  );

  fakeProvider.clear();
  assert.equal(fakeProvider.getSentMessages().length, 0);
});

test('missing template variables fail before provider.send is invoked', async () => {
  const fakeProvider = createFakeEmailProvider();
  const emailService = createEmailService({
    provider: fakeProvider,
    from: 'no-reply@devflow.test',
    logger: createMemoryLogger(),
  });

  await assert.rejects(
    () =>
      emailService.sendTemplate({
        to: 'alice@example.com',
        templateId: 'password-reset',
        variables: {},
      }),
    (err) => err instanceof EmailTemplateError,
  );

  assert.equal(fakeProvider.getSentMessages().length, 0);
});

test('classifyProviderError categorizes transient, permanent, and configuration errors and scrubs secrets', () => {
  const transient = classifyProviderError(
    Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }),
    { provider: 'smtp' },
  );
  assert.equal(transient.category, EMAIL_ERROR_CATEGORIES.TRANSIENT);
  assert.equal(transient.retryable, true);

  const permanent = classifyProviderError(
    Object.assign(new Error('550 5.1.1 User unknown'), { responseCode: 550 }),
    { provider: 'smtp' },
  );
  assert.equal(permanent.category, EMAIL_ERROR_CATEGORIES.PERMANENT);
  assert.equal(permanent.retryable, false);

  const authFailure = classifyProviderError(
    Object.assign(
      new Error('Invalid login password=super_secret_smtp_pass token=abc123'),
      { code: 'EAUTH', responseCode: 535 },
    ),
    { provider: 'smtp' },
  );
  assert.equal(authFailure.category, EMAIL_ERROR_CATEGORIES.CONFIGURATION);
  assert.equal(authFailure.retryable, false);
  assert.doesNotMatch(authFailure.message, /super_secret_smtp_pass|abc123/);
  assert.match(authFailure.message, /\[REDACTED\]/);
});

test('smtp provider validates configuration and redacts credentials on transport failure', async () => {
  assert.throws(
    () => createSmtpEmailProvider({}),
    (err) => err instanceof EmailConfigurationError && err.code === 'EMAIL_SMTP_HOST_MISSING',
  );
  assert.throws(
    () => createSmtpEmailProvider({ host: 'smtp.example.com', user: 'mailer' }),
    (err) => err instanceof EmailConfigurationError && err.code === 'EMAIL_SMTP_AUTH_INCOMPLETE',
  );

  const capturedTransports = [];
  const logger = createMemoryLogger();
  const provider = createSmtpEmailProvider({
    host: 'smtp.example.com',
    port: 587,
    secure: false,
    user: 'smtp-user',
    password: 'super-secret-password',
    createTransport: (options) => {
      capturedTransports.push(options);
      return {
        sendMail: async () => {
          const err = new Error('Auth failed with password=super-secret-password');
          err.code = 'EAUTH';
          err.responseCode = 535;
          throw err;
        },
      };
    },
  });

  assert.equal(capturedTransports[0].host, 'smtp.example.com');
  assert.equal(capturedTransports[0].auth.user, 'smtp-user');

  const emailService = createEmailService({
    provider,
    from: 'no-reply@devflow.test',
    logger,
  });

  await assert.rejects(
    () =>
      emailService.sendTemplate({
        to: 'alice@example.com',
        templateId: 'password-reset',
        variables: { resetUrl: 'https://app.devflow.test/reset#token=tok' },
      }),
    (err) =>
      err instanceof EmailProviderError &&
      err.category === EMAIL_ERROR_CATEGORIES.CONFIGURATION &&
      !err.message.includes('super-secret-password'),
  );

  const serializedLogs = JSON.stringify(logger.entries);
  assert.doesNotMatch(serializedLogs, /super-secret-password|alice@example\.com/);
});

test('createEmailServiceFromEnv allows unconfigured SMTP at startup and fails cleanly on send', async () => {
  const emailService = createEmailServiceFromEnv({
    rawEnv: {},
    logger: createMemoryLogger(),
  });

  await assert.rejects(
    () =>
      emailService.sendTemplate({
        to: 'alice@example.com',
        templateId: 'password-reset',
        variables: { resetUrl: 'https://app.devflow.test/reset#token=tok' },
      }),
    (err) => err instanceof EmailConfigurationError,
  );
});

test('deliverPasswordResetEmail integrates with password reset service and fake provider', async () => {
  const fakeProvider = createFakeEmailProvider();
  const emailService = createEmailService({
    provider: fakeProvider,
    from: 'no-reply@devflow.test',
    logger: createMemoryLogger(),
  });

  const tokens = [];
  const service = createPasswordResetService({
    userRepository: {
      findFirst: async () => ({ id: 'user-1', email: 'person@example.com' }),
    },
    resetTokenRepository: {
      updateMany: async () => ({ count: 0 }),
      create: async ({ data }) => {
        tokens.push(data);
        return data;
      },
      deleteMany: async ({ where }) => {
        const index = tokens.findIndex((t) => t.tokenHash === where.tokenHash);
        if (index !== -1) tokens.splice(index, 1);
      },
    },
    runTransaction: async (cb) =>
      cb({
        passwordResetToken: {
          updateMany: async () => ({ count: 0 }),
          create: async ({ data }) => {
            tokens.push(data);
            return data;
          },
        },
      }),
    deliverEmail: (payload) => deliverPasswordResetEmail(payload, { emailService }),
    logger: createMemoryLogger(),
    generateToken: () => 'raw-reset-token-1234567890123456789012345',
  });

  assert.deepEqual(await service.requestPasswordReset('person@example.com'), {
    accepted: true,
  });
  assert.equal(tokens.length, 1);
  assert.equal(fakeProvider.getSentMessages().length, 1);
  assert.match(fakeProvider.getSentMessages()[0].html, /raw-reset-token-1234567890123456789012345/);

  fakeProvider.queueFailure({ category: 'transient' });
  await service.requestPasswordReset('person@example.com');
  assert.equal(tokens.length, 1);
});

test('sendRaw, sendTemplate, and smtp provider enforce address and custom header validation', async () => {
  const fakeProvider = createFakeEmailProvider();
  const emailService = createEmailService({
    provider: fakeProvider,
    from: 'DevFlow <no-reply@devflow.test>',
    logger: createMemoryLogger(),
  });

  for (const badRecipient of [
    'not-an-email',
    'a@example.com, b@example.com',
    'a@example.com\r\nBcc: evil@example.com',
  ]) {
    await assert.rejects(
      () =>
        emailService.sendRaw({
          to: badRecipient,
          subject: 'Hello',
          text: 'Body',
        }),
      (err) => err instanceof EmailTemplateError,
    );

    await assert.rejects(
      () =>
        emailService.sendTemplate({
          to: badRecipient,
          templateId: 'password-reset',
          variables: { resetUrl: 'https://app.devflow.test/reset#token=123' },
        }),
      (err) => err instanceof EmailTemplateError,
    );
  }

  for (const badHeaders of [
    { 'X-Test': 'ok\r\nBcc: evil@example.com' },
    { 'Bad Header': 'val' },
    { 'X-Num': 42 },
  ]) {
    await assert.rejects(
      () =>
        emailService.sendRaw({
          to: 'alice@example.com',
          subject: 'Hello',
          text: 'Body',
          headers: badHeaders,
        }),
      (err) => err instanceof EmailTemplateError,
    );

    await assert.rejects(
      () =>
        emailService.sendTemplate({
          to: 'alice@example.com',
          templateId: 'password-reset',
          variables: { resetUrl: 'https://app.devflow.test/reset#token=123' },
          headers: badHeaders,
        }),
      (err) => err instanceof EmailTemplateError,
    );
  }

  assert.equal(fakeProvider.getSentMessages().length, 0);

  let sendMailCalled = false;
  let transportClosed = false;
  const smtpProvider = createSmtpEmailProvider({
    host: 'smtp.example.com',
    createTransport: () => ({
      sendMail: async () => {
        sendMailCalled = true;
        return { messageId: 'id-1' };
      },
      close: () => {
        transportClosed = true;
      },
    }),
  });

  await assert.rejects(
    () =>
      smtpProvider.send({
        to: 'a@example.com, b@example.com',
        from: 'no-reply@devflow.test',
        subject: 'Hello',
        text: 'Body',
      }),
    (err) => err instanceof EmailTemplateError,
  );
  await assert.rejects(
    () =>
      smtpProvider.send({
        to: 'alice@example.com',
        from: 'no-reply@devflow.test',
        subject: 'Hello',
        text: 'Body',
        headers: { 'X-Inject': 'a\nb' },
      }),
    (err) => err instanceof EmailTemplateError,
  );
  assert.equal(sendMailCalled, false);

  const smtpService = createEmailService({
    provider: smtpProvider,
    from: 'no-reply@devflow.test',
    logger: createMemoryLogger(),
  });
  await smtpService.close();
  assert.equal(transportClosed, true);
});

test('classified provider errors do not retain raw cause objects', () => {
  const rawError = Object.assign(new Error('auth failed password=topsecret'), {
    code: 'EAUTH',
    responseCode: 535,
    auth: { pass: 'topsecret' },
  });
  const classified = classifyProviderError(rawError, { provider: 'smtp' });
  assert.equal(classified.cause, undefined);
  assert.doesNotMatch(JSON.stringify(classified), /topsecret/);
});
