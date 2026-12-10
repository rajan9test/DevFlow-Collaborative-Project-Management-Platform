import { mentionService as defaultMentionService } from '../services/mention.service.js';

export function createMentionController({ service = defaultMentionService } = {}) {
  return async function parseMentions(req, res, next) {
    try {
      const result = await service.parseAndResolveMentions({
        organizationId: req.membership.organizationId,
        text: req.validated.body.text,
      });

      return res.status(200).json({
        success: true,
        message: 'Mentions parsed successfully',
        data: result,
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const parseMentionsController = createMentionController();
