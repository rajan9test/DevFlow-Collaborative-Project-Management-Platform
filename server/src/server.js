import app from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/database.js';
import { logger } from './utils/logger.js';

const server = app.listen(env.port, () => {
  logger.info('DevFlow API listening', {
    port: env.port,
    environment: env.nodeEnv,
    url: `http://localhost:${env.port}`
  });
});

async function shutdown(signal) {
  logger.info('Shutdown signal received', { signal });
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch (error) {
      logger.error('Database disconnect failed during shutdown', { error });
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
