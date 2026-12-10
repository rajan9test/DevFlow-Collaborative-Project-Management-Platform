
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import {
  fetchTaskExportBatches,
} from '../services/task-export.service.js';

import { toCsvRow } from '../utils/csv.js';

export function createTaskExportController(
  service = { fetchTaskExportBatches },
) {
  return async function taskExportHandler(req, res, next) {
    let iterator;

    try {
      const { projectId } = req.validated.params;

      const {
        fields,
        status,
        priority,
        assigneeId,
      } = req.validated.query;

      iterator = service.fetchTaskExportBatches({
        projectId,
        actorId: req.user.id,
        fields,
        status,
        priority,
        assigneeId,
      });

      // Authorize and fetch the first batch before
      // sending CSV response headers.
      const firstBatch = await iterator.next();

      if (res.destroyed) {
        return;
      }

      const filename = `tasks-${projectId}.csv`;

      res.status(200);

      res.setHeader(
        'Content-Type',
        'text/csv; charset=utf-8',
      );

      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}"`,
      );

      res.setHeader(
        'Cache-Control',
        'no-store',
      );

      res.setHeader(
        'X-Content-Type-Options',
        'nosniff',
      );

      async function* generateCsv() {
        // Write CSV column names.
        yield toCsvRow(fields);

        let batch = firstBatch;

        while (!batch.done) {
          for (const row of batch.value) {
            if (res.destroyed) return;

            yield toCsvRow(row);
          }

          if (res.destroyed) return;

          batch = await iterator.next();
        }
      }

      // Stream CSV with backpressure handling.
      await pipeline(
        Readable.from(generateCsv(), {
          objectMode: false,
        }),
        res,
      );
    } catch (error) {
      if (res.destroyed) return;

      if (res.headersSent) {
        res.destroy(error);
        return;
      }

      res.removeHeader('Content-Disposition');
      res.removeHeader('Content-Type');

      return next(error);
    } finally {
      if (iterator?.return) {
        await iterator.return();
      }
    }
  };
}

export const taskExportController =
  createTaskExportController();
