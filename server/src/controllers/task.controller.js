import { z } from "zod";
import { prisma } from "../config/database.js";

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(10000).nullable().optional(),
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
    status: z.enum(["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]).optional(),
  })
  .strict();

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export async function createTask(req, res, next, database = prisma) {
  try {
    if (typeof req.user?.id !== "string" || req.user.id.trim().length === 0) {
      throw httpError(401, "Authentication required");
    }
    const projectId = z.string().uuid().safeParse(req.params.projectId);
    if (!projectId.success) throw httpError(400, "Invalid project id");
    const parsed = createTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid request data",
        errors: parsed.error.issues.map(({ path, message }) => ({
          field: path.join("."),
          message,
        })),
      });
    }

    const runInDb = async (tx) => {
      const project = await tx.project.findFirst({
        where: {
          id: projectId.data,
          organization: { memberships: { some: { userId: req.user.id } } },
        },
        select: { id: true },
      });
      if (!project) throw httpError(404, "Project not found");

      return tx.task.create({
        data: { ...parsed.data, projectId: project.id, creatorId: req.user.id },
        select: {
          id: true,
          projectId: true,
          title: true,
          description: true,
          priority: true,
          status: true,
          creatorId: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    };

    const task =
      typeof database.$transaction === "function"
        ? await database.$transaction(runInDb)
        : await runInDb(database);

    return res
      .status(201)
      .json({ success: true, message: "Task created", data: task });
  } catch (error) {
    return next(error);
  }
}
