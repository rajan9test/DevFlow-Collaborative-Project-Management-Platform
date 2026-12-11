import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSavedViewsApi } from './savedViewsApi.js';

afterEach(() => { vi.unstubAllGlobals(); globalThis.localStorage.clear(); });
describe('provisional saved-view adapter uses the actual shared API client', () => {
  it('uses the canonical base and stored session without a token bridge', async () => {
    globalThis.localStorage.setItem('devflow_token', 'test-token');
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data: { views: [] } }) });
    vi.stubGlobal('fetch', fetch);
    const api = createSavedViewsApi({ organizationId: 'org', scope: 'TASK' });
    expect(await api.list()).toEqual([]);
    expect(fetch).toHaveBeenCalledWith('/api/v1/organizations/org/saved-views?type=TASK', expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
    }));
  });
  it('rejects malformed success envelopes', async () => {
    const api = createSavedViewsApi({ organizationId: 'org', scope: 'TASK' }, async () => ({ success: false }));
    await expect(api.list()).rejects.toThrow('unexpected response');
  });
  it('lets the shared client clear a rejected session', async () => {
    globalThis.localStorage.setItem('devflow_token', 'test-token');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ message: 'Unauthorized' }) }));
    const api = createSavedViewsApi({ organizationId: 'org', scope: 'TASK' });
    await expect(api.list()).rejects.toMatchObject({ status: 401, sessionExpired: true });
    expect(globalThis.localStorage.getItem('devflow_token')).toBeNull();
  });
});
