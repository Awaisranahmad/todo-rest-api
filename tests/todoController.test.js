// tests/todoController.test.js
// Controller tests with the Mongoose model stubbed out (require-cache
// injection), so no database is needed. This is the regression test for
// the old bug: POST /todos without title/description used to answer 500
// instead of 400.
const test = require("node:test");
const assert = require("node:assert/strict");

const todoModelPath = require.resolve("../models/Todo");
const controllerPath = require.resolve("../controllers/todoController");

// Fake Todo model: stores what it is given, save() resolves like Mongoose.
class FakeTodo {
  constructor(data) {
    Object.assign(this, data);
  }

  save() {
    this._id = "66a1b2c3d4e5f67890abcd12";
    return Promise.resolve(this);
  }

  static findById() {
    return Promise.resolve(null);
  }

  static findByIdAndUpdate(id, fields) {
    FakeTodo.lastUpdate = { id, fields };
    return Promise.resolve({ _id: id, ...fields });
  }
}

function loadControllerWithFakeModel() {
  delete require.cache[controllerPath];
  require.cache[todoModelPath] = {
    id: todoModelPath,
    filename: todoModelPath,
    loaded: true,
    exports: FakeTodo,
  };
  return require(controllerPath);
}

function mockRes() {
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

// Calls a wrapped controller and resolves with whatever happened first:
// the error passed to next(), or the response that was sent.
function run(controller, req) {
  const res = mockRes();
  return new Promise((resolve) => {
    const next = (err) => resolve({ err, res });
    const originalJson = res.json.bind(res);
    res.json = (payload) => {
      originalJson(payload);
      resolve({ err: null, res });
    };
    controller(req, res, next);
  });
}

test("createTodo without title/description forwards a 400 error to next()", async () => {
  const controller = loadControllerWithFakeModel();
  const { err, res } = await run(controller.createTodo, {
    body: { title: "", description: "" },
  });

  assert.ok(err, "expected an error to be forwarded");
  assert.equal(err.statusCode, 400);
  assert.equal(err.message, "Title and description are required");
  // No response was sent by the controller itself — the error middleware
  // owns the reply, so the old 500-from-the-catch cannot come back.
  assert.equal(res.body, undefined);
});

test("createTodo with valid data answers 201", async () => {
  const controller = loadControllerWithFakeModel();
  const { err, res } = await run(controller.createTodo, {
    body: { title: "Learn Backend", description: "Complete the task" },
  });

  assert.equal(err, null);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.title, "Learn Backend");
  assert.equal(res.body.data.completed, false);
});

test("getTodoById for a missing todo forwards a 404 error", async () => {
  const controller = loadControllerWithFakeModel();
  const { err, res } = await run(controller.getTodoById, {
    params: { id: "66a1b2c3d4e5f67890abcd12" },
  });

  assert.ok(err, "expected an error to be forwarded");
  assert.equal(res.statusCode, 404);
  assert.match(err.message, /not found/);
});

// --- Input validation (2026-12-14) -------------------------------------------
// Wrong-typed fields used to slip through: completed: "false" became true
// (a non-empty string is truthy), an object title reached Mongoose, and an
// empty PUT answered 200 "updated" although nothing changed.

test("createTodo rejects completed as a string instead of storing true", async () => {
  const controller = loadControllerWithFakeModel();
  const { err } = await run(controller.createTodo, {
    body: { title: "Learn Backend", description: "Complete the task", completed: "false" },
  });
  assert.ok(err);
  assert.equal(err.statusCode, 400);
  assert.match(err.message, /completed must be true or false/);
});

test("createTodo rejects an object title before it reaches Mongoose", async () => {
  const controller = loadControllerWithFakeModel();
  const { err } = await run(controller.createTodo, {
    body: { title: { $gt: "" }, description: "Complete the task" },
  });
  assert.ok(err);
  assert.equal(err.statusCode, 400);
});

test("createTodo rejects a whitespace-only title", async () => {
  const controller = loadControllerWithFakeModel();
  const { err } = await run(controller.createTodo, {
    body: { title: "   ", description: "Complete the task" },
  });
  assert.ok(err);
  assert.equal(err.statusCode, 400);
  assert.equal(err.message, "Title and description are required");
});

test("createTodo rejects a non-object body", async () => {
  const controller = loadControllerWithFakeModel();
  const { err } = await run(controller.createTodo, { body: ["title"] });
  assert.ok(err);
  assert.equal(err.statusCode, 400);
});

test("createTodo trims title and description", async () => {
  const controller = loadControllerWithFakeModel();
  const { err, res } = await run(controller.createTodo, {
    body: { title: "  Learn Backend  ", description: "  Complete the task  ", completed: true },
  });
  assert.equal(err, null);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.data.title, "Learn Backend");
  assert.equal(res.body.data.completed, true);
});

test("updateTodo with an empty body is a 400, not a fake 200", async () => {
  const controller = loadControllerWithFakeModel();
  const { err } = await run(controller.updateTodo, {
    params: { id: "66a1b2c3d4e5f67890abcd12" },
    body: {},
  });
  assert.ok(err);
  assert.equal(err.statusCode, 400);
  assert.match(err.message, /At least one of/);
});

test("updateTodo sends only the fields that were provided", async () => {
  const controller = loadControllerWithFakeModel();
  const { err, res } = await run(controller.updateTodo, {
    params: { id: "66a1b2c3d4e5f67890abcd12" },
    body: { completed: false, isAdmin: true },
  });
  assert.equal(err, null);
  assert.equal(res.statusCode, 200);
  // completed: false must survive (it is a real value, not "missing"),
  // and unknown fields like isAdmin must not reach the update.
  assert.deepEqual(FakeTodo.lastUpdate.fields, { completed: false });
});

test("updateTodo rejects a non-string title", async () => {
  const controller = loadControllerWithFakeModel();
  const { err } = await run(controller.updateTodo, {
    params: { id: "66a1b2c3d4e5f67890abcd12" },
    body: { title: 123 },
  });
  assert.ok(err);
  assert.equal(err.statusCode, 400);
  assert.match(err.message, /title must be a non-empty string/);
});
