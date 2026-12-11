import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertNoHeaderInjection,
  escapeHtml,
  sanitizeEmailHeaders,
  sanitizeEmailUrl,
  sanitizePlainText,
  validateEmailAddress,
} from '../src/email/escape.js';
import { EmailTemplateError } from '../src/email/errors.js';
import {
  createTemplateRegistry,
  defaultTemplateRegistry,
} from '../src/email/templates/registry.js';
import { passwordResetTemplateV1 } from '../src/email/templates/password-reset.v1.js';

test('escapeHtml neutralizes HTML special characters and handles nullish values', () => {
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(
    escapeHtml('<script>alert("xss" & \'1\' + `2`)</script>'),
    '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39; + &#96;2&#96;)&lt;/script&gt;',
  );
});

test('sanitizePlainText normalizes CRLF and strips unsafe control characters', () => {
  assert.equal(sanitizePlainText('Hello\r\nWorld\x00\x07!'), 'Hello\nWorld!');
});

test('assertNoHeaderInjection rejects CRLF, null bytes, and empty headers', () => {
  assert.equal(assertNoHeaderInjection('  user@example.com  ', 'to'), 'user@example.com');
  assert.throws(
    () => assertNoHeaderInjection('user@example.com\r\nBcc: evil@example.com', 'to'),
    (err) => err instanceof EmailTemplateError && err.code === 'EMAIL_HEADER_INJECTION',
  );
  assert.throws(
    () => assertNoHeaderInjection('Subject\nInjected', 'subject'),
    (err) => err instanceof EmailTemplateError && err.code === 'EMAIL_HEADER_INJECTION',
  );
  assert.throws(
    () => assertNoHeaderInjection('   ', 'from'),
    (err) => err instanceof EmailTemplateError && err.code === 'EMAIL_HEADER_EMPTY',
  );
});

test('sanitizeEmailUrl allows safe http/https URLs and rejects unsafe schemes', () => {
  assert.equal(
    sanitizeEmailUrl('https://app.example.com/reset#token=abc'),
    'https://app.example.com/reset#token=abc',
  );

  for (const unsafe of [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'not-a-url',
    '',
  ]) {
    assert.throws(
      () => sanitizeEmailUrl(unsafe, { fieldName: 'resetUrl' }),
      (err) => err instanceof EmailTemplateError,
    );
  }

  assert.throws(
    () => sanitizeEmailUrl('http://localhost:5173/reset', { allowHttp: false }),
    (err) => err instanceof EmailTemplateError && err.code === 'EMAIL_URL_UNSAFE_PROTOCOL',
  );

  for (const credentialedUrl of [
    'https://user:password@example.com/reset',
    'https://user@example.com/reset',
    'http://admin:secret@localhost:5173/reset',
  ]) {
    assert.throws(
      () => sanitizeEmailUrl(credentialedUrl, { fieldName: 'resetUrl' }),
      (err) => err instanceof EmailTemplateError && err.code === 'EMAIL_URL_CREDENTIALS_NOT_ALLOWED',
    );
  }
});

test('validateEmailAddress accepts single mailboxes and rejects malformed, multiple, or injected addresses', () => {
  assert.equal(validateEmailAddress('user@example.com', 'to'), 'user@example.com');
  assert.equal(
    validateEmailAddress('  DevFlow <no-reply@devflow.test>  ', 'from'),
    'DevFlow <no-reply@devflow.test>',
  );
  assert.equal(
    validateEmailAddress('"DevFlow Support" <support@example.com>', 'from'),
    '"DevFlow Support" <support@example.com>',
  );

  for (const bad of [
    '',
    '   ',
    'not-an-email',
    'a@b.com, c@d.com',
    'a@b.com; c@d.com',
    'One <a@b.com>, Two <c@d.com>',
    'user@example.com\r\nBcc: evil@example.com',
    '<>',
    ' <user@example.com>',
  ]) {
    assert.throws(
      () => validateEmailAddress(bad, 'to'),
      (err) => err instanceof EmailTemplateError,
    );
  }
});

test('sanitizeEmailHeaders validates header names, types, and rejects CR/LF/NUL', () => {
  assert.deepEqual(
    sanitizeEmailHeaders({ 'X-Correlation-ID': 'req-123', 'X-Template': 'password-reset' }),
    { 'X-Correlation-ID': 'req-123', 'X-Template': 'password-reset' },
  );

  for (const invalidHeaders of [
    null,
    [],
    'X-Test: 1',
    { 'Invalid Name': 'value' },
    { 'X-Bad\r\nName': 'value' },
    { 'X-Bad\0Name': 'value' },
    { 'X-Valid': 'line1\r\nBcc: evil@example.com' },
    { 'X-Valid': 'line1\nline2' },
    { 'X-Valid': 'null\0byte' },
    { 'X-Valid': 123 },
    { 'X-Valid': ['a'] },
    { 'X-Valid': null },
  ]) {
    assert.throws(
      () => sanitizeEmailHeaders(invalidHeaders),
      (err) => err instanceof EmailTemplateError,
    );
  }
});

