import test from "node:test";
import assert from "node:assert/strict";
import {
  createTask,
  createTaskSchema,
} from "../src/controllers/task.controller.js";

const projectId = "8b4f1dd2-5053-448b-8414-5b3ea2497298";
const userId = "90e11ef5-08f7-4ef3-a554-3a6887eb69db";

function response() {
  return {
    statusCode: undefined,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function fakeDatabase({ project = { id: projectId } } = {}) {
  const calls = {};
  return {
    calls,
    project: {
      findFirst: async (query) => {
        calls.projectQuery = query;
        return project;
      },
    },
    task: {
      create: async (query) => {
        calls.createQuery = query;
        return { id: "task-id", ...query.data };
      },
    },
  };
}

test("accepts required title and applies database defaults at creation", async () => {
  const db = fakeDatabase();
  const res = response();
  await createTask(
    {
      params: { projectId },
      body: { title: "  Ship task API  " },
      user: { id: userId },
    },
    res,
    assert.fail,
    db,
  );

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.title, "Ship task API");
  assert.equal(db.calls.createQuery.data.creatorId, userId);
  assert.equal(db.calls.createQuery.data.projectId, projectId);
  assert.equal(db.calls.createQuery.data.priority, undefined);
  assert.deepEqual(db.calls.projectQuery.where.organization.memberships, {
    some: { userId },
  });
});

test("creates a task with all supported fields and returns the task envelope", async () => {
  const db = fakeDatabase();
  const res = response();
  await createTask(
    {
      params: { projectId },
      body: {
        title: "  Ship task API  ",
        description: "  Validate project access  ",
        priority: "URGENT",
        status: "IN_REVIEW",
      },
      user: { id: userId },
    },
    res,
    assert.fail,
    db,
  );

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body, {
    success: true,
    message: "Task created",
    data: {
      id: "task-id",
      projectId,
      title: "Ship task API",
      description: "Validate project access",
      priority: "URGENT",
      status: "IN_REVIEW",
      creatorId: userId,
    },
  });
  assert.equal(db.calls.createQuery.data.creatorId, userId);
  assert.equal(db.calls.createQuery.data.projectId, projectId);
});

test("returns validation details and skips database queries for invalid input", async () => {
  const db = fakeDatabase();
  const res = response();
  await createTask(
    {
      params: { projectId },
      body: { title: " ", priority: "CRITICAL" },
      user: { id: userId },
    },
    res,
    assert.fail,
    db,
  );

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(res.body.message, "Invalid request data");
  assert.deepEqual(res.body.errors.map(({ field }) => field).sort(), [
    "priority",
    "title",
  ]);
  assert.equal(db.calls.projectQuery, undefined);
  assert.equal(db.calls.createQuery, undefined);
});

test("rejects blank, oversized, invalid enum, and unknown fields", () => {
  assert.equal(createTaskSchema.safeParse({ title: "  " }).success, false);
  assert.equal(
    createTaskSchema.safeParse({ title: "x".repeat(201) }).success,
    false,
  );
  assert.equal(
    createTaskSchema.safeParse({ title: "Task", priority: "CRITICAL" }).success,
    false,
  );
  assert.equal(
    createTaskSchema.safeParse({ title: "Task", creatorId: userId }).success,
    false,
  );
  assert.equal(
    createTaskSchema.safeParse({
      title: "x".repeat(200),
      description: "d".repeat(10000),
    }).success,
    true,
  );
  assert.equal(
    createTaskSchema.safeParse({
      title: "Task",
      description: "d".repeat(10001),
    }).success,
    false,
  );
});

test("returns 404 and does not create a task outside the member organization scope", async () => {
  const db = fakeDatabase({ project: null });
  const res = response();
  let forwarded;
  await createTask(
    { params: { projectId }, body: { title: "Task" }, user: { id: userId } },
    res,
    (error) => {
      forwarded = error;
    },
    db,
  );

  assert.equal(forwarded.statusCode, 404);
  assert.equal(forwarded.message, "Project not found");
  assert.equal(db.calls.createQuery, undefined);
});

test("rejects malformed project identifiers before querying the database", async () => {
  const db = fakeDatabase();
  const res = response();
  let forwarded;
  await createTask(
    {
      params: { projectId: "bad-id" },
      body: { title: "Task" },
      user: { id: userId },
    },
    res,
    (error) => {
      forwarded = error;
    },
    db,
  );

  assert.equal(forwarded.statusCode, 400);
  assert.equal(db.calls.projectQuery, undefined);
});

test("rejects missing authenticated user before validation or database queries", async () => {
  const db = fakeDatabase();
  const res = response();
  let forwarded;
  await createTask(
    { params: { projectId }, body: { title: "Task" } },
    res,
    (error) => {
      forwarded = error;
    },
    db,
  );

  assert.equal(forwarded.statusCode, 401);
  assert.equal(forwarded.message, "Authentication required");
  assert.equal(db.calls.projectQuery, undefined);
  assert.equal(db.calls.createQuery, undefined);
});

test("runs access check and task creation inside a transaction when supported", async () => {
  const base = fakeDatabase();
  let txUsed = false;
  const db = {
    $transaction: async (callback) => {
      txUsed = true;
      return callback(base);
    },
  };
  const res = response();
  await createTask(
    {
      params: { projectId },
      body: { title: "a", description: null, priority: "LOW", status: "DONE" },
      user: { id: userId },
    },
    res,
    assert.fail,
    db,
  );

  assert.equal(txUsed, true);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.data.description, null);
  assert.equal(res.body.data.priority, "LOW");
  assert.equal(res.body.data.status, "DONE");
});

test("handles boundary title length (1 and 200) and all valid priority/status enums", () => {
  assert.equal(createTaskSchema.safeParse({ title: "a" }).success, true);
  assert.equal(createTaskSchema.safeParse({ title: "" }).success, false);
  assert.equal(
    createTaskSchema.safeParse({ title: "a", status: "ARCHIVED" }).success,
    false,
  );
  for (const priority of ["LOW", "MEDIUM", "HIGH", "URGENT"]) {
    assert.equal(
      createTaskSchema.safeParse({ title: "Task", priority }).success,
      true,
    );
  }
  for (const status of ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]) {
    assert.equal(
      createTaskSchema.safeParse({ title: "Task", status }).success,
      true,
    );
  }
});
