import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/app-error.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_PATH = path.resolve(__dirname, '../../data/devflow-store.json');

export const DEFAULT_LABELS = [
  { name: 'Frontend', color: '#38bdf8' },
  { name: 'Backend', color: '#a78bfa' },
  { name: 'UI/UX', color: '#f472b6' },
  { name: 'Bug Fixes', color: '#f87171' },
  { name: 'Testing', color: '#34d399' },
  { name: 'Documentation', color: '#fbbf24' }
];

const STARTER_TASKS = [
  {
    title: 'Design task card label pills and filter bar',
    description: 'Display assigned task labels as compact, color-coded tags on task cards with filter support.',
    status: 'IN_PROGRESS',
    priority: 'HIGH',
    labelNames: ['Frontend', 'UI/UX']
  },
  {
    title: 'Add Prisma schema and REST endpoints for task labels',
    description: 'Support creating, updating, assigning, and removing labels for tasks in PostgreSQL.',
    status: 'DONE',
    priority: 'HIGH',
    labelNames: ['Backend', 'Testing']
  },
  {
    title: 'Document label API endpoints and usage',
    description: 'Add request/response examples and local setup notes for contributors.',
    status: 'TODO',
    priority: 'MEDIUM',
    labelNames: ['Documentation']
  }
];

function formatTask(task, labels) {
  return {
    id: task.id,
    projectId: task.projectId,
    title: task.title,
    description: task.description ?? null,
    status: task.status,
    priority: task.priority,
    dueDate: task.dueDate ? new Date(task.dueDate).toISOString() : null,
    creatorId: task.creatorId,
    assigneeId: task.assigneeId ?? null,
    createdAt: new Date(task.createdAt).toISOString(),
    updatedAt: new Date(task.updatedAt).toISOString(),
    labels: [...labels].sort((a, b) => a.name.localeCompare(b.name))
  };
}

function formatPrismaTask(task) {
  const labels = (task.taskLabels || []).map((entry) => ({
    id: entry.label.id,
    name: entry.label.name,
    color: entry.label.color
  }));
  return formatTask(task, labels);
}

function createEmptyStore() {
  return {
    users: [],
    organizations: [],
    memberships: [],
    projects: [],
    labels: [],
    tasks: [],
    taskLabels: []
  };
}

/**
 * Creates a workspace data-access repository backed by Prisma/PostgreSQL,
 * falling back to a local JSON store in development/test when PostgreSQL is unavailable.
 */
