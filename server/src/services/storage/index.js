import { env } from '../../config/env.js';
import { LocalStorageProvider } from './local-storage.provider.js';

let cachedProvider = null;

/**
 * Returns the configured storage provider instance.
 * Additional providers (e.g., S3, GCS) can be registered here without changing business logic.
 */
export function getStorageProvider() {
  if (cachedProvider) return cachedProvider;

  switch (env.storageProvider) {
    case 'local':
      cachedProvider = new LocalStorageProvider(env.localStorageDir);
      return cachedProvider;
    default:
      throw new Error(`Unsupported storage provider: ${env.storageProvider}`);
  }
}
