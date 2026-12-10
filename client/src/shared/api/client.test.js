import { describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest, extractFieldErrors } from './client.js';

describe('extractFieldErrors', () => {
  it('handles arrays of { path, message }', () => {
    expect(extractFieldErrors([{ path: ['email'], message: 'Bad email' }, { field: 'name', message: 'Too short' }])).toEqual({
      email: 'Bad email',
      name: 'Too short'
    });
  });
  it('handles Zod flatten() output', () => {
    expect(extractFieldErrors({ fieldErrors: { password: ['Too weak', 'Other'] } })).toEqual({ password: 'Too weak' });
  });
  it('handles a plain field map and empty input', () => {
    expect(extractFieldErrors({ email: 'Taken' })).toEqual({ email: 'Taken' });
    expect(extractFieldErrors(undefined)).toEqual({});
  });
});

describe('apiRequest', () => {
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  it('returns the data field of a successful response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { success: true, data: { id: 1 } }));
    await expect(apiRequest('/x')).resolves.toEqual({ id: 1 });
  });

  it('throws ApiError with status and field errors for 4xx', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(400, { success: false, message: 'Invalid', errors: [{ path: 'email', message: 'Bad' }] }));
    const error = await apiRequest('/x').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, message: 'Invalid', fieldErrors: { email: 'Bad' } });
  });

  it('hides raw server messages for 5xx', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(500, { success: false, message: 'PrismaClientKnownRequestError at db.js:42' }));
    const error = await apiRequest('/x').catch((e) => e);
    expect(error.message).toMatch(/something went wrong/i);
  });

  it('maps network failures to a friendly message', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    const error = await apiRequest('/x').catch((e) => e);
    expect(error).toMatchObject({ status: 0, message: expect.stringMatching(/could not reach the server/i) });
  });
});
