const SAFE_METADATA_FIELDS = ['taskTitle', 'projectName', 'oldStatus', 'newStatus', 'commentPreview'];

function safeMetadata(metadata = {}) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return {};
  return Object.fromEntries(
    SAFE_METADATA_FIELDS
      .filter((key) => typeof metadata[key] === 'string')
      .map((key) => [key, metadata[key].slice(0, 200)]),
  );
}

export function getActorName(actor) {
  if (!actor || actor.isActive === false || actor.deletedAt) {
    return 'Former or unavailable member';
  }
  return typeof actor.name === 'string' && actor.name.trim()
    ? actor.name.trim()
    : 'Former or unavailable member';
}

export function getActivitySummary(activity) {
  const metadata = safeMetadata(activity?.metadata);
  switch (activity?.action) {
    case 'TASK_CREATED':
      return 'created this task';
    case 'TASK_UPDATED':
      return 'updated this task';
    case 'TASK_ASSIGNED':
      return 'changed the task assignment';
    case 'TASK_COMMENTED':
      return metadata.commentPreview
        ? `commented: “${metadata.commentPreview}”`
        : 'added a comment';
    case 'TASK_STATUS_CHANGED':
      return metadata.oldStatus && metadata.newStatus
        ? `changed status from ${metadata.oldStatus} to ${metadata.newStatus}`
        : metadata.newStatus
          ? `changed status to ${metadata.newStatus}`
          : 'changed the task status';
    default:
      return 'updated this task';
  }
}

export function filterTaskActivities(activities = [], taskId) {
  return activities.filter(
    (event) => event.entityType === 'TASK' && event.entityId === taskId,
  );
}

export function hasMoreActivityPages(pagination, currentPage) {
  return currentPage < Number(pagination?.totalPages || currentPage);
}

export function sortActivities(activities = []) {
  return [...activities].sort((a, b) => {
    const timeDifference = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (Number.isFinite(timeDifference) && timeDifference !== 0) return timeDifference;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
}

export function formatActivityDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { label: 'Date unavailable', dateTime: undefined };
  return {
    label: new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date),
    dateTime: date.toISOString(),
  };
}
