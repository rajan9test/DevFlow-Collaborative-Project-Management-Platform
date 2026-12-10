import { parseMultipartUpload } from '../utils/multipart.js';
import { sendSuccess } from '../utils/api-response.js';
import { attachmentService, DEFAULT_ATTACHMENT_MAX_SIZE_BYTES } from '../services/attachment.service.js';

const maxFileSizeBytes = Number(process.env.ATTACHMENT_MAX_SIZE_BYTES || DEFAULT_ATTACHMENT_MAX_SIZE_BYTES);

function contentDisposition(filename) {
  const fallback = String(filename).replace(/[\r\n"\\]/g, '_').replace(/[^\x20-\x7e]/g, '_');
  const encoded = encodeURIComponent(filename).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export function createAttachmentController(service = attachmentService, { maxSizeBytes = maxFileSizeBytes } = {}) {
  return {
    upload: async (req, res, next) => {
      try {
        const { file } = await parseMultipartUpload(req, maxSizeBytes);
        const data = await service.upload({
          taskId: req.validated.params.taskId,
          organizationId: req.validated.params.organizationId,
          userId: req.user.id,
          file,
        });
        return sendSuccess(res, { statusCode: 201, message: 'Attachment uploaded successfully', data });
      } catch (error) { return next(error); }
    },
    list: async (req, res, next) => {
      try {
        const data = req.validated.params.taskId
          ? await service.listTaskAttachments({ taskId: req.validated.params.taskId, userId: req.user.id })
          : await service.listOrganizationAttachments({ organizationId: req.validated.params.organizationId, userId: req.user.id });
        return sendSuccess(res, { message: 'Attachments fetched successfully', data });
      } catch (error) { return next(error); }
    },
    download: async (req, res, next) => {
      try {
        const file = await service.getAttachmentForDownload({
          attachmentId: req.validated.params.attachmentId,
          userId: req.user.id,
        });
        res.setHeader('Content-Type', file.mimeType);
        res.setHeader('Content-Length', String(file.size));
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Content-Disposition', contentDisposition(file.filename));
        return res.status(200).send(file.buffer);
      } catch (error) { return next(error); }
    },
    remove: async (req, res, next) => {
      try {
        const data = await service.deleteAttachment({
          attachmentId: req.validated.params.attachmentId,
          userId: req.user.id,
        });
        return sendSuccess(res, { message: 'Attachment deleted successfully', data });
      } catch (error) { return next(error); }
    },
  };
}
