import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { deliverPasswordResetEmail } from './password-reset-delivery.service.js';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function createResetUrl(token) {
  const base = process.env.PASSWORD_RESET_URL || `${process.env.CLIENT_URL || 'http://localhost:5173'}/reset-password`;
  const url = new URL(base);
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
  generateToken = () => randomBytes(32).toString('base64url')
}) {
  async function requestPasswordReset(email) {
    const user = await userRepository.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true, email: true }
    });

    if (user) {
      const token = generateToken();
      const tokenHash = hashToken(token);
      const now = clock();
      const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS);

      await runTransaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { userId: user.id, consumedAt: null },
          data: { consumedAt: now }
        });
        await tx.passwordResetToken.create({
          data: { userId: user.id, tokenHash, expiresAt }
        });
      });

      let delivered = false;
      try {
        delivered = await deliverEmail({ to: user.email, resetUrl: createResetUrl(token) }) !== false;
      } catch {
        // Return the same public response if email delivery is unavailable.
      }
      if (!delivered) {
        try {
          await resetTokenRepository.deleteMany({ where: { tokenHash } });
        } catch {
          // Keep the public response generic even when delivery cleanup also fails.
        }
      }
    }

    logger.info('[password-reset] request delivery handling completed; account, recipient, and token details omitted.');
    return { accepted: true };
  }

  async function confirmPasswordReset({ token, newPassword }) {
    const tokenHash = hashToken(token);
    const now = clock();
    const resetToken = await resetTokenRepository.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, expiresAt: true, consumedAt: true }
    });

    if (!resetToken || resetToken.consumedAt || resetToken.expiresAt <= now) return { changed: false };

    const passwordHash = await passwordHasher.hash(newPassword, 12);
    const changed = await runTransaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: resetToken.id, tokenHash, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now }
      });
      if (claimed.count !== 1) return false;

      await tx.user.update({ where: { id: resetToken.userId }, data: { passwordHash } });
      await tx.passwordResetToken.updateMany({
        where: { userId: resetToken.userId, id: { not: resetToken.id }, consumedAt: null },
        data: { consumedAt: now }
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
    logger: console
  });
  return service.requestPasswordReset(email);
}

export async function confirmPasswordReset(input) {
  const { prisma } = await import('../config/database.js');
  const service = createPasswordResetService({
    userRepository: prisma.user,
    resetTokenRepository: prisma.passwordResetToken,
    runTransaction: (callback) => prisma.$transaction(callback)
  });
  return service.confirmPasswordReset(input);
}
