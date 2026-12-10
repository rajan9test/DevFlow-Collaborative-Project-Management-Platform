import { registerUser } from '../services/registration.service.js';

export function createRegisterController(register = registerUser) {
  return async function registerHandler(req, res, next) {
    try {
      const user = await register(req.validated.body);
      return res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: { user },
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const registerController = createRegisterController();
