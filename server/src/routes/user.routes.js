// server/src/routes/user.routes.js
import express from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { getUsers } from '../controllers/user.controller.js';

const router = express.Router();

router.get('/', authMiddleware, getUsers);

export default router;