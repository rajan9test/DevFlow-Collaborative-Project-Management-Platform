import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { assertTenantMembership } from '../middleware/auth.middleware.js';
import { getStorageProvider } from '../services/storage/index.js';
import { assertSafeOriginalFilename, validateUploadedFile } from '../utils/file-validation.js';
import { parseMultipartUpload } from '../utils/multipart.js';

function createHttpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Handles secure attachment upload with authentication, tenant isolation,
 * MIME allowlist + magic-byte validation, and storage abstraction.
 */
export async function uploadAttachment(req, res, next) {
  try {
    const { fields, file } = await parseMultipartUpload(req, env.attachmentMaxSizeBytes);

    const organizationId = req.params.organizationId || fields.organizationId || req.user.organizationId;
    await assertTenantMembership(req.user.id, organizationId);

    const taskId = fields.taskId;
    if (taskId) {
      const task = await prisma.task.findUnique({
        where: { id: taskId },
        include: { project: { select: { organizationId: true } } }
      });

      if (!task || task.project.organizationId !== organizationId) {
        throw createHttpError('Forbidden: task does not belong to this organization', 403);
      }
    }

    const validated = validateUploadedFile({
      buffer: file.buffer,
      mimeType: file.mimeType,
      originalFilename: file.originalFilename,
      maxSizeBytes: env.attachmentMaxSizeBytes
    });

    const storageKey = `${organizationId}/${validated.serverFilename}`;
    const storage = getStorageProvider();
    await storage.save({
      key: storageKey,
      buffer: file.buffer,
      contentType: validated.mimeType
    });

    let attachment;
    try {
      attachment = await prisma.attachment.create({
        data: {
          organizationId,
          taskId: taskId || null,
          uploadedById: req.user.id,
          filename: validated.serverFilename,
          originalFilename: file.originalFilename,
          mimeType: validated.mimeType,
          size: validated.size,
          storageKey
        }
      });
    } catch (dbErr) {
      await storage.delete(storageKey).catch(() => {});
      throw dbErr;
    }

    return res.status(201).json({
      success: true,
      data: {
        id: attachment.id,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        size: attachment.size,
        organizationId: attachment.organizationId,
        ...(attachment.taskId ? { taskId: attachment.taskId } : {})
      }
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Handles secure attachment download with authentication and strict tenant isolation.
 */
export async function downloadAttachment(req, res, next) {
  try {
    const { organizationId, filename } = req.params;
    await assertTenantMembership(req.user.id, organizationId);
    assertSafeOriginalFilename(filename);

    const storageKey = `${organizationId}/${filename}`;
    const attachment = await prisma.attachment.findUnique({
      where: { storageKey }
    });

    if (!attachment || attachment.organizationId !== organizationId) {
      throw createHttpError('Attachment not found', 404);
    }

    const storage = getStorageProvider();
    const buffer = await storage.getBuffer(storageKey);

    res.setHeader('Content-Type', attachment.mimeType || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${attachment.filename}"`);
    return res.status(200).send(buffer);
  } catch (err) {
    return next(err);
  }
}
