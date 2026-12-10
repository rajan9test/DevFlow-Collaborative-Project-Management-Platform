import path from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_UPLOAD_DIR = path.resolve(moduleDir, '../../uploads');

export function getUploadDir(overrideDir) {
  const rawDir = overrideDir || process.env.UPLOAD_DIR || DEFAULT_UPLOAD_DIR;
  return path.resolve(rawDir);
}

/**
 * Storage keys are opaque server-generated filenames, never user-supplied paths.
 * Restricting them to one path segment prevents traversal and intermediate symlinks.
 */
export function resolveSafeUploadPath(uploadRoot, storageKey) {
  if (
    typeof storageKey !== 'string' ||
    storageKey.length === 0 ||
    storageKey === '.' ||
    storageKey === '..' ||
    storageKey.includes('\0') ||
    path.isAbsolute(storageKey) ||
    /^[a-zA-Z]:/.test(storageKey) ||
    storageKey.includes('/') ||
    storageKey.includes('\\')
  ) {
    const error = new Error('Invalid attachment storage reference');
    error.statusCode = 403;
    throw error;
  }

  const baseDir = path.resolve(uploadRoot);
  const resolvedPath = path.resolve(baseDir, storageKey);
  const relative = path.relative(baseDir, resolvedPath);

  if (
    !relative ||
    relative === '.' ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    const error = new Error('Access to requested file path is forbidden');
    error.statusCode = 403;
    throw error;
  }

  return resolvedPath;
}

export async function ensureRealPathContained(uploadRoot, targetPath, fsPromises) {
  try {
    const [realBase, realTarget] = await Promise.all([
      fsPromises.realpath(path.resolve(uploadRoot)),
      fsPromises.realpath(targetPath),
    ]);
    const relative = path.relative(realBase, realTarget);
    if (
      !relative ||
      relative === '.' ||
      relative === '..' ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative)
    ) {
      const error = new Error('Access to requested file path is forbidden');
      error.statusCode = 403;
      throw error;
    }
    return true;
  } catch (error) {
    if (error?.statusCode === 403) throw error;
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}
