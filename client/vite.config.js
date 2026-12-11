import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { API_PROXY_CONTEXT } from './src/lib/api-proxy.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Dev-only proxy so the app can call the relative /api/v1 base URL.
  const apiProxyTarget = env.VITE_API_PROXY || 'http://localhost:5000';

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        [API_PROXY_CONTEXT]: { target: apiProxyTarget, changeOrigin: true },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.js',
    },
  };
});
