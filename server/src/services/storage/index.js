import { LocalStorageProvider } from './local-storage.provider.js';

let provider;
export function getStorageProvider() {
  if (!provider) provider = new LocalStorageProvider();
  return provider;
}
