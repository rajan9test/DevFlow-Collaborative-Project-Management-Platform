import fs from 'node:fs';
import path from 'node:path';
import { attachmentService as defaultAttachmentService } from '../services/attachment.service.js';
import { AppError } from '../utils/app-error.js';

function sanitizeDownloadFilename(rawName) {
  const base = path.basename(String(rawName || 'attachment'));
  const cleaned = base.replace(/[\r\n\0"\\]/g, '_').trim();
  return cleaned || 'attachment';
}

function extractAccessScope(req) {
  return {
    organizationId:
      typeof req.headers['x-organization-id'] === 'string'
        ? req.headers['x-organization-id'].trim() || undefined
        : undefined,
    projectId:
      typeof req.query.projectId === 'string'
        ? req.query.projectId.trim() || undefined
        : undefined
  };
}

/**
 * Creates attachment route handlers bound to an attachment service instance.
 */
export function createAttachmentController(service = defaultAttachmentService) {
  return {
    async listTaskAttachments(req, res, next) {
      try {
        const scope = extractAccessScope(req);
        const taskId = req.validated?.params?.taskId || req.params.taskId;
        const attachments = await service.listTaskAttachments(taskId, req.user, scope);
        res.status(200).json({
          success: true,
          message: 'Attachments retrieved successfully',
          data: attachments
        });
      } catch (err) {
        next(err);
      }
    },

    async downloadAttachment(req, res, next) {
      try {
        const scope = extractAccessScope(req);
        const attachmentId = req.validated?.params?.id || req.params.id;
        const fileMeta = await service.getAttachmentForDownload(attachmentId, req.user, scope);
        const safeName = sanitizeDownloadFilename(fileMeta.originalName);
        const asciiFallback = safeName.replace(/[^\x20-\x7E]/g, '_');
        const encodedName = encodeURIComponent(safeName);

        const stream = fs.createReadStream(fileMeta.filePath);

        stream.on('open', () => {
          res.status(200);
          res.setHeader('Content-Type', fileMeta.mimeType);
          res.setHeader('Content-Length', String(fileMeta.size));
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`
          );
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'private, no-store');
          stream.pipe(res);
        });

        stream.on('error', (streamErr) => {
          if (!res.headersSent) {
            if (streamErr?.code === 'ENOENT') {
              return next(new AppError(404, 'Attachment file not found'));
            }
            return next(new AppError(500, 'Failed to stream attachment file'));
          }
          res.destroy(streamErr);
        });

        res.on('close', () => {
          if (!stream.destroyed) {
            stream.destroy();
          }
        });
      } catch (err) {
        next(err);
      }
    },

    async deleteAttachment(req, res, next) {
      try {
        const scope = extractAccessScope(req);
        const attachmentId = req.validated?.params?.id || req.params.id;
        const result = await service.deleteAttachment(attachmentId, req.user, scope);
        res.status(200).json({
          success: true,
          message: 'Attachment deleted successfully',
          data: result
        });
      } catch (err) {
        next(err);
      }
    }
  };
}
