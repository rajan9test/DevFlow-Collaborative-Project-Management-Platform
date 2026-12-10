import { describe, expect, it } from 'vitest';
import viteConfig from '../vite.config.js';

describe('Vite API proxy', () => {
  it('proxies API paths without intercepting the /api-docs SPA route', () => {
    const config = typeof viteConfig === 'function'
      ? viteConfig({ mode: 'test', command: 'serve' })
      : viteConfig;
    const proxyContext = '^/api(/|$)';
    const proxy = config.server?.proxy?.[proxyContext];

    expect(proxy).toBeDefined();
    expect(proxy.changeOrigin).toBe(true);

    const matcher = new RegExp(proxyContext);
    expect(matcher.test('/api')).toBe(true);
    expect(matcher.test('/api/health')).toBe(true);
    expect(matcher.test('/api/v1/projects')).toBe(true);
    expect(matcher.test('/api-docs')).toBe(false);
  });
});
