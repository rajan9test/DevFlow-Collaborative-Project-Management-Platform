import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Dev-only proxy so the app can call the relative /api/v1 base URL.
  const apiProxyTarget = env.VITE_API_PROXY || 'http://localhost:5000';

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '^/api(/|$)': { target: apiProxyTarget, changeOrigin: true },
      },
    },
  };
});
