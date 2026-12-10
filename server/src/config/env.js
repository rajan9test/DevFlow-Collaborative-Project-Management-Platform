import 'dotenv/config';
import path from 'path';

const required = ['DATABASE_URL', 'JWT_SECRET'];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
}
if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');

const attachmentMaxSizeBytes = Number(process.env.ATTACHMENT_MAX_SIZE_BYTES || 10 * 1024 * 1024);
if (!Number.isFinite(attachmentMaxSizeBytes) || attachmentMaxSizeBytes <= 0) {
  throw new Error('ATTACHMENT_MAX_SIZE_BYTES must be a positive number');
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET,
  attachmentMaxSizeBytes,
  storageProvider: process.env.STORAGE_PROVIDER || 'local',
  localStorageDir: path.resolve(process.env.LOCAL_STORAGE_DIR || path.join(process.cwd(), 'uploads'))
};