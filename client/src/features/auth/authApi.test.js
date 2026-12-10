import { describe, expect, it, vi } from 'vitest';
import { INVALID_RESPONSE, MISSING_TOKEN, extractFieldErrors, login, register } from './authApi.js';
import { TEST_PASSWORD } from '../../test/credentials.js';

function respond(status, body) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  );
}

const credentials = { email: ' Jane@Example.com ', password: TEST_PASSWORD };

describe('extractFieldErrors', () => {
  it('strips the request-part prefix added by validateRequest', () => {
    expect(extractFieldErrors([
      { field: 'body.email', message: 'Invalid email', code: 'invalid_string' },
      { field: 'body.email', message: 'second message is ignored' },
      { field: 'name', message: 'Too short' }
    ])).toEqual({ email: 'Invalid email', name: 'Too short' });
  });
  it('ignores anything that is not an error list', () => {
    expect(extractFieldErrors(undefined)).toEqual({});
    expect(extractFieldErrors({ email: 'x' })).toEqual({});
  });
});

describe('login', () => {
  it('posts normalised credentials to /api/v1/auth/login without a stored token', async () => {
    window.localStorage.setItem('devflow_token', 'old-token');
    const spy = respond(200, { success: true, data: { accessToken: 't', user: { id: 'u1' } } });

    await expect(login(credentials)).resolves.toEqual({ accessToken: 't', user: { id: 'u1' } });

    const [url, init] = spy.mock.calls[0];
    expect(url).toBe('/api/v1/auth/login');
    expect(JSON.parse(init.body)).toEqual({ email: 'jane@example.com', password: TEST_PASSWORD });
    expect(init.headers).not.toHaveProperty('Authorization');
  });

  it('does not allow request options to override the public endpoint token policy', async () => {
    const spy = respond(200, { success: true, data: { accessToken: 't', user: { id: 'u1' } } });

    await login(credentials, { token: 'must-not-be-sent' });

    expect(spy.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
  });

  it.each([
    ['missing', { user: { id: 'u1' } }],
    ['empty', { accessToken: '' }],
    ['whitespace', { accessToken: '  ' }],
    ['not a string', { accessToken: 42 }],
    ['under the old `token` name', { token: 't' }],
    ['no data', null]
  ])('rejects a success response whose access token is %s', async (_label, data) => {
    respond(200, { success: true, data });
    await expect(login(credentials)).rejects.toMatchObject({ code: MISSING_TOKEN });
  });

  it('rejects a 2xx response that is not the shared envelope', async () => {
    respond(200, { accessToken: 't' });
    await expect(login(credentials)).rejects.toMatchObject({ code: INVALID_RESPONSE, message: expect.stringMatching(/unexpected response/i) });
  });

  it('maps validation errors onto fields', async () => {
    respond(400, { success: false, message: 'Validation failed', errors: [{ field: 'body.email', message: 'Invalid email', code: 'invalid_string' }] });
    await expect(login(credentials)).rejects.toMatchObject({ status: 400, fieldErrors: { email: 'Invalid email' } });
  });

  it('hides raw server messages for 5xx', async () => {
    respond(500, { success: false, message: 'PrismaClientInitializationError: secret details' });
    const error = await login(credentials).catch((e) => e);
    expect(error.message).toMatch(/something went wrong/i);
    expect(error.message).not.toMatch(/prisma/i);
  });

  it('keeps the backend message for 429 and falls back when there is none', async () => {
    respond(429, { success: false, message: 'Too many login attempts. Try again in 15 minutes.' });
    await expect(login(credentials)).rejects.toMatchObject({ message: 'Too many login attempts. Try again in 15 minutes.' });
    vi.restoreAllMocks();
    respond(429, undefined);
    await expect(login(credentials)).rejects.toMatchObject({ message: expect.stringMatching(/too many attempts/i) });
  });

  it('reports network failures', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(login(credentials)).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/unable to reach the server/i) });
  });

  it('lets aborts through untouched', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('Aborted', 'AbortError'));
    await expect(login(credentials)).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('register', () => {
  it('posts only the fields the strict server schema allows and returns the new session', async () => {
    const spy = respond(201, { success: true, data: { accessToken: 't', user: { id: 'u1', name: 'Jane' } } });
    await expect(register({ name: ' Jane ', email: 'JANE@example.com', password: TEST_PASSWORD, confirmPassword: 'x' }))
      .resolves.toEqual({ accessToken: 't', user: { id: 'u1', name: 'Jane' } });
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe('/api/v1/auth/register');
    expect(JSON.parse(init.body)).toEqual({ name: 'Jane', email: 'jane@example.com', password: TEST_PASSWORD });
  });

  it('returns an empty access token instead of failing when the account was created without a session', async () => {
    respond(201, { success: true, data: { user: { id: 'u1' } } });
    await expect(register({ name: 'Jane', email: 'jane@example.com', password: TEST_PASSWORD })).resolves.toEqual({ accessToken: '', user: { id: 'u1' } });
  });
});
