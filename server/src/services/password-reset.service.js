import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { deliverPasswordResetEmail } from './password-reset-delivery.service.js';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function createResetUrl(token) {
  const primaryClientUrl =
    String(process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim() ||
    'http://localhost:5173';
  const base = process.env.PASSWORD_RESET_URL || `${primaryClientUrl}/reset-password`;
  const url = new URL(base);

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('PASSWORD_RESET_URL must use HTTP or HTTPS');
  }
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
    throw new Error('PASSWORD_RESET_URL must use HTTPS in production');
  }

  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
}

export function createPasswordResetService({
  userRepository,
  resetTokenRepository,
  runTransaction,
  deliverEmail = deliverPasswordResetEmail,
  passwordHasher = bcrypt,
  logger = console,
  clock = () => new Date(),
  generateToken = () => randomBytes(32).toString('base64url'),
}) {
  async function requestPasswordReset(email) {
    const user = await userRepository.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true, email: true },
    });

    if (user) {
      const token = generateToken();
      const tokenHash = hashToken(token);
      const now = clock();
      const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS);

      await runTransaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { userId: user.id, consumedAt: null },
          data: { consumedAt: now },
        });
        await tx.passwordResetToken.create({
          data: { userId: user.id, tokenHash, expiresAt },
        });
      });

      let delivered = false;
      try {
        delivered =
          (await deliverEmail({
            to: user.email,
            resetUrl: createResetUrl(token),
          })) !== false;
      } catch {
        // Keep the public response generic when delivery is unavailable.
      }

      if (!delivered) {
        try {
          await resetTokenRepository.deleteMany({ where: { tokenHash } });
        } catch {
          // Cleanup failures must not disclose account or delivery state.
        }
      }
    }

    logger.info(
      '[password-reset] request delivery handling completed; account, recipient, and token details omitted.',
    );
    return { accepted: true };
  }

  async function confirmPasswordReset({ token, newPassword }) {
    const tokenHash = hashToken(token);
    const now = clock();
    const resetToken = await resetTokenRepository.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, expiresAt: true, consumedAt: true },
    });

    if (
      !resetToken ||
      resetToken.consumedAt ||
      resetToken.expiresAt <= now
    ) {
      return { changed: false };
    }

    const passwordHash = await passwordHasher.hash(newPassword, 12);
    const changed = await runTransaction(async (tx) => {
      // Atomic claim ensures concurrent confirmation requests can only succeed once.
      const claimed = await tx.passwordResetToken.updateMany({
        where: {
          id: resetToken.id,
          tokenHash,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (claimed.count !== 1) return false;

      await tx.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash },
      });

      await tx.passwordResetToken.updateMany({
        where: {
          userId: resetToken.userId,
          id: { not: resetToken.id },
          consumedAt: null,
        },
        data: { consumedAt: now },
      });

      return true;
    });

    return { changed };
  }

  return { requestPasswordReset, confirmPasswordReset };
}

export async function requestPasswordReset(email) {
  const { prisma } = await import('../config/database.js');
  const service = createPasswordResetService({
    userRepository: prisma.user,
    resetTokenRepository: prisma.passwordResetToken,
    runTransaction: (callback) => prisma.$transaction(callback),
    logger: console,
  });

  return service.requestPasswordReset(email);
}

export async function confirmPasswordReset(input) {
  const { prisma } = await import('../config/database.js');
  const service = createPasswordResetService({
    userRepository: prisma.user,
    resetTokenRepository: prisma.passwordResetToken,
    runTransaction: (callback) => prisma.$transaction(callback),
  });

  return service.confirmPasswordReset(input);
}
