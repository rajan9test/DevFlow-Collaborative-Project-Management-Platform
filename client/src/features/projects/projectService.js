import { ApiError, apiRequest } from '../../lib/api.js';
import { formatDateOnly, parseDateOnly } from '../../utils/dateTime.js';

export const TASK_STATUSES = [
  { id: 'todo', label: 'To do' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'done', label: 'Done' }
];

const EXTRA_TASK_STATUSES = [
  { id: 'in-review', label: 'In review' },
  { id: 'blocked', label: 'Blocked' }
];

export const API_TASK_STATUS_OPTIONS = [
  { value: 'TODO', label: 'To do' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'IN_REVIEW', label: 'In review' },
  { value: 'BLOCKED', label: 'Blocked' },
  { value: 'DONE', label: 'Done' }
];

export const ALLOWED_STATUS_TRANSITIONS = {
  TODO: ['IN_PROGRESS', 'BLOCKED'],
  IN_PROGRESS: ['TODO', 'IN_REVIEW', 'BLOCKED', 'DONE'],
  IN_REVIEW: ['IN_PROGRESS', 'BLOCKED', 'DONE'],
  BLOCKED: ['TODO', 'IN_PROGRESS'],
  DONE: ['IN_PROGRESS', 'IN_REVIEW']
};

const taskStatusLabels = new Set([...TASK_STATUSES, ...EXTRA_TASK_STATUSES].map(({ label }) => label));
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
const API_TASK_STATUSES = new Map([
  ['TODO', 'To do'],
  ['IN_PROGRESS', 'In progress'],
  ['IN_REVIEW', 'In review'],
  ['DONE', 'Done'],
  ['BLOCKED', 'Blocked']
]);

function assertDateOnly(value, label) {
  if (value == null) return;
  if (typeof value !== 'string' || !isoDatePattern.test(value)) {
    throw new TypeError(`${label} must be a YYYY-MM-DD date.`);
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new TypeError(`${label} is not a valid date.`);
  }
}

export function validateProject(project) {
  if (!project || typeof project !== 'object' || Array.isArray(project)) {
    throw new TypeError('Project data must be an object.');
  }
  if (typeof project.id !== 'string' || !project.id.trim() || typeof project.name !== 'string' || !project.name.trim()) {
    throw new TypeError('Project data requires an ID and name.');
  }
  if (!Array.isArray(project.tasks) || (!Array.isArray(project.milestones) && project.milestones !== null)) {
    throw new TypeError('Project tasks must be an array and milestones must be an array or null.');
  }
  if (!project.organization || typeof project.organization.id !== 'string' || typeof project.organization.name !== 'string') {
    throw new TypeError('Project data requires its organization.');
  }
  assertDateOnly(project.dueDate, `Project "${project.id}" due date`);
  const taskIds = new Set();
  for (const task of project.tasks) {
    if (!task || typeof task.id !== 'string' || !task.id.trim() || taskIds.has(task.id)) {
      throw new TypeError(`Project "${project.id}" contains an invalid or duplicate task ID.`);
    }
    if (typeof task.title !== 'string' || !task.title.trim() || !taskStatusLabels.has(task.status)) {
      throw new TypeError(`Task "${task.id}" requires a title and supported status.`);
    }
    assertDateOnly(task.dueDate, `Task "${task.id}" due date`);
    taskIds.add(task.id);
  }

  const milestoneIds = new Set();
  const milestoneTaskIds = new Set();
  for (const milestone of project.milestones ?? []) {
    if (!milestone || typeof milestone.id !== 'string' || !milestone.id.trim() || milestoneIds.has(milestone.id)) {
      throw new TypeError(`Project "${project.id}" contains an invalid or duplicate milestone ID.`);
    }
    if (typeof milestone.name !== 'string' || !milestone.name.trim() || !Array.isArray(milestone.taskIds)) {
      throw new TypeError(`Milestone "${milestone.id}" requires a name and task ID list.`);
    }
    assertDateOnly(milestone.dueDate, `Milestone "${milestone.id}" due date`);

    const linkedTaskIds = new Set();
    for (const taskId of milestone.taskIds) {
      if (!taskIds.has(taskId) || linkedTaskIds.has(taskId) || milestoneTaskIds.has(taskId)) {
        throw new TypeError(`Milestone "${milestone.id}" references an unknown or already-linked task.`);
      }
      linkedTaskIds.add(taskId);
      milestoneTaskIds.add(taskId);
    }
    milestoneIds.add(milestone.id);
  }

  return { ...project, description: typeof project.description === 'string' ? project.description : '' };
}

