import { mentionService as defaultMentionService } from '../services/mention.service.js';

/**
 * Creates controllers for mention parsing endpoints.
 * @param {{ mentionService?: ReturnType<import('../services/mention.service.js').createMentionService> }} [deps]
 */
export function createMentionController({ mentionService = defaultMentionService } = {}) {
  async function parseMentions(req, res, next) {
    try {
      const result = await mentionService.parseAndResolveMentions({
        organizationId: req.organizationContext.organizationId,
        text: req.body.text
      });

      return res.status(200).json({
        success: true,
        message: 'Mentions parsed successfully',
        data: result
      });
    } catch (err) {
      return next(err);
    }
  }

  return { parseMentions };
}

export const mentionController = createMentionController();
