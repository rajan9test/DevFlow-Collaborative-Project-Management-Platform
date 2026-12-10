import { describe, expect, it } from 'vitest';
import { API_PROXY_CONTEXT } from './lib/api-proxy.js';

describe('Vite API proxy', () => {
  it('proxies API paths without intercepting the /api-docs SPA route', () => {
    const matcher = new RegExp(API_PROXY_CONTEXT);
    expect(matcher.test('/api')).toBe(true);
    expect(matcher.test('/api/health')).toBe(true);
    expect(matcher.test('/api/v1/projects')).toBe(true);
    expect(matcher.test('/api-docs')).toBe(false);
  });
});
