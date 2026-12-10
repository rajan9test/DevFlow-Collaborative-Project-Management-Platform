import { prisma as defaultPrisma } from '../config/database.js';

const MODERATOR_ROLES = new Set(['OWNER', 'ADMIN']);

function httpError(statusCode, message, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

async function getAuthorizedTask(tx, {
  taskId, projectId, actorId, organizationId,
}) {
  if (typeof actorId !== 'string' || actorId.trim().length === 0) {
    throw httpError(401, 'Authentication required', 'UNAUTHENTICATED');
  }

  const task = await tx.task.findFirst({
    where: {
      id: taskId,
      deletedAt: null,
      ...(projectId ? { projectId } : {}),
    },
    select: {
      id: true,
      projectId: true,
      project: { select: { organizationId: true } },
    },
  });

  if (!task) throw httpError(404, 'Task not found', 'TASK_NOT_FOUND');

  const owningOrganizationId = task.project.organizationId;
  if (organizationId && organizationId !== owningOrganizationId) {
    throw httpError(403, 'Task does not belong to the requested organization', 'TENANT_FORBIDDEN');
  }

  const membership = await tx.membership.findUnique({
    where: {
      userId_organizationId: {
        userId: actorId,
        organizationId: owningOrganizationId,
      },
    },
    select: { userId: true, organizationId: true, role: true },
  });

  if (!membership) {
    throw httpError(403, 'You do not have access to this organization', 'TENANT_FORBIDDEN');
  }

  return { task, membership, organizationId: owningOrganizationId };
}

async function getAuthorizedComment(tx, {
  commentId, actorId, organizationId,
}) {
  if (typeof actorId !== 'string' || actorId.trim().length === 0) {
    throw httpError(401, 'Authentication required', 'UNAUTHENTICATED');
  }

  const comment = await tx.comment.findFirst({
    where: {
      id: commentId,
      deletedAt: null,
      task: { is: { deletedAt: null } },
    },
    include: {
      task: {
        select: {
          id: true,
          deletedAt: true,
          project: { select: { organizationId: true } },
        },
      },
    },
  });

  if (!comment) throw httpError(404, 'Comment not found', 'COMMENT_NOT_FOUND');

  const owningOrganizationId = comment.task.project.organizationId;
  if (organizationId && organizationId !== owningOrganizationId) {
    throw httpError(403, 'Comment does not belong to the requested organization', 'TENANT_FORBIDDEN');
  }

  const membership = await tx.membership.findUnique({
    where: {
      userId_organizationId: {
        userId: actorId,
        organizationId: owningOrganizationId,
      },
    },
    select: { userId: true, organizationId: true, role: true },
  });

  if (!membership) {
    throw httpError(403, 'You do not have access to this organization', 'TENANT_FORBIDDEN');
  }

  return { comment, membership };
}

function selectComment() {
  return {
    id: true,
    taskId: true,
    authorId: true,
    content: true,
    editedAt: true,
    deletedAt: true,
    deletedById: true,
    createdAt: true,
    updatedAt: true,
    author: { select: { id: true, name: true } },
  };
}

function formatComment(comment) {
  if (!comment.deletedAt) return comment;
  return { ...comment, content: null };
}

export async function createComment(
  { taskId, projectId, actorId, organizationId, content },
  db = defaultPrisma,
) {
  return db.$transaction(async (tx) => {
    const { task } = await getAuthorizedTask(tx, {
      taskId, projectId, actorId, organizationId,
    });

    return tx.comment.create({
      data: { taskId: task.id, authorId: actorId, content },
      select: selectComment(),
    });
  });
}

export async function listComments(
  { taskId, projectId, actorId, organizationId, skip, take },
  db = defaultPrisma,
) {
  return db.$transaction(async (tx) => {
    const { task } = await getAuthorizedTask(tx, {
      taskId, projectId, actorId, organizationId,
    });

    const where = { taskId: task.id };
    const [comments, total] = await Promise.all([
      tx.comment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
        select: selectComment(),
      }),
      tx.comment.count({ where }),
    ]);

    return { items: comments.map(formatComment), total };
  });
}

export async function editComment(
  { commentId, actorId, organizationId, content },
  db = defaultPrisma,
) {
  return db.$transaction(async (tx) => {
    const { comment } = await getAuthorizedComment(tx, {
      commentId, actorId, organizationId,
    });

    if (comment.authorId !== actorId) {
      throw httpError(403, 'Only the comment author can edit this comment', 'FORBIDDEN');
    }

    const updated = await tx.comment.update({
      where: { id: comment.id },
      data: { content, editedAt: new Date() },
      select: selectComment(),
    });
    return updated;
  });
}

export async function deleteComment(
  { commentId, actorId, organizationId },
  db = defaultPrisma,
) {
  return db.$transaction(async (tx) => {
    const { comment, membership } = await getAuthorizedComment(tx, {
      commentId, actorId, organizationId,
    });

    const isAuthor = comment.authorId === actorId;
    const isModerator = MODERATOR_ROLES.has(String(membership.role || '').toUpperCase());
    if (!isAuthor && !isModerator) {
      throw httpError(403, 'Only the comment author or an organization admin can delete this comment', 'FORBIDDEN');
    }

    const deletedAt = new Date();
    const result = await tx.comment.updateMany({
      where: {
        id: comment.id,
        deletedAt: null,
        task: { is: { deletedAt: null } },
      },
      data: { deletedAt, deletedById: actorId },
    });

    if (result.count !== 1) {
      throw httpError(404, 'Comment not found', 'COMMENT_NOT_FOUND');
    }

    return {
      id: comment.id,
      deletedAt: deletedAt.toISOString(),
      deletedById: actorId,
    };
  });
}
