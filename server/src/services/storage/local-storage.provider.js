import fs from 'fs/promises';
import path from 'path';

function createStorageError(message, statusCode = 500) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Local filesystem storage provider with strict path traversal protection.
 */
export class LocalStorageProvider {
  constructor(baseDir) {
    if (!baseDir) throw new Error('LocalStorageProvider requires a baseDir');
    this.baseDir = path.resolve(baseDir);
  }

  /**
   * Resolves a storage key to an absolute path inside baseDir, rejecting traversal attempts.
   */
  resolveSafePath(key) {
    if (typeof key !== 'string' || !key || key.includes('\0')) {
      throw createStorageError('Invalid storage key', 400);
    }

    const normalized = key.replace(/\\/g, '/');
    if (normalized.startsWith('/') || normalized.includes('..')) {
      throw createStorageError('Invalid storage key', 400);
    }

    const targetPath = path.resolve(this.baseDir, normalized);
    const baseWithSep = this.baseDir.endsWith(path.sep) ? this.baseDir : `${this.baseDir}${path.sep}`;
    if (!targetPath.startsWith(baseWithSep)) {
      throw createStorageError('Invalid storage key', 400);
    }

    return targetPath;
  }

  /**
   * Saves a buffer to the configured local storage directory.
   */
  async save({ key, buffer }) {
    const targetPath = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    try {
      await fs.writeFile(targetPath, buffer, { flag: 'wx' });
    } catch (err) {
      await fs.rm(targetPath, { force: true }).catch(() => {});
      throw err;
    }
    return { key };
  }

  /**
   * Reads a stored object as a Buffer.
   */
  async getBuffer(key) {
    const targetPath = this.resolveSafePath(key);
    try {
      return await fs.readFile(targetPath);
    } catch (err) {
      if (err.code === 'ENOENT') {
        throw createStorageError('Attachment not found', 404);
      }
      throw err;
    }
  }

  /**
   * Deletes a stored object if it exists.
   */
  async delete(key) {
    const targetPath = this.resolveSafePath(key);
    await fs.rm(targetPath, { force: true });
  }
}
