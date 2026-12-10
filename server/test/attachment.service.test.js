import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAttachmentService } from '../src/services/attachment.service.js';
import { resolveSafeUploadPath } from '../src/utils/storage-path.js';

const ids = {
  org: '11111111-1111-4111-8111-111111111111',
  otherOrg: '22222222-2222-4222-8222-222222222222',
  project: '33333333-3333-4333-8333-333333333333',
  task: '44444444-4444-4444-8444-444444444444',
  deletedTask: '55555555-5555-4555-8555-555555555555',
  uploader: '66666666-6666-4666-8666-666666666666',
  member: '77777777-7777-4777-8777-777777777777',
  owner: '88888888-8888-4888-8888-888888888888',
  outsider: '99999999-9999-4999-8999-999999999999',
  attachment: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  secondAttachment: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
};

function createHarness({ storageKey = 'opaque-file.bin', deletedTask = false, transactionError } = {}) {
  const state = {
    tasks: [
      {
        id: ids.task,
        projectId: ids.project,
        deletedAt: null,
        project: { id: ids.project, organizationId: ids.org },
      },
      {
        id: ids.deletedTask,
        projectId: ids.project,
        deletedAt: new Date(),
        project: { id: ids.project, organizationId: ids.org },
      },
    ],
    memberships: [
      { userId: ids.uploader, organizationId: ids.org, role: 'MEMBER' },
      { userId: ids.member, organizationId: ids.org, role: 'MEMBER' },
      { userId: ids.owner, organizationId: ids.org, role: 'OWNER' },
      { userId: ids.outsider, organizationId: ids.otherOrg, role: 'OWNER' },
    ],
    attachments: [
      {
        id: ids.attachment,
        taskId: deletedTask ? ids.deletedTask : ids.task,
        uploaderId: ids.uploader,
        originalName: 'Quarterly report.pdf',
        storageKey,
        mimeType: 'application/pdf',
        size: 20,
        createdAt: new Date('2026-12-10T00:00:00.000Z'),
      },
      {
        id: ids.secondAttachment,
        taskId: ids.task,
        uploaderId: ids.owner,
        originalName: 'notes.txt',
        storageKey: 'second-file.txt',
        mimeType: 'text/plain',
        size: 5,
        createdAt: new Date('2026-12-09T00:00:00.000Z'),
      },
    ],
  };

  const prisma = {
    state,
    task: {
      async findFirst({ where }) {
        return state.tasks.find((task) =>
          task.id === where.id && task.deletedAt === null,
        ) || null;
      },
    },
    membership: {
      async findUnique({ where }) {
        const { userId, organizationId } = where.userId_organizationId;
        return state.memberships.find((membership) =>
          membership.userId === userId && membership.organizationId === organizationId,
        ) || null;
      },
    },
    attachment: {
      async findFirst({ where }) {
        const attachment = state.attachments.find((item) =>
          item.id === where.id &&
          state.tasks.some((task) => task.id === item.taskId && task.deletedAt === null),
        );
        if (!attachment) return null;
        const task = state.tasks.find((item) => item.id === attachment.taskId);
        return { ...attachment, task: { ...task, project: task.project } };
      },
      async findMany({ where }) {
        return state.attachments
          .filter((item) => item.taskId === where.taskId)
          .map((item) => ({
            id: item.id,
            taskId: item.taskId,
            uploaderId: item.uploaderId,
            originalName: item.originalName,
            mimeType: item.mimeType,
            size: item.size,
            createdAt: item.createdAt,
          }));
      },
    },
    async $transaction(callback) {
      const draftAttachments = [...state.attachments];
      const result = await callback({
        attachment: {
          async deleteMany({ where }) {
            const before = draftAttachments.length;
            const remaining = draftAttachments.filter((item) =>
              !(item.id === where.id && item.taskId === where.taskId),
            );
            draftAttachments.splice(0, draftAttachments.length, ...remaining);
            return { count: before - draftAttachments.length };
          },
        },
      });
      if (transactionError) throw transactionError;
      state.attachments = draftAttachments;
      return result;
    },
  };

  return { prisma, state };
}

async function withTempDirectory(run) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'devflow-attachments-'));
  try {
    await run(directory);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}

test('lists only safe attachment metadata and computes delete permission from membership', async () => {
  const { prisma } = createHarness();
  const service = createAttachmentService({ prismaClient: prisma, uploadDir: '/tmp/devflow' });
  const result = await service.listTaskAttachments(ids.task, { id: ids.member });

  assert.equal(result.length, 2);
  assert.equal(result[0].canDelete, false);
  assert.equal(result[1].canDelete, false);
  assert.equal('storageKey' in result[0], false);

  const ownerResult = await service.listTaskAttachments(ids.task, { id: ids.owner });
  assert.ok(ownerResult.every((attachment) => attachment.canDelete));
});

