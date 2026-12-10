import { registerUser } from '../services/registration.service.js';
import { sendSuccess } from '../utils/api-response.js';

export function createRegisterController(register = registerUser) {
  return async function registerHandler(req, res, next) {
    try {
      const user = await register(req.validated.body);
      return sendSuccess(res, {
        statusCode: 201,
        message: 'User registered successfully',
        data: { user },
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const registerController = createRegisterController();
