import fs from 'node:fs';
import { AppError } from '../utils/app-error.js';
import {
  ensureRealPathContained,
  getUploadDir,
  resolveSafeUploadPath
} from '../utils/storage-path.js';

const ADMIN_ROLES = new Set(['ADMIN', 'OWNER']);

let cachedDefaultPrisma = null;
async function getDefaultPrisma() {
  if (!cachedDefaultPrisma) {
    const mod = await import('../config/database.js');
    cachedDefaultPrisma = mod.prisma;
  }
  return cachedDefaultPrisma;
}

/**
 * Normalizes and verifies tenant/project context and membership for an attachment or task.
 */
async function verifyAccessContext({ prismaClient, user, project, scope = {} }) {
  if (!user?.id) {
    throw new AppError(401, 'Authentication required');
  }

  const organizationId = project.organizationId;

  if (user.organizationId && user.organizationId !== organizationId) {
    throw new AppError(403, 'Access denied for this organization');
  }

  if (scope.organizationId && scope.organizationId !== organizationId) {
    throw new AppError(403, 'Access denied for this organization');
  }

  if (scope.projectId && scope.projectId !== project.id) {
    throw new AppError(403, 'Access denied for this project');
  }

  const membership = await prismaClient.membership.findUnique({
    where: {
      userId_organizationId: {
        userId: user.id,
        organizationId
      }
    }
  });

  if (!membership) {
    throw new AppError(403, 'You do not have access to this project');
  }

  return membership;
}

function serializeAttachment(attachment, membership, userId) {
  const isUploader = attachment.uploaderId === userId;
  const isAdmin = ADMIN_ROLES.has(String(membership?.role || '').toUpperCase());

  return {
    id: attachment.id,
    taskId: attachment.taskId,
    uploaderId: attachment.uploaderId,
    originalName: attachment.originalName,
    mimeType: attachment.mimeType,
    size: attachment.size,
    createdAt: attachment.createdAt,
    canDelete: isUploader || isAdmin
  };
}

/**
 * Creates an attachment service with injectable dependencies for testing.
 */
export function createAttachmentService({
  prismaClient,
  uploadDir,
  fsModule = fs
} = {}) {
  const resolveDir = () => getUploadDir(uploadDir);
  const getPrisma = async () => prismaClient || getDefaultPrisma();

  async function findAttachmentWithScope(attachmentId) {
    const client = await getPrisma();
    const attachment = await client.attachment.findUnique({
      where: { id: attachmentId },
      include: {
        task: {
          select: {
            id: true,
            projectId: true,
            project: {
              select: {
                id: true,
                organizationId: true
              }
            }
          }
        }
      }
    });

    if (!attachment || !attachment.task?.project) {
      throw new AppError(404, 'Attachment not found');
    }

    return attachment;
  }

  return {
    async listTaskAttachments(taskId, user, scope = {}) {
      const client = await getPrisma();
      const task = await client.task.findUnique({
        where: { id: taskId },
        include: {
          project: {
            select: {
              id: true,
              organizationId: true
            }
          }
        }
      });

      if (!task || !task.project) {
        throw new AppError(404, 'Task not found');
      }

      const membership = await verifyAccessContext({
        prismaClient: client,
        user,
        project: task.project,
        scope
      });

      const attachments = await client.attachment.findMany({
        where: { taskId: task.id },
        orderBy: { createdAt: 'desc' }
      });

      return attachments.map((item) => serializeAttachment(item, membership, user.id));
    },

    async getAttachmentForDownload(attachmentId, user, scope = {}) {
      const client = await getPrisma();
      const attachment = await findAttachmentWithScope(attachmentId);
      await verifyAccessContext({
        prismaClient: client,
        user,
        project: attachment.task.project,
        scope
      });

      const baseUploadDir = resolveDir();
      const resolvedPath = resolveSafeUploadPath(baseUploadDir, attachment.storageKey);

      const existsOnDisk = await ensureRealPathContained(
        baseUploadDir,
        resolvedPath,
        fsModule.promises
      );
      if (!existsOnDisk) {
        throw new AppError(404, 'Attachment file not found');
      }

      let stats;
      try {
        stats = await fsModule.promises.stat(resolvedPath);
      } catch (err) {
        if (err?.code === 'ENOENT') {
          throw new AppError(404, 'Attachment file not found');
        }
        throw new AppError(500, 'Unable to read attachment file');
      }

      if (!stats.isFile()) {
        throw new AppError(404, 'Attachment file not found');
      }

      return {
        id: attachment.id,
        originalName: attachment.originalName,
        mimeType: attachment.mimeType || 'application/octet-stream',
        size: stats.size,
        filePath: resolvedPath
      };
    },

    async deleteAttachment(attachmentId, user, scope = {}) {
      const client = await getPrisma();
      const attachment = await findAttachmentWithScope(attachmentId);
      const membership = await verifyAccessContext({
        prismaClient: client,
        user,
        project: attachment.task.project,
        scope
      });

      const isUploader = attachment.uploaderId === user.id;
      const isAdmin = ADMIN_ROLES.has(String(membership.role || '').toUpperCase());

      if (!isUploader && !isAdmin) {
        throw new AppError(403, 'Only the uploader or a project admin can delete this attachment');
      }

      const baseUploadDir = resolveDir();
      const resolvedPath = resolveSafeUploadPath(baseUploadDir, attachment.storageKey);
      await ensureRealPathContained(baseUploadDir, resolvedPath, fsModule.promises);

      let fileRemoved = false;

      await client.$transaction(async (tx) => {
        await tx.attachment.delete({ where: { id: attachment.id } });

        try {
          await fsModule.promises.unlink(resolvedPath);
          fileRemoved = true;
        } catch (err) {
          if (err?.code === 'ENOENT') {
            fileRemoved = false;
            return;
          }
          throw new AppError(500, 'Failed to delete attachment file');
        }
      });

      return {
        id: attachment.id,
        taskId: attachment.taskId,
        fileRemoved
      };
    }
  };
}

export const attachmentService = createAttachmentService();
