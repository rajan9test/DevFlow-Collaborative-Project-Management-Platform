import { Router } from "express";
import { prisma } from "../config/database.js";
import { createTask } from "../controllers/task.controller.js";
import { authenticate } from "../middleware/authenticate.js";

export function createTaskRoutes(database = prisma) {
  const router = Router();
  router.post("/projects/:projectId/tasks", authenticate, (req, res, next) =>
    createTask(req, res, next, database),
  );
  return router;
}

export default createTaskRoutes();
