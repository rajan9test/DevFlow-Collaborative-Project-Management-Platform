import { Router } from 'express';
import { validateRequest } from '../middleware/validate-request.js';
import { registerController } from '../controllers/registration.controller.js';
import { registerSchema } from '../schemas/registration.schema.js';

const router = Router();

router.post('/register', validateRequest({ body: registerSchema }), registerController);

export default router;
