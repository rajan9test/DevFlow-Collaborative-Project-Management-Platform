import {
  createLegalHold as defaultCreateLegalHold,
  executeRetentionRun as defaultExecuteRetentionRun,
  getRetentionPolicy as defaultGetRetentionPolicy,
  listLegalHolds as defaultListLegalHolds,
  listRetentionRuns as defaultListRetentionRuns,
  releaseLegalHold as defaultReleaseLegalHold,
} from '../services/retention.service.js';
import { parsePagination } from '../utils/pagination.js';

function getOrganizationId(req) {
  return req.membership?.organizationId || req.validated?.params?.organizationId;
}

/**
 * Creates controller handlers for organization-scoped audit retention endpoints.
 */
export function createRetentionController({
  getRetentionPolicy = defaultGetRetentionPolicy,
  listRetentionRuns = defaultListRetentionRuns,
  listLegalHolds = defaultListLegalHolds,
  createLegalHold = defaultCreateLegalHold,
  releaseLegalHold = defaultReleaseLegalHold,
  executeRetentionRun = defaultExecuteRetentionRun,
} = {}) {
  async function getPolicy(req, res, next) {
    try {
      const organizationId = getOrganizationId(req);
      const data = await getRetentionPolicy({ organizationId });
      return res.status(200).json({
        success: true,
        message: 'Retention policy retrieved successfully',
        data,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function listRuns(req, res, next) {
    try {
      const organizationId = getOrganizationId(req);
      const query = req.validated?.query ?? req.query ?? {};
      const { page, limit } = parsePagination(query);
      const data = await listRetentionRuns({
        organizationId,
        page,
        limit,
        mode: query.mode,
        status: query.status,
        dryRun: query.dryRun,
      });

      return res.status(200).json({
        success: true,
        message: 'Retention runs retrieved successfully',
        data,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function triggerRun(req, res, next) {
    try {
      const organizationId = getOrganizationId(req);
      const body = req.validated?.body ?? {};
      const result = await executeRetentionRun({
        organizationId,
        triggeredById: req.user.id,
        mode: body.mode,
        dryRun: body.dryRun,
        batchSize: body.batchSize,
        maxBatches: body.maxBatches,
        retentionDays: body.retentionDays,
        archiveRetentionDays: body.archiveRetentionDays,
      });

      return res.status(200).json({
        success: true,
        message: result.run.dryRun
          ? 'Retention dry-run completed successfully'
          : 'Retention run completed successfully',
        data: result,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function listHolds(req, res, next) {
    try {
      const organizationId = getOrganizationId(req);
      const query = req.validated?.query ?? req.query ?? {};
      const { page, limit } = parsePagination(query);
      const data = await listLegalHolds({
        organizationId,
        page,
        limit,
        status: query.status,
      });

      return res.status(200).json({
        success: true,
        message: 'Legal holds retrieved successfully',
        data,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function createHold(req, res, next) {
    try {
      const organizationId = getOrganizationId(req);
      const body = req.validated?.body ?? {};
      const hold = await createLegalHold({
        organizationId,
        createdById: req.user.id,
        reason: body.reason,
        targetAuditLogId: body.targetAuditLogId,
      });

      return res.status(201).json({
        success: true,
        message: 'Legal hold created successfully',
        data: hold,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function releaseHold(req, res, next) {
    try {
      const organizationId = getOrganizationId(req);
      const { holdId } = req.validated?.params ?? req.params;
      const hold = await releaseLegalHold({
        organizationId,
        holdId,
        releasedById: req.user.id,
      });

      return res.status(200).json({
        success: true,
        message: 'Legal hold released successfully',
        data: hold,
      });
    } catch (error) {
      return next(error);
    }
  }

  return {
    getPolicy,
    listRuns,
    triggerRun,
    listHolds,
    createHold,
    releaseHold,
  };
}

const defaultController = createRetentionController();

export const { getPolicy, listRuns, triggerRun, listHolds, createHold, releaseHold } =
  defaultController;
