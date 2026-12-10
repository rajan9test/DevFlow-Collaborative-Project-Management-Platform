import fs from 'node:fs';
import path from 'node:path';
import { attachmentService as defaultAttachmentService } from '../services/attachment.service.js';
import { sendSuccess } from '../utils/api-response.js';

function safeDownloadName(value) {
  const basename = path.basename(String(value || 'attachment'));
  const cleaned = basename.replace(/[\\r\\n\\0"\\\\]/g, '_').trim();
  return cleaned || 'attachment';
}

function safeMimeType(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+$/.test(value)
    ? value
    : 'application/octet-stream';
}

function encodeRfc5987(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function createAttachmentController(service = defaultAttachmentService) {
  return {
    async listTaskAttachments(req, res, next) {
      try {
        const attachments = await service.listTaskAttachments(req.validated.params.taskId, req.user);
        return sendSuccess(res, {
          message: 'Attachments retrieved successfully',
          data: attachments,
        });
      } catch (error) {
        return next(error);
      }
    },

    async downloadAttachment(req, res, next) {
      let stream;
      try {
        const file = await service.getAttachmentForDownload(req.validated.params.id, req.user);
        const filename = safeDownloadName(file.originalName);
        const asciiFilename = filename.replace(/[^\\x20-\\x7E]/g, '_');
        const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
        stream = fs.createReadStream(file.filePath, { flags });

        stream.on('open', () => {
          res.status(200);
          res.setHeader('Content-Type', safeMimeType(file.mimeType));
          res.setHeader('Content-Length', String(file.size));
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeRfc5987(filename)}`,
          );
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'private, no-store');
          stream.pipe(res);
        });

        stream.on('error', (error) => {
          if (!res.headersSent) {
            const responseError = new Error(
              error?.code === 'ENOENT' ? 'Attachment file not found' : 'Failed to stream attachment file',
            );
            responseError.statusCode = error?.code === 'ENOENT' ? 404 : 500;
            return next(responseError);
          }
          res.destroy(error);
        });

        res.on('close', () => {
          if (stream && !stream.destroyed) stream.destroy();
        });
      } catch (error) {
        if (stream && !stream.destroyed) stream.destroy();
        return next(error);
      }
    },

    async deleteAttachment(req, res, next) {
      try {
        const result = await service.deleteAttachment(req.validated.params.id, req.user);
        return sendSuccess(res, {
          message: 'Attachment deleted successfully',
          data: result,
        });
      } catch (error) {
        return next(error);
      }
    },
  };
}

export const attachmentController = createAttachmentController();