function getApiData(response, key) {
  if (
    response?.success !== true ||
    !response.data ||
    typeof response.data !== 'object' ||
    Array.isArray(response.data) ||
    !(key in response.data)
  ) {
    throw new TypeError(`The project API response is missing "${key}".`);
  }
  return response.data[key];
}

function getTaskPage(response, page) {
  const items = getApiData(response, 'items');
  const pagination = response.data.pagination;
  if (
    !Array.isArray(items) ||
    !pagination ||
    pagination.page !== page ||
    !Number.isInteger(pagination.totalPages) ||
    pagination.totalPages < 0 ||
    typeof pagination.hasNextPage !== 'boolean' ||
    (pagination.hasNextPage && (page >= pagination.totalPages || items.length === 0))
  ) {
    throw new TypeError('The project task API returned invalid pagination data.');
  }
  return { items, hasNextPage: pagination.hasNextPage };
}

function toDateOnly(value, label) {
  if (value == null) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError(`${label} is not a valid date.`);
  return date.toISOString().slice(0, 10);
}

function formatApiEnum(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
  return value.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getInitials(name) {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1
    ? `${parts[0][0]}${parts.at(-1)[0]}`.toUpperCase()
    : parts[0].slice(0, 2).toUpperCase();
}

function mapApiTask(task) {
  if (!task || typeof task !== 'object' || Array.isArray(task)) {
    throw new TypeError('Task data must be an object.');
  }
  const status = API_TASK_STATUSES.get(task.status);
  if (!status) throw new TypeError(`Task "${task.id}" has an unsupported status.`);
  if (
    task.assignee != null &&
    (typeof task.assignee !== 'object' || typeof task.assignee.name !== 'string' || !task.assignee.name.trim())
  ) {
    throw new TypeError(`Task "${task.id}" has invalid assignee data.`);
  }
  const assignee = typeof task.assignee?.name === 'string' ? task.assignee.name : null;

  return {
    id: task.id,
    title: task.title,
    description: typeof task.description === 'string' ? task.description : '',
    status,
    apiStatus: task.status,
    priority: task.priority ? formatApiEnum(task.priority, `Task "${task.id}" priority`) : null,
    dueDate: toDateOnly(task.dueDate, `Task "${task.id}" due date`),
    assignee,
    assigneeId: task.assigneeId ?? task.assignee?.id ?? null,
    creatorId: task.creatorId ?? null,
    initials: assignee ? getInitials(assignee) : null
  };
}

export async function getProjectById(projectId, { signal } = {}) {
  if (signal?.aborted) throw new DOMException('The request was aborted.', 'AbortError');
  if (typeof projectId !== 'string' || !projectId.trim()) {
    throw new TypeError('A project ID is required.');
  }

  const encodedProjectId = encodeURIComponent(projectId);
  try {
    const projectResponse = await apiRequest(`/projects/${encodedProjectId}`, { signal });
    const project = getApiData(projectResponse, 'project');
    const tasks = [];
    let page = 1;
    let hasNextPage = true;
    while (hasNextPage) {
      const tasksResponse = await apiRequest(
        `/projects/${encodedProjectId}/tasks?page=${page}&limit=100`,
        { signal },
      );
      const taskPage = getTaskPage(tasksResponse, page);
      tasks.push(...taskPage.items);
      hasNextPage = taskPage.hasNextPage;
      page += 1;
    }

    return validateProject({
      ...project,
      status: formatApiEnum(project.status, 'Project status'),
      tasks: tasks.map(mapApiTask),
      milestones: null
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404 && error.code === 'PROJECT_NOT_FOUND') {
      return null;
    }
    throw error;
  }
}

export function getTaskStats(tasks, now = new Date()) {
  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const statusCounts = Object.fromEntries(API_TASK_STATUS_OPTIONS.map(({ value }) => [
    value.toLowerCase().replace(/_/g, '-'),
    0
  ]));

  let overdue = 0;
  for (const task of safeTasks) {
    const apiStatus = task.apiStatus
      || API_TASK_STATUS_OPTIONS.find(({ label }) => label === task.status)?.value;
    const statusKey = apiStatus?.toLowerCase().replace(/_/g, '-');
    if (statusKey && statusKey in statusCounts) statusCounts[statusKey] += 1;
    if (isTaskOverdue(task, now)) overdue += 1;
  }

  const completed = statusCounts.done;
  return {
    total: safeTasks.length,
    completed,
    inProgress: statusCounts['in-progress'],
    todo: statusCounts.todo,
    statusCounts,
    overdue,
    progress: safeTasks.length ? Math.round((completed / safeTasks.length) * 100) : 0
  };
}

export function getMilestoneStats(milestone, tasks) {
  const tasksById = new Map((Array.isArray(tasks) ? tasks : []).map((task) => [task.id, task]));
  const milestoneTasks = (Array.isArray(milestone?.taskIds) ? milestone.taskIds : [])
    .map((taskId) => tasksById.get(taskId))
    .filter(Boolean);
  const completed = milestoneTasks.filter((task) => task.status === 'Done').length;
  const started = milestoneTasks.some((task) => task.status !== 'To do');

  return {
    total: milestoneTasks.length,
    completed,
    progress: milestoneTasks.length ? Math.round((completed / milestoneTasks.length) * 100) : 0,
    status: milestoneTasks.length > 0 && completed === milestoneTasks.length
      ? 'Complete'
      : started ? 'In progress' : 'Upcoming'
  };
}

export function getBoardColumns(tasks) {
  const safeTasks = Array.isArray(tasks) ? tasks : [];
  return API_TASK_STATUS_OPTIONS.map(({ value, label }) => ({
    id: value,
    label,
    tasks: safeTasks.filter((task) => (
      (task.apiStatus || API_TASK_STATUS_OPTIONS.find((option) => option.label === task.status)?.value) === value
    ))
  }));
}

export async function createProjectTask(projectId, body) {
  const response = await apiRequest(`/projects/${encodeURIComponent(projectId)}/tasks`, {
    method: 'POST',
    body
  });
  return response?.data?.task ?? null;
}

export async function updateTaskStatus(taskId, status) {
  const response = await apiRequest(`/tasks/${encodeURIComponent(taskId)}/status`, {
    method: 'PATCH',
    body: { status }
  });
  return response?.data?.task ?? null;
}

export async function assignTaskMember(taskId, assigneeId) {
  const response = await apiRequest(`/tasks/${encodeURIComponent(taskId)}/assignee`, {
    method: 'PATCH',
    body: { assigneeId: assigneeId || null }
  });
  return response?.data ?? null;
}

export async function deleteProjectTask(taskId) {
  const response = await apiRequest(`/tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE'
  });
  return response?.data ?? null;
}

export async function getOrganizationMembers(organizationId) {
  const response = await apiRequest(`/organizations/${encodeURIComponent(organizationId)}/members`);
  return Array.isArray(response?.data?.items) ? response.data.items : [];
}

export async function getCurrentUser() {
  const response = await apiRequest('/auth/me');
  return response?.data?.user ?? null;
}

export function isTaskOverdue(task, now = new Date()) {
  if (!task?.dueDate || task.status === 'Done') return false;
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('-');
  return task.dueDate < today;
}

export function getUpcomingTasks(tasks, limit = 3, now = new Date()) {
  const safeTasks = Array.isArray(tasks) ? tasks : [];
  return safeTasks
    .filter((task) => task.status !== 'Done')
    .slice()
    .sort((left, right) => {
      const overdueOrder = Number(isTaskOverdue(right, now)) - Number(isTaskOverdue(left, now));
      if (overdueOrder !== 0) return overdueOrder;
      return (left.dueDate || '9999-12-31').localeCompare(right.dueDate || '9999-12-31');
    })
    .slice(0, limit);
}

export function formatProjectDate(value, preferences) {
  if (!value) return null;
  if (preferences) {
    const formatted = formatDateOnly(value, preferences);
    if (formatted) return formatted;
  }
  const parsed = parseDateOnly(value);
  if (parsed) {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)));
  }
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
    .format(new Date(year, month - 1, day));
}
