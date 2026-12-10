import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_UPLOAD_DIR = path.resolve(moduleDir, '../../../uploads');

function storageError(message, statusCode = 500) {
  const error = new Error(message); error.statusCode = statusCode; return error;
}

function assertContained(root, target) {
  const relative = path.relative(root, target);
  if (!relative || relative === '.' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw storageError('Attachment storage path is not permitted.', 403);
  }
}

export class LocalStorageProvider {
  constructor(baseDir = process.env.LOCAL_STORAGE_DIR || DEFAULT_UPLOAD_DIR) {
    this.baseDir = path.resolve(baseDir);
  }

  resolveSafePath(key) {
    if (typeof key !== 'string' || !key.trim() || key.includes('\0') || path.isAbsolute(key)) {
      throw storageError('Invalid attachment storage reference.', 400);
    }
    const normalized = key.replace(/\\/g, '/');
    const segments = normalized.split('/');
    if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
      throw storageError('Invalid attachment storage reference.', 400);
    }
    const target = path.resolve(this.baseDir, ...segments);
    assertContained(this.baseDir, target);
    return target;
  }

  async ensureParent(target) {
    await fs.mkdir(this.baseDir, { recursive: true });
    await fs.mkdir(path.dirname(target), { recursive: true });
    const realBase = await fs.realpath(this.baseDir);
    const realParent = await fs.realpath(path.dirname(target));
    assertContained(realBase, realParent);
  }

  async save({ key, buffer }) {
    const target = this.resolveSafePath(key);
    await this.ensureParent(target);
    try {
      await fs.writeFile(target, buffer, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code === 'EEXIST') throw storageError('An attachment with this storage key already exists.', 409);
      throw error;
    }
    return { key };
  }

  async getBuffer(key) {
    const target = this.resolveSafePath(key);
    try {
      const realBase = await fs.realpath(this.baseDir);
      const realTarget = await fs.realpath(target);
      assertContained(realBase, realTarget);
      const stats = await fs.stat(realTarget);
      if (!stats.isFile()) throw storageError('Attachment file not found.', 404);
      return await fs.readFile(realTarget);
    } catch (error) {
      if (error.code === 'ENOENT') throw storageError('Attachment file not found.', 404);
      throw error;
    }
  }

  async delete(key) {
    const target = this.resolveSafePath(key);
    try {
      const realBase = await fs.realpath(this.baseDir);
      const realTarget = await fs.realpath(target);
      assertContained(realBase, realTarget);
      const stats = await fs.stat(realTarget);
      if (!stats.isFile()) throw storageError('Attachment file not found.', 404);
      await fs.unlink(realTarget);
      return true;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  }
}
