import bcrypt from 'bcryptjs';
import { prisma as defaultPrisma } from '../config/database.js';

function conflictError() {
  const error = new Error('An account with this email already exists');
  error.statusCode = 409;
  error.code = 'EMAIL_ALREADY_REGISTERED';
  return error;
}

export function createRegistrationService({
  userRepository,
  passwordHasher = bcrypt,
}) {
  if (!userRepository || typeof userRepository.create !== 'function') {
    throw new TypeError('A user repository with create() is required');
  }

  return {
    async registerUser({ name, email, password }) {
      const passwordHash = await passwordHasher.hash(password, 12);

      try {
        return await userRepository.create({
          data: {
            name,
            email,
            passwordHash,
          },
          select: {
            id: true,
            name: true,
            email: true,
            createdAt: true,
            updatedAt: true,
          },
        });
      } catch (error) {
        // Rely on the database unique constraint to close duplicate-registration races.
        if (error?.code === 'P2002') throw conflictError();
        throw error;
      }
    },
  };
}

const registrationService = createRegistrationService({
  userRepository: defaultPrisma.user,
});

export const registerUser = (input) => registrationService.registerUser(input);