export function createWorkspaceRepository(options = {}) {
  const envStorePath = process.env.DEVFLOW_STORE_PATH;
  const storePath =
    options.filePath !== undefined ? options.filePath : envStorePath || DEFAULT_STORE_PATH;
  const allowFallback = options.allowFallback ?? process.env.NODE_ENV !== 'production';
  let backendPromise = null;
  let localState = null;

  function loadLocalState() {
    if (localState) return localState;
    if (storePath && fs.existsSync(storePath)) {
      const raw = fs.readFileSync(storePath, 'utf8');
      localState = JSON.parse(raw);
      return localState;
    }
    localState = createEmptyStore();
    return localState;
  }

  function saveLocalState(state) {
    localState = state;
    if (!storePath) return;
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    fs.writeFileSync(storePath, JSON.stringify(state, null, 2), 'utf8');
  }

  async function resolveBackend() {
    if (options.usePrisma === false) return 'local';
    if (!backendPromise) {
      backendPromise = (async () => {
        try {
          await prisma.$queryRaw`SELECT 1`;
          return 'prisma';
        } catch (err) {
          if (!allowFallback) throw err;
          if (process.env.NODE_ENV !== 'test') {
            console.warn(
              `[DevFlow] PostgreSQL unavailable (${err.code || err.message}); using local JSON store at ${storePath || 'memory'}`
            );
          }
          return 'local';
        }
      })();
    }
    return backendPromise;
  }

  async function seedLocalWorkspace() {
    const state = loadLocalState();
    if (state.projects.length > 0) {
      return { project: state.projects[0], user: state.users[0] };
    }
    const now = new Date().toISOString();
    const user = {
      id: crypto.randomUUID(),
      name: 'DevFlow Team',
      email: 'team@devflow.local',
      passwordHash: 'seeded-placeholder',
      createdAt: now,
      updatedAt: now
    };
    const org = {
      id: crypto.randomUUID(),
      name: 'DevFlow Workspace',
      slug: 'devflow-workspace',
      createdAt: now
    };
    const membership = {
      id: crypto.randomUUID(),
      userId: user.id,
      organizationId: org.id,
      role: 'ADMIN'
    };
    const project = {
      id: crypto.randomUUID(),
      organizationId: org.id,
      name: 'DevFlow Platform',
      description: 'Default workspace project for tracking tasks and labels',
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now
    };

    const labels = DEFAULT_LABELS.map((preset) => ({
      id: crypto.randomUUID(),
      projectId: project.id,
      name: preset.name,
      color: preset.color,
      createdAt: now,
      updatedAt: now
    }));
    const labelByName = new Map(labels.map((l) => [l.name, l]));

    const tasks = [];
    const taskLabels = [];
    for (const starter of STARTER_TASKS) {
      const taskId = crypto.randomUUID();
      tasks.push({
        id: taskId,
        projectId: project.id,
        title: starter.title,
        description: starter.description,
        status: starter.status,
        priority: starter.priority,
        dueDate: null,
        creatorId: user.id,
        assigneeId: null,
        createdAt: now,
        updatedAt: now
      });
      for (const labelName of starter.labelNames) {
        const label = labelByName.get(labelName);
        if (label) {
          taskLabels.push({ taskId, labelId: label.id, assignedAt: now });
        }
      }
    }

    state.users.push(user);
    state.organizations.push(org);
    state.memberships.push(membership);
    state.projects.push(project);
    state.labels.push(...labels);
    state.tasks.push(...tasks);
    state.taskLabels.push(...taskLabels);
    saveLocalState(state);
    return { project, user };
  }

  async function seedPrismaWorkspace() {
    let project = await prisma.project.findFirst({ orderBy: { createdAt: 'asc' } });
    let user = await prisma.user.findFirst({ orderBy: { createdAt: 'asc' } });

    if (!user) {
      user = await prisma.user.create({
        data: {
          name: 'DevFlow Team',
          email: 'team@devflow.local',
          passwordHash: 'seeded-placeholder'
        }
      });
    }

    if (!project) {
      const org =
        (await prisma.organization.findFirst({ where: { slug: 'devflow-workspace' } })) ||
        (await prisma.organization.create({
          data: {
            name: 'DevFlow Workspace',
            slug: 'devflow-workspace'
          }
        }));

      await prisma.membership.upsert({
        where: { userId_organizationId: { userId: user.id, organizationId: org.id } },
        update: {},
        create: { userId: user.id, organizationId: org.id, role: 'ADMIN' }
      });

      project = await prisma.project.create({
        data: {
          organizationId: org.id,
          name: 'DevFlow Platform',
          description: 'Default workspace project for tracking tasks and labels'
        }
      });
    }

    const existingLabels = await prisma.label.count({ where: { projectId: project.id } });
    if (existingLabels === 0) {
      await prisma.label.createMany({
        data: DEFAULT_LABELS.map((preset) => ({
          projectId: project.id,
          name: preset.name,
          color: preset.color
        })),
        skipDuplicates: true
      });
    }

    const existingTasks = await prisma.task.count({ where: { projectId: project.id } });
    if (existingTasks === 0) {
      const labels = await prisma.label.findMany({ where: { projectId: project.id } });
      const labelByName = new Map(labels.map((l) => [l.name, l]));
      for (const starter of STARTER_TASKS) {
        await prisma.task.create({
          data: {
            projectId: project.id,
            title: starter.title,
            description: starter.description,
            status: starter.status,
            priority: starter.priority,
            creatorId: user.id,
            taskLabels: {
              create: starter.labelNames
                .map((name) => labelByName.get(name))
                .filter(Boolean)
                .map((label) => ({ labelId: label.id }))
            }
          }
        });
      }
    }

    return { project, user };
  }

  function hydrateLocalTask(state, task) {
    const labelMap = new Map(state.labels.map((l) => [l.id, l]));
    const assigned = state.taskLabels
      .filter((tl) => tl.taskId === task.id)
      .map((tl) => labelMap.get(tl.labelId))
      .filter(Boolean)
      .map((l) => ({ id: l.id, name: l.name, color: l.color }));
    return formatTask(task, assigned);
  }

  return {
    async ensureProject(projectId) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        if (!projectId) return seedLocalWorkspace();
        const state = loadLocalState();
        const project = state.projects.find((p) => p.id === projectId);
        if (!project) throw new AppError(404, 'Project not found');
        const user = state.users[0] || (await seedLocalWorkspace()).user;
        return { project, user };
      }

      if (!projectId) return seedPrismaWorkspace();
      const project = await prisma.project.findUnique({ where: { id: projectId } });
      if (!project) throw new AppError(404, 'Project not found');
      const user = (await prisma.user.findFirst()) || (await seedPrismaWorkspace()).user;
      return { project, user };
    },

    async listLabels(projectId) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const counts = new Map();
        for (const tl of state.taskLabels) {
          counts.set(tl.labelId, (counts.get(tl.labelId) || 0) + 1);
        }
        return state.labels
          .filter((l) => l.projectId === projectId)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((l) => ({ ...l, taskCount: counts.get(l.id) || 0 }));
      }

      const rows = await prisma.label.findMany({
        where: { projectId },
        orderBy: { name: 'asc' },
        include: { _count: { select: { taskLabels: true } } }
      });
      return rows.map((row) => ({
        id: row.id,
        projectId: row.projectId,
        name: row.name,
        color: row.color,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        taskCount: row._count.taskLabels
      }));
    },

    async findLabelById(id) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const label = state.labels.find((l) => l.id === id);
        if (!label) return null;
        const taskCount = state.taskLabels.filter((tl) => tl.labelId === id).length;
        return { ...label, taskCount };
      }

      const row = await prisma.label.findUnique({
        where: { id },
        include: { _count: { select: { taskLabels: true } } }
      });
      if (!row) return null;
      return {
        id: row.id,
        projectId: row.projectId,
        name: row.name,
        color: row.color,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        taskCount: row._count.taskLabels
      };
    },

    async findLabelByName(projectId, name) {
      const backend = await resolveBackend();
      const target = name.trim().toLowerCase();
      if (backend === 'local') {
        const state = loadLocalState();
        return state.labels.find((l) => l.projectId === projectId && l.name.toLowerCase() === target) || null;
      }

      return prisma.label.findFirst({
        where: { projectId, name: { equals: name.trim(), mode: 'insensitive' } }
      });
    },

    async findLabelsByIds(projectId, ids) {
      if (ids.length === 0) return [];
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const idSet = new Set(ids);
        return state.labels.filter((l) => l.projectId === projectId && idSet.has(l.id));
      }

      return prisma.label.findMany({
        where: { projectId, id: { in: ids } }
      });
    },

    async createLabel({ projectId, name, color }) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const now = new Date().toISOString();
        const label = {
          id: crypto.randomUUID(),
          projectId,
          name,
          color,
          createdAt: now,
          updatedAt: now
        };
        state.labels.push(label);
        saveLocalState(state);
        return { ...label, taskCount: 0 };
      }

      const row = await prisma.label.create({
        data: { projectId, name, color }
      });
      return {
        id: row.id,
        projectId: row.projectId,
        name: row.name,
        color: row.color,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        taskCount: 0
      };
    },

    async updateLabel(id, data) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const label = state.labels.find((l) => l.id === id);
        if (!label) return null;
        if (data.name !== undefined) label.name = data.name;
        if (data.color !== undefined) label.color = data.color;
        label.updatedAt = new Date().toISOString();
        saveLocalState(state);
        const taskCount = state.taskLabels.filter((tl) => tl.labelId === id).length;
        return { ...label, taskCount };
      }

      const row = await prisma.label.update({
        where: { id },
        data,
        include: { _count: { select: { taskLabels: true } } }
      });
      return {
        id: row.id,
        projectId: row.projectId,
        name: row.name,
        color: row.color,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        taskCount: row._count.taskLabels
      };
    },

    async deleteLabel(id) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        state.labels = state.labels.filter((l) => l.id !== id);
        state.taskLabels = state.taskLabels.filter((tl) => tl.labelId !== id);
        saveLocalState(state);
        return;
      }
      await prisma.label.delete({ where: { id } });
    },

    async listTasks({ projectId, status, priority, labelId, search, page, limit }) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const query = search ? search.toLowerCase() : '';
        const taskIdsForLabel = labelId
          ? new Set(state.taskLabels.filter((tl) => tl.labelId === labelId).map((tl) => tl.taskId))
          : null;

        const filtered = state.tasks
          .filter((t) => {
            if (t.projectId !== projectId) return false;
            if (status && t.status !== status) return false;
            if (priority && t.priority !== priority) return false;
            if (taskIdsForLabel && !taskIdsForLabel.has(t.id)) return false;
            if (query) {
              const hay = `${t.title} ${t.description || ''}`.toLowerCase();
              if (!hay.includes(query)) return false;
            }
            return true;
          })
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

        const total = filtered.length;
        const start = (page - 1) * limit;
        const items = filtered.slice(start, start + limit).map((t) => hydrateLocalTask(state, t));
        return { items, total, page, limit };
      }

      const where = {
        projectId,
        ...(status ? { status } : {}),
        ...(priority ? { priority } : {}),
        ...(labelId ? { taskLabels: { some: { labelId } } } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } }
              ]
            }
          : {})
      };

      const [total, rows] = await prisma.$transaction([
        prisma.task.count({ where }),
        prisma.task.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
          include: { taskLabels: { include: { label: true } } }
        })
      ]);

      return {
        items: rows.map(formatPrismaTask),
        total,
        page,
        limit
      };
    },

    async findTaskById(id) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const task = state.tasks.find((t) => t.id === id);
        return task ? hydrateLocalTask(state, task) : null;
      }

      const row = await prisma.task.findUnique({
        where: { id },
        include: { taskLabels: { include: { label: true } } }
      });
      return row ? formatPrismaTask(row) : null;
    },

    async createTask({ projectId, title, description, status, priority, dueDate, creatorId, labelIds }) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const now = new Date().toISOString();
        const task = {
          id: crypto.randomUUID(),
          projectId,
          title,
          description: description ?? null,
          status,
          priority,
          dueDate: dueDate ? new Date(dueDate).toISOString() : null,
          creatorId,
          assigneeId: null,
          createdAt: now,
          updatedAt: now
        };
        state.tasks.push(task);
        for (const labelId of labelIds) {
          state.taskLabels.push({ taskId: task.id, labelId, assignedAt: now });
        }
        saveLocalState(state);
        return hydrateLocalTask(state, task);
      }

      const row = await prisma.task.create({
        data: {
          projectId,
          title,
          description: description ?? null,
          status,
          priority,
          dueDate: dueDate ? new Date(dueDate) : null,
          creatorId,
          taskLabels: {
            create: labelIds.map((labelId) => ({ labelId }))
          }
        },
        include: { taskLabels: { include: { label: true } } }
      });
      return formatPrismaTask(row);
    },

    async updateTask(id, { title, description, status, priority, dueDate, labelIds }) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const task = state.tasks.find((t) => t.id === id);
        if (!task) return null;
        const now = new Date().toISOString();
        if (title !== undefined) task.title = title;
        if (description !== undefined) task.description = description;
        if (status !== undefined) task.status = status;
        if (priority !== undefined) task.priority = priority;
        if (dueDate !== undefined) task.dueDate = dueDate ? new Date(dueDate).toISOString() : null;
        task.updatedAt = now;

        if (labelIds !== undefined) {
          state.taskLabels = state.taskLabels.filter((tl) => tl.taskId !== id);
          for (const labelId of labelIds) {
            state.taskLabels.push({ taskId: id, labelId, assignedAt: now });
          }
        }
        saveLocalState(state);
        return hydrateLocalTask(state, task);
      }

      const row = await prisma.$transaction(async (tx) => {
        if (labelIds !== undefined) {
          await tx.taskLabel.deleteMany({ where: { taskId: id } });
          if (labelIds.length > 0) {
            await tx.taskLabel.createMany({
              data: labelIds.map((labelId) => ({ taskId: id, labelId })),
              skipDuplicates: true
            });
          }
        }
        return tx.task.update({
          where: { id },
          data: {
            ...(title !== undefined ? { title } : {}),
            ...(description !== undefined ? { description } : {}),
            ...(status !== undefined ? { status } : {}),
            ...(priority !== undefined ? { priority } : {}),
            ...(dueDate !== undefined ? { dueDate: dueDate ? new Date(dueDate) : null } : {})
          },
          include: { taskLabels: { include: { label: true } } }
        });
      });
      return formatPrismaTask(row);
    },

    async setTaskLabels(taskId, labelIds) {
      return this.updateTask(taskId, { labelIds });
    },

    async addTaskLabels(taskId, labelIds) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const task = state.tasks.find((t) => t.id === taskId);
        if (!task) return null;
        const now = new Date().toISOString();
        const existing = new Set(
          state.taskLabels.filter((tl) => tl.taskId === taskId).map((tl) => tl.labelId)
        );
        for (const labelId of labelIds) {
          if (!existing.has(labelId)) {
            state.taskLabels.push({ taskId, labelId, assignedAt: now });
            existing.add(labelId);
          }
        }
        task.updatedAt = now;
        saveLocalState(state);
        return hydrateLocalTask(state, task);
      }

      await prisma.taskLabel.createMany({
        data: labelIds.map((labelId) => ({ taskId, labelId })),
        skipDuplicates: true
      });
      return this.findTaskById(taskId);
    },

    async removeTaskLabel(taskId, labelId) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        const task = state.tasks.find((t) => t.id === taskId);
        if (!task) return null;
        state.taskLabels = state.taskLabels.filter(
          (tl) => !(tl.taskId === taskId && tl.labelId === labelId)
        );
        task.updatedAt = new Date().toISOString();
        saveLocalState(state);
        return hydrateLocalTask(state, task);
      }

      await prisma.taskLabel.deleteMany({ where: { taskId, labelId } });
      return this.findTaskById(taskId);
    },

    async deleteTask(id) {
      const backend = await resolveBackend();
      if (backend === 'local') {
        const state = loadLocalState();
        state.tasks = state.tasks.filter((t) => t.id !== id);
        state.taskLabels = state.taskLabels.filter((tl) => tl.taskId !== id);
        saveLocalState(state);
        return;
      }
      await prisma.task.delete({ where: { id } });
    }
  };
}

export const workspaceRepository = createWorkspaceRepository();
