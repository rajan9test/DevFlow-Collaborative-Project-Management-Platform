import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from './app-error.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_UPLOAD_DIR = path.resolve(__dirname, '../../uploads');

/**
 * Returns the configured upload root directory as an absolute path.
 */
export function getUploadDir(overrideDir) {
  const rawDir = overrideDir || process.env.UPLOAD_DIR || DEFAULT_UPLOAD_DIR;
  return path.resolve(rawDir);
}

/**
 * Resolves a stored relative attachment key inside uploadRoot and rejects
 * any path traversal, absolute path, null-byte, or root-escape attempts.
 */
export function resolveSafeUploadPath(uploadRoot, storageKey) {
  if (typeof storageKey !== 'string' || !storageKey.trim()) {
    throw new AppError(400, 'Invalid attachment storage reference');
  }

  if (storageKey.includes('\0') || path.isAbsolute(storageKey) || /^[a-zA-Z]:/.test(storageKey)) {
    throw new AppError(403, 'Access to requested file path is forbidden');
  }

  const baseDir = path.resolve(uploadRoot);
  const resolvedPath = path.resolve(baseDir, storageKey);
  const relative = path.relative(baseDir, resolvedPath);

  if (
    !relative ||
    relative === '.' ||
    relative.startsWith('..') ||
    path.isAbsolute(relative) ||
    relative.split(/[\\/]/).includes('..')
  ) {
    throw new AppError(403, 'Access to requested file path is forbidden');
  }

  return resolvedPath;
}

/**
 * Verifies an existing file's realpath (resolving symlinks) stays inside uploadRoot.
 * Returns false if the file or uploadRoot does not exist (ENOENT).
 */
export async function ensureRealPathContained(uploadRoot, targetPath, fsPromises) {
  try {
    const [realBase, realTarget] = await Promise.all([
      fsPromises.realpath(path.resolve(uploadRoot)),
      fsPromises.realpath(targetPath)
    ]);
    const relative = path.relative(realBase, realTarget);
    if (
      !relative ||
      relative === '.' ||
      relative.startsWith('..') ||
      path.isAbsolute(relative) ||
      relative.split(/[\\/]/).includes('..')
    ) {
      throw new AppError(403, 'Access to requested file path is forbidden');
    }
    return true;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err?.code === 'ENOENT') return false;
    throw err;
  }
}
