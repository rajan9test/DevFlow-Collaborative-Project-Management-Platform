/**
 * A tiny in-memory stand-in for the subset of the Prisma client used by the
 * account-deactivation feature. It is NOT a general Prisma emulator.
 *
 * $transaction(fn, options) snapshots all data and restores it if fn throws, so tests
 * can verify the all-or-nothing behaviour. `failOn` makes a named operation throw.
 */
export function createFakeDb(seed = {}) {
  const state = {
    users: [],
    organizations: [],
    memberships: [],
    projects: [],
    tasks: [],
    ...structuredClone(seed),
  };
  const db = { state, failOn: null };

  const maybeFail = (op) => {
    if (db.failOn === op) throw new Error(`Simulated failure in ${op}`);
  };

  function matches(record, where = {}) {
    for (const [key, cond] of Object.entries(where)) {
      if (key === 'project') {
        const project = state.projects.find((p) => p.id === record.projectId);
        if (!project || !matches(project, cond)) return false;
        continue;
      }
      const value = record[key];
      if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
        if ('not' in cond && value === cond.not) return false;
        if ('in' in cond && !cond.in.includes(value)) return false;
      } else if (value !== cond) {
        return false;
      }
    }
    return true;
  }

  function pick(record, select, relations = {}) {
    if (!select) return { ...record };
    const out = {};
    for (const [key, sub] of Object.entries(select)) {
      if (relations[key]) out[key] = pick(relations[key](record), sub.select);
      else if (sub) out[key] = record[key];
    }
    return out;
  }

  const membershipRelations = {
    organization: (m) => state.organizations.find((o) => o.id === m.organizationId),
  };

  db.user = {
    async findUnique({ where, select }) {
      maybeFail('user.findUnique');
      const user = state.users.find((u) => u.id === where.id);
      return user ? pick(user, select) : null;
    },
    async updateMany({ where, data }) {
      maybeFail('user.updateMany');
      const rows = state.users.filter((u) => matches(u, where));
      rows.forEach((u) => Object.assign(u, data));
      return { count: rows.length };
    },
  };

  db.membership = {
    async findMany({ where, select }) {
      maybeFail('membership.findMany');
      return state.memberships
        .filter((m) => matches(m, where))
        .map((m) => pick(m, select, membershipRelations));
    },
    async count({ where }) {
      maybeFail('membership.count');
      return state.memberships.filter((m) => matches(m, where)).length;
    },
    async deleteMany({ where }) {
      maybeFail('membership.deleteMany');
      const before = state.memberships.length;
      state.memberships = state.memberships.filter((m) => !matches(m, where));
      return { count: before - state.memberships.length };
    },
  };

  db.task = {
    async updateMany({ where, data }) {
      maybeFail('task.updateMany');
      const rows = state.tasks.filter((t) => matches(t, where));
      rows.forEach((t) => Object.assign(t, data));
      return { count: rows.length };
    },
  };

  // Records every $transaction call's options; `conflictsToSimulate` makes the next N
  // transactions fail like a PostgreSQL serialization failure (Prisma code P2034).
  db.transactionCalls = [];
  db.conflictsToSimulate = 0;

  db.$transaction = async (fn, options) => {
    db.transactionCalls.push(options);
    if (db.conflictsToSimulate > 0) {
      db.conflictsToSimulate -= 1;
      throw Object.assign(new Error('Transaction failed due to a write conflict'), {
        code: 'P2034',
      });
    }
    const snapshot = structuredClone({ ...state });
    try {
      return await fn(db);
    } catch (err) {
      for (const key of Object.keys(snapshot)) state[key] = snapshot[key];
      throw err;
    }
  };

  return db;
}

/** Builds a realistic multi-tenant dataset. */
export function buildSeed() {
  const user = (id, extra = {}) => ({
    id,
    name: id,
    email: `${id}@example.com`,
    passwordHash: 'x',
    isActive: true,
    deactivatedAt: null,
    ...extra,
  });
  return {
    users: [user('alice'), user('bob'), user('carol'), user('dave'), user('erin'), user('frank')],
    organizations: [
      { id: 'org-acme', name: 'Acme' },
      { id: 'org-globex', name: 'Globex' },
      { id: 'org-initech', name: 'Initech' },
      { id: 'org-solo', name: 'Solo Org' },
    ],
    memberships: [
      // Acme: alice is a MEMBER, bob owns it.
      { id: 'm1', userId: 'alice', organizationId: 'org-acme', role: 'MEMBER' },
      { id: 'm2', userId: 'bob', organizationId: 'org-acme', role: 'OWNER' },
      // Globex: alice is co-OWNER with carol.
      { id: 'm3', userId: 'alice', organizationId: 'org-globex', role: 'OWNER' },
      { id: 'm4', userId: 'carol', organizationId: 'org-globex', role: 'OWNER' },
      // Initech: dave is the ONLY owner and erin is a member -> dave is blocked.
      { id: 'm5', userId: 'dave', organizationId: 'org-initech', role: 'OWNER' },
      { id: 'm6', userId: 'erin', organizationId: 'org-initech', role: 'MEMBER' },
      // Solo Org: frank is the only member and owner -> allowed.
      { id: 'm7', userId: 'frank', organizationId: 'org-solo', role: 'OWNER' },
    ],
    projects: [
      { id: 'p-acme', organizationId: 'org-acme', name: 'Acme Web' },
      { id: 'p-globex', organizationId: 'org-globex', name: 'Globex App' },
      { id: 'p-initech', organizationId: 'org-initech', name: 'TPS Reports' },
    ],
    tasks: [
      { id: 't1', projectId: 'p-acme', status: 'TODO', creatorId: 'bob', assigneeId: 'alice' },
      {
        id: 't2',
        projectId: 'p-acme',
        status: 'IN_PROGRESS',
        creatorId: 'alice',
        assigneeId: 'alice',
      },
      { id: 't3', projectId: 'p-acme', status: 'DONE', creatorId: 'bob', assigneeId: 'alice' },
      { id: 't4', projectId: 'p-globex', status: 'TODO', creatorId: 'carol', assigneeId: 'alice' },
      { id: 't5', projectId: 'p-acme', status: 'TODO', creatorId: 'bob', assigneeId: 'bob' },
      // Alice is assigned in a tenant she does not belong to (stale data): must not be touched.
      { id: 't6', projectId: 'p-initech', status: 'TODO', creatorId: 'dave', assigneeId: 'alice' },
      { id: 't7', projectId: 'p-initech', status: 'TODO', creatorId: 'dave', assigneeId: 'dave' },
      // Soft-deleted task: part of history, so its assignee must be kept.
      {
        id: 't8',
        projectId: 'p-acme',
        status: 'TODO',
        creatorId: 'bob',
        assigneeId: 'alice',
        deletedAt: new Date('2026-12-01T00:00:00Z'),
      },
    ].map((t) => ({ deletedAt: null, ...t })),
  };
}
