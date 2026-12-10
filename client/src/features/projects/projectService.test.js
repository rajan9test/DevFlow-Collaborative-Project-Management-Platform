import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getBoardColumns,
  getMilestoneStats,
  getProjectById,
  getTaskStats,
  getUpcomingTasks,
  isTaskOverdue,
  validateProject
} from './projectService.js';

const today = new Date(2026, 11, 10, 12);
const projectId = '11111111-1111-4111-8111-111111111111';

function project(overrides = {}) {
  return {
    id: projectId,
    name: 'Project A',
    status: 'Active',
    organization: { id: 'org-1', name: 'Workspace A' },
    tasks: [],
    milestones: null,
    ...overrides
  };
}

function task(id, status, dueDate = null) {
  return { id, title: `Task ${id}`, status, dueDate };
}

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.localStorage?.removeItem('devflow_token');
});

describe('project API service', () => {
  it('loads project and tasks from the authenticated APIs and maps server fields', async () => {
    globalThis.localStorage.setItem('devflow_token', 'user-token');
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({
        success: true,
        data: {
          project: {
            ...project(),
            status: 'ACTIVE',
            description: 'Project description'
          }
        }
      }))
      .mockResolvedValueOnce(response({
        success: true,
        data: {
          items: [
            {
              id: 'task-1',
              title: 'Ship API',
              status: 'IN_PROGRESS',
              priority: 'HIGH',
              dueDate: '2026-12-10T00:00:00.000Z',
              assignee: { name: 'Alex Parker' }
            }
          ],
          pagination: { page: 1, totalPages: 2, hasNextPage: true }
        }
      }))
      .mockResolvedValueOnce(response({
        success: true,
        data: {
          items: [{
            id: 'task-2',
            title: 'Review release notes',
            status: 'TODO',
            priority: 'LOW',
            dueDate: null,
            assignee: null
          }],
          pagination: { page: 2, totalPages: 2, hasNextPage: false }
        }
      }));
    vi.stubGlobal('fetch', fetch);

    const loaded = await getProjectById(projectId);

    expect(loaded).toMatchObject({
      id: projectId,
      description: 'Project description',
      status: 'Active',
      organization: { name: 'Workspace A' },
      milestones: null,
      tasks: [
        {
          id: 'task-1',
          status: 'In progress',
          priority: 'High',
          dueDate: '2026-12-10',
          assignee: 'Alex Parker',
          initials: 'AP'
        },
        {
          id: 'task-2',
          status: 'To do',
          priority: 'Low',
          dueDate: undefined,
          assignee: null,
          initials: null
        }
      ]
    });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer user-token');
    expect(fetch.mock.calls[0][0]).toBe(`/api/v1/projects/${projectId}`);
    expect(fetch.mock.calls[1][0]).toBe(`/api/v1/projects/${projectId}/tasks?page=1&limit=100`);
    expect(fetch.mock.calls[2][0]).toBe(`/api/v1/projects/${projectId}/tasks?page=2&limit=100`);
  });

  it('distinguishes an inaccessible or missing project from an API failure', async () => {
    const fetch = vi.fn().mockResolvedValue(response({
      success: false,
      code: 'PROJECT_NOT_FOUND',
      message: 'Project not found'
    }, 404));
    vi.stubGlobal('fetch', fetch);

    await expect(getProjectById(projectId)).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('propagates actual project/task API failures', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ success: true, data: { project: project() } }))
      .mockResolvedValueOnce(response({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        message: 'Task service unavailable'
      }, 503));
    vi.stubGlobal('fetch', fetch);

    await expect(getProjectById(projectId)).rejects.toMatchObject({
      name: 'ApiError',
      status: 503,
      message: 'Task service unavailable'
    });
  });

  it('rejects malformed project collections and milestone task references', () => {
    expect(() => validateProject(project({ tasks: [] }))).not.toThrow();
    expect(() => validateProject(project({ milestones: [{ id: 'milestone-1', name: 'Release', taskIds: ['missing'] }] })))
      .toThrow(/unknown or already-linked task/);
  });
});

describe('project summaries', () => {
  it('derives task statistics and board columns from server task statuses', () => {
    const tasks = [
      task('todo-1', 'To do', '2026-12-09'),
      task('progress-1', 'In progress'),
      task('done-1', 'Done', '2026-12-01')
    ];

    expect(getTaskStats(tasks, today)).toMatchObject({
      total: 3,
      completed: 1,
      inProgress: 1,
      todo: 1,
      progress: 33,
      overdue: 1
    });
    expect(getBoardColumns(tasks).map(({ label, tasks: columnTasks }) => [label, columnTasks.length])).toEqual([
      ['To do', 1],
      ['In progress', 1],
      ['In review', 0],
      ['Blocked', 0],
      ['Done', 1]
    ]);
  });

  it('maps IN_REVIEW and BLOCKED statuses without breaking default board columns', () => {
    const tasks = [
      task('review-1', 'In review'),
      task('blocked-1', 'Blocked')
    ];
    expect(getBoardColumns(tasks).map(({ label, tasks: columnTasks }) => [label, columnTasks.length])).toEqual([
      ['To do', 0],
      ['In progress', 0],
      ['In review', 1],
      ['Blocked', 1],
      ['Done', 0]
    ]);
  });

  it('reports zero progress for an empty task list', () => {
    expect(getTaskStats([], today)).toMatchObject({ total: 0, progress: 0, overdue: 0 });
  });

  it('computes milestone summaries only for milestones actually supplied', () => {
    const stats = getMilestoneStats({ taskIds: ['done-1', 'todo-1'] }, [
      task('done-1', 'Done'),
      task('todo-1', 'To do')
    ]);

    expect(stats).toEqual({ total: 2, completed: 1, progress: 50, status: 'In progress' });
  });

  it('does not count completed tasks or tasks due today as overdue', () => {
    expect(isTaskOverdue(task('done', 'Done', '2026-12-01'), today)).toBe(false);
    expect(isTaskOverdue(task('today', 'To do', '2026-12-10'), today)).toBe(false);
    expect(isTaskOverdue(task('past', 'To do', '2026-12-09'), today)).toBe(true);
  });

  it('orders overdue tasks first without mutating the server response', () => {
    const tasks = [task('future', 'To do', '2026-12-11'), task('past', 'To do', '2026-12-09')];
    const originalOrder = tasks.map(({ id }) => id);

    expect(getUpcomingTasks(tasks, 2, today).map(({ id }) => id)).toEqual(['past', 'future']);
    expect(tasks.map(({ id }) => id)).toEqual(originalOrder);
  });
});
