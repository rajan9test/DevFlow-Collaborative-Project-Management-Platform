import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { prisma as defaultPrisma } from '../config/database.js';
import { ensureRealPathContained, getUploadDir, resolveSafeUploadPath } from '../utils/storage-path.js';

const ADMIN_ROLES = new Set(['OWNER', 'ADMIN']);

function httpError(statusCode, message, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

async function verifyProjectMembership(prismaClient, user, project) {
  if (!user || typeof user.id !== 'string' || user.id.trim().length === 0) {
    throw httpError(401, 'Authentication required', 'UNAUTHENTICATED');
  }

  const membership = await prismaClient.membership.findUnique({
    where: {
      userId_organizationId: {
        userId: user.id,
        organizationId: project.organizationId,
      },
    },
    select: { userId: true, organizationId: true, role: true },
  });

  if (!membership) {
    throw httpError(403, 'You do not have access to this project', 'FORBIDDEN');
  }

  return membership;
}

function serializeAttachment(attachment, membership, userId) {
  return {
    id: attachment.id,
    taskId: attachment.taskId,
    uploaderId: attachment.uploaderId,
    originalName: attachment.originalName,
    mimeType: attachment.mimeType || 'application/octet-stream',
    size: attachment.size,
    createdAt: attachment.createdAt,
    canDelete:
      attachment.uploaderId === userId ||
      ADMIN_ROLES.has(String(membership.role || '').toUpperCase()),
  };
}

export function createAttachmentService({
  prismaClient = defaultPrisma,
  uploadDir,
  fsModule = fs,
} = {}) {
  const resolveDir = () => getUploadDir(uploadDir);

  async function findAttachmentWithScope(attachmentId) {
    const attachment = await prismaClient.attachment.findFirst({
      where: {
        id: attachmentId,
        task: { is: { deletedAt: null } },
      },
      include: {
        task: {
          select: {
            id: true,
            projectId: true,
            project: { select: { id: true, organizationId: true } },
          },
        },
      },
    });

    if (!attachment?.task?.project) {
      throw httpError(404, 'Attachment not found', 'ATTACHMENT_NOT_FOUND');
    }
    return attachment;
  }

  async function resolveExistingFile(storageKey) {
    const root = resolveDir();
    const filePath = resolveSafeUploadPath(root, storageKey);
    let stat;

    try {
      stat = await fsModule.promises.lstat(filePath);
    } catch (error) {
      if (error?.code === 'ENOENT') return { root, filePath, exists: false };
      throw httpError(500, 'Unable to inspect attachment file', 'FILE_ACCESS_FAILED');
    }

    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw httpError(403, 'Attachment storage reference is not a regular file', 'UNSAFE_FILE');
    }

    const contained = await ensureRealPathContained(root, filePath, fsModule.promises);
    if (!contained) return { root, filePath, exists: false };

    return { root, filePath, exists: true, size: stat.size };
  }

  return {
    async listTaskAttachments(taskId, user) {
      const task = await prismaClient.task.findFirst({
        where: { id: taskId, deletedAt: null },
        include: {
          project: { select: { id: true, organizationId: true } },
        },
      });

      if (!task?.project) {
        throw httpError(404, 'Task not found', 'TASK_NOT_FOUND');
      }

      const membership = await verifyProjectMembership(prismaClient, user, task.project);
      const attachments = await prismaClient.attachment.findMany({
        where: { taskId: task.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          taskId: true,
          uploaderId: true,
          originalName: true,
          mimeType: true,
          size: true,
          createdAt: true,
        },
      });

      return attachments.map((attachment) =>
        serializeAttachment(attachment, membership, user.id),
      );
    },

    async getAttachmentForDownload(attachmentId, user) {
      const attachment = await findAttachmentWithScope(attachmentId);
      await verifyProjectMembership(prismaClient, user, attachment.task.project);

      const file = await resolveExistingFile(attachment.storageKey);
      if (!file.exists) {
        throw httpError(404, 'Attachment file not found', 'FILE_NOT_FOUND');
      }

      return {
        id: attachment.id,
        originalName: attachment.originalName,
        mimeType: attachment.mimeType || 'application/octet-stream',
        size: file.size,
        filePath: file.filePath,
      };
    },

    async deleteAttachment(attachmentId, user) {
      const attachment = await findAttachmentWithScope(attachmentId);
      const membership = await verifyProjectMembership(prismaClient, user, attachment.task.project);
      const isUploader = attachment.uploaderId === user.id;
      const isAdmin = ADMIN_ROLES.has(String(membership.role || '').toUpperCase());

      if (!isUploader && !isAdmin) {
        throw httpError(403, 'Only the uploader or an organization OWNER/ADMIN can delete this attachment', 'FORBIDDEN');
      }

      const file = await resolveExistingFile(attachment.storageKey);
      const tombstonePath = file.exists
        ? resolveSafeUploadPath(file.root, `.deleting-${randomUUID()}`)
        : null;
      let movedToTombstone = false;

      try {
        // Delete the row first inside the transaction to serialize concurrent deletes.
        // The file is moved while the row lock is held; a failed transaction restores it.
        await prismaClient.$transaction(async (tx) => {
          const deleted = await tx.attachment.deleteMany({
            where: { id: attachment.id, taskId: attachment.taskId },
          });
          if (deleted.count !== 1) {
            throw httpError(404, 'Attachment not found', 'ATTACHMENT_NOT_FOUND');
          }

          if (file.exists) {
            try {
              await fsModule.promises.rename(file.filePath, tombstonePath);
              movedToTombstone = true;
            } catch (error) {
              if (error?.code !== 'ENOENT') {
                throw httpError(500, 'Unable to prepare attachment for deletion', 'FILE_DELETE_FAILED');
              }
            }
          }
        });
      } catch (error) {
        if (movedToTombstone) {
          try {
            await fsModule.promises.rename(tombstonePath, file.filePath);
          } catch {
            error.restoreFailed = true;
          }
        }
        throw error;
      }

      let cleanupPending = false;
      if (movedToTombstone) {
        try {
          await fsModule.promises.unlink(tombstonePath);
        } catch {
          cleanupPending = true;
        }
      }

      return {
        id: attachment.id,
        taskId: attachment.taskId,
        fileRemoved: movedToTombstone && !cleanupPending,
        cleanupPending,
      };
    },
  };
}

export const attachmentService = createAttachmentService();
