import { prisma as defaultPrisma } from '../config/database.js';
import { getStorageProvider } from './storage/index.js';
import { validateUploadedFile } from '../utils/file-validation.js';

const ADMIN_ROLES = new Set(['OWNER', 'ADMIN']);
export const DEFAULT_ATTACHMENT_MAX_SIZE_BYTES = 10 * 1024 * 1024;

function httpError(statusCode, code, message) {
  const error = new Error(message); error.statusCode = statusCode; error.code = code; return error;
}

function serializeAttachment(item, userId, membership) {
  return {
    id: item.id,
    organizationId: item.organizationId,
    taskId: item.taskId,
    filename: item.filename,
    originalName: item.originalFilename,
    mimeType: item.mimeType,
    size: item.size,
    uploaderId: item.uploadedById,
    createdAt: item.createdAt,
    canDelete: item.uploadedById === userId || ADMIN_ROLES.has(String(membership.role || '').toUpperCase()),
  };
}

export function createAttachmentService({
  db = defaultPrisma,
  storage = getStorageProvider(),
  maxFileSizeBytes = Number(process.env.ATTACHMENT_MAX_SIZE_BYTES || DEFAULT_ATTACHMENT_MAX_SIZE_BYTES),
} = {}) {
  if (!Number.isSafeInteger(maxFileSizeBytes) || maxFileSizeBytes <= 0) {
    throw new Error('ATTACHMENT_MAX_SIZE_BYTES must be a positive integer.');
  }

  async function getOrganizationContext(organizationId, userId) {
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
      select: { id: true },
    });
    if (!organization) throw httpError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found.');
    const membership = await db.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
      select: { userId: true, organizationId: true, role: true },
    });
    if (!membership) throw httpError(403, 'TENANT_FORBIDDEN', 'You do not have access to this organization.');
    return { organization, membership };
  }

  async function getTaskContext(taskId, userId) {
    const task = await db.task.findFirst({
      where: { id: taskId, deletedAt: null },
      select: { id: true, project: { select: { id: true, organizationId: true } } },
    });
    if (!task?.project) throw httpError(404, 'TASK_NOT_FOUND', 'Task not found.');
    const { membership } = await getOrganizationContext(task.project.organizationId, userId);
    return { task, organizationId: task.project.organizationId, membership };
  }

  async function resolveScope({ organizationId, taskId, userId }) {
    if (taskId) {
      const context = await getTaskContext(taskId, userId);
      if (organizationId && organizationId !== context.organizationId) {
        throw httpError(404, 'TASK_NOT_FOUND', 'Task not found.');
      }
      return { ...context, taskId: context.task.id };
    }
    if (organizationId) {
      const context = await getOrganizationContext(organizationId, userId);
      return { ...context, organizationId: context.organization.id, taskId: null };
    }
    throw httpError(400, 'ATTACHMENT_SCOPE_REQUIRED', 'Provide an organization or task scope.');
  }

  async function getAttachmentContext(attachmentId, userId) {
    const item = await db.attachment.findUnique({
      where: { id: attachmentId },
      include: {
        task: {
          select: { id: true, deletedAt: true, project: { select: { organizationId: true } } },
        },
      },
    });
    if (!item) throw httpError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found.');
    if (item.taskId && (!item.task || item.task.deletedAt || item.task.project.organizationId !== item.organizationId)) {
      throw httpError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found.');
    }
    const { membership } = await getOrganizationContext(item.organizationId, userId);
    return { item, membership };
  }

  return {
    async upload({ organizationId, taskId, userId, file }) {
      const scope = await resolveScope({ organizationId, taskId, userId });
      const validated = validateUploadedFile({ ...file, maxSizeBytes: maxFileSizeBytes });
      const storageKey = `${scope.organizationId}/${scope.taskId ? `${scope.taskId}/` : ''}${validated.filename}`;
      await storage.save({ key: storageKey, buffer: file.buffer });
      try {
        const item = await db.attachment.create({
          data: {
            organizationId: scope.organizationId,
            taskId: scope.taskId,
            uploadedById: userId,
            filename: validated.filename,
            originalFilename: file.originalFilename,
            mimeType: validated.mimeType,
            size: validated.size,
            storageKey,
          },
        });
        return serializeAttachment(item, userId, scope.membership);
      } catch (error) {
        await storage.delete(storageKey).catch(() => {});
        throw error;
      }
    },

    async listTaskAttachments({ taskId, userId }) {
      const { task, organizationId, membership } = await getTaskContext(taskId, userId);
      const items = await db.attachment.findMany({
        where: { taskId: task.id, organizationId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      return items.map((item) => serializeAttachment(item, userId, membership));
    },

    async listOrganizationAttachments({ organizationId, userId }) {
      const { membership } = await getOrganizationContext(organizationId, userId);
      const items = await db.attachment.findMany({
        where: { organizationId, taskId: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      return items.map((item) => serializeAttachment(item, userId, membership));
    },

    async getAttachmentForDownload({ attachmentId, userId }) {
      const { item } = await getAttachmentContext(attachmentId, userId);
      const buffer = await storage.getBuffer(item.storageKey);
      return { buffer, filename: item.originalFilename, mimeType: item.mimeType || 'application/octet-stream', size: item.size };
    },

    async deleteAttachment({ attachmentId, userId }) {
      const { item, membership } = await getAttachmentContext(attachmentId, userId);
      const isUploader = item.uploadedById === userId;
      const isAdmin = ADMIN_ROLES.has(String(membership.role || '').toUpperCase());
      if (!isUploader && !isAdmin) {
        throw httpError(403, 'FORBIDDEN', 'Only the uploader or an organization admin can delete this attachment.');
      }

      let originalBuffer = null;
      try {
        originalBuffer = await storage.getBuffer(item.storageKey);
      } catch (error) {
        if (error.statusCode !== 404) throw error;
      }
      const fileRemoved = await storage.delete(item.storageKey);
      try {
        await db.attachment.delete({ where: { id: item.id } });
      } catch (error) {
        if (fileRemoved && originalBuffer) {
          await storage.save({ key: item.storageKey, buffer: originalBuffer }).catch(() => {});
        }
        throw error;
      }
      return { id: item.id, organizationId: item.organizationId, taskId: item.taskId, fileRemoved };
    },
  };
}

export const attachmentService = createAttachmentService();