test('template registry keeps highest version as default even when v2 is registered before v1', () => {
  const registry = createTemplateRegistry([
    {
      id: 'password-reset',
      version: 'v2',
      render: ({ resetUrl }) => ({
        templateId: 'password-reset',
        version: 'v2',
        subject: 'Password reset v2',
        html: `<p>${escapeHtml(resetUrl)}</p>`,
        text: resetUrl,
      }),
    },
    passwordResetTemplateV1,
  ]);

  const latest = registry.render('password-reset', {
    resetUrl: 'https://app.example.com/reset#token=xyz',
  });
  assert.equal(latest.version, 'v2');

  const explicitV1 = registry.render(
    'password-reset',
    { resetUrl: 'https://app.example.com/reset#token=xyz' },
    { version: 'v1' },
  );
  assert.equal(explicitV1.version, 'v1');
});

test('template registry supports versioning, deterministic output, and strict variable validation', () => {
  const registry = createTemplateRegistry([passwordResetTemplateV1]);
  registry.register({
    id: 'password-reset',
    version: 'v2',
    render: ({ resetUrl }) => ({
      templateId: 'password-reset',
      version: 'v2',
      subject: 'Password reset v2',
      html: `<p>${escapeHtml(resetUrl)}</p>`,
      text: resetUrl,
    }),
  });

  const v1 = registry.render(
    'password-reset',
    { resetUrl: 'https://app.example.com/reset#token=xyz' },
    { version: 'v1' },
  );
  assert.equal(v1.version, 'v1');
  assert.equal(v1.subject, 'Reset your DevFlow password');

  const latest = registry.render('password-reset', {
    resetUrl: 'https://app.example.com/reset#token=xyz',
  });
  assert.equal(latest.version, 'v2');

  assert.throws(
    () => registry.render('missing-template', {}),
    (err) => err instanceof EmailTemplateError && err.code === 'EMAIL_TEMPLATE_NOT_FOUND',
  );
  assert.throws(
    () => registry.render('password-reset', { resetUrl: 'https://a.test' }, { version: 'v99' }),
    (err) => err instanceof EmailTemplateError && err.code === 'EMAIL_TEMPLATE_VERSION_NOT_FOUND',
  );
});

test('password-reset@v1 fails safely when required variables are missing or extra', () => {
  assert.throws(
    () => defaultTemplateRegistry.render('password-reset', {}),
    (err) =>
      err instanceof EmailTemplateError &&
      err.code === 'EMAIL_TEMPLATE_VARIABLES_INVALID' &&
      err.field === 'resetUrl',
  );

  assert.throws(
    () =>
      defaultTemplateRegistry.render('password-reset', {
        resetUrl: 'https://app.example.com/reset#token=abc',
        unexpected: true,
      }),
    (err) => err instanceof EmailTemplateError && err.code === 'EMAIL_TEMPLATE_VARIABLES_INVALID',
  );
});

test('password-reset@v1 renders deterministic HTML and text alternatives and escapes user values', () => {
  const first = defaultTemplateRegistry.render('password-reset', {
    resetUrl: 'https://app.example.com/reset#token=abc&next=home',
    expiresInMinutes: 30,
    recipientName: '<img src=x onerror=alert(1)>',
  });
  const second = defaultTemplateRegistry.render('password-reset', {
    resetUrl: 'https://app.example.com/reset#token=abc&next=home',
    expiresInMinutes: 30,
    recipientName: '<img src=x onerror=alert(1)>',
  });

  assert.deepEqual(first, second);
  assert.equal(first.templateId, 'password-reset');
  assert.equal(first.version, 'v1');
  assert.equal(first.subject, 'Reset your DevFlow password');
  assert.match(first.html, /<!DOCTYPE html>/);
  assert.match(first.html, /Hi &lt;img src=x onerror=alert\(1\)&gt;,/);
  assert.doesNotMatch(first.html, /<img src=x/);
  assert.match(
    first.html,
    /href="https:\/\/app\.example\.com\/reset#token=abc&amp;next=home"/,
  );
  assert.equal(
    first.text,
    [
      'Hi <img src=x onerror=alert(1)>,',
      '',
      'Use this link to reset your password.',
      'It expires in 30 minutes. If you did not request a reset, ignore this email.',
      '',
      'https://app.example.com/reset#token=abc&next=home',
    ].join('\n'),
  );
});