test('rejects users outside the task organization', async () => {
  const { prisma } = createHarness();
  const service = createAttachmentService({ prismaClient: prisma, uploadDir: '/tmp/devflow' });

  await assert.rejects(
    () => service.listTaskAttachments(ids.task, { id: ids.outsider }),
    (error) => error.statusCode === 403 && error.code === 'FORBIDDEN',
  );
});

test('does not expose attachments of soft-deleted tasks', async () => {
  const { prisma } = createHarness({ deletedTask: true });
  const service = createAttachmentService({ prismaClient: prisma, uploadDir: '/tmp/devflow' });

  await assert.rejects(
    () => service.listTaskAttachments(ids.deletedTask, { id: ids.uploader }),
    (error) => error.statusCode === 404 && error.code === 'TASK_NOT_FOUND',
  );
});

test('downloads only a regular file whose real path is inside the upload root', async () => {
  await withTempDirectory(async (directory) => {
    await fs.writeFile(path.join(directory, 'opaque-file.bin'), 'private attachment');
    const { prisma } = createHarness();
    const service = createAttachmentService({ prismaClient: prisma, uploadDir: directory });
    const file = await service.getAttachmentForDownload(ids.attachment, { id: ids.uploader });

    assert.equal(file.filePath, path.join(directory, 'opaque-file.bin'));
    assert.equal(file.size, Buffer.byteLength('private attachment'));
    assert.equal(file.originalName, 'Quarterly report.pdf');
  });
});

test('rejects traversal and symlink storage references', async () => {
  await withTempDirectory(async (directory) => {
    const outside = path.join(directory, '..', 'outside-secret.txt');
    await fs.writeFile(outside, 'secret');
    await fs.symlink(outside, path.join(directory, 'link-to-secret'));
    const { prisma } = createHarness({ storageKey: '../outside-secret.txt' });
    const service = createAttachmentService({ prismaClient: prisma, uploadDir: directory });

    await assert.rejects(
      () => service.getAttachmentForDownload(ids.attachment, { id: ids.uploader }),
      (error) => error.statusCode === 403,
    );
    assert.throws(
      () => resolveSafeUploadPath(directory, '../outside-secret.txt'),
      (error) => error.statusCode === 403,
    );

    const symlinkHarness = createHarness({ storageKey: 'link-to-secret' });
    const symlinkService = createAttachmentService({
      prismaClient: symlinkHarness.prisma,
      uploadDir: directory,
    });
    await assert.rejects(
      () => symlinkService.getAttachmentForDownload(ids.attachment, { id: ids.uploader }),
      (error) => error.statusCode === 403 && error.code === 'UNSAFE_FILE',
    );
    await fs.rm(outside, { force: true });
  });
});

test('only uploader or organization OWNER/ADMIN may delete; successful delete removes file and row', async () => {
  await withTempDirectory(async (directory) => {
    await fs.writeFile(path.join(directory, 'opaque-file.bin'), 'private attachment');
    const { prisma, state } = createHarness();
    const service = createAttachmentService({ prismaClient: prisma, uploadDir: directory });

    await assert.rejects(
      () => service.deleteAttachment(ids.attachment, { id: ids.member }),
      (error) => error.statusCode === 403 && error.code === 'FORBIDDEN',
    );

    const result = await service.deleteAttachment(ids.attachment, { id: ids.owner });
    assert.equal(result.fileRemoved, true);
    assert.equal(result.cleanupPending, false);
    assert.equal(state.attachments.some((item) => item.id === ids.attachment), false);
    await assert.rejects(() => fs.access(path.join(directory, 'opaque-file.bin')));
  });
});

test('restores the file if the database transaction fails', async () => {
  await withTempDirectory(async (directory) => {
    await fs.writeFile(path.join(directory, 'opaque-file.bin'), 'private attachment');
    const failure = new Error('database unavailable');
    const { prisma } = createHarness({ transactionError: failure });
    const service = createAttachmentService({ prismaClient: prisma, uploadDir: directory });

    await assert.rejects(
      () => service.deleteAttachment(ids.attachment, { id: ids.uploader }),
      (error) => error === failure,
    );
    assert.equal(await fs.readFile(path.join(directory, 'opaque-file.bin'), 'utf8'), 'private attachment');
  });
});
