import test from "node:test";
import assert from "node:assert/strict";
import { digest, session } from "../lib/auth";
import { MemoryStore, record } from "../lib/store";
import { createModuleRoute } from "../lib/platform/module-api";
import { notesService } from "../modules/example-notes/service";
import { handle } from "../lib/service";
import { apps } from "../lib/platform/registry";
function setup() {
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  process.env.SESSION_SECRET = "s".repeat(64);
  const identity = new MemoryStore(),
    notes = new MemoryStore();
  const route = createModuleRoute(
    "example-notes",
    {
      GET: { permission: "example-notes:read", handle: notesService },
      POST: { permission: "example-notes:write", handle: notesService },
    },
    { identityStore: () => identity, moduleStore: () => notes },
  );
  return { identity, notes, route };
}
const context = () => ({ params: Promise.resolve({ path: ["entries"] }) });
function request(
  method = "GET",
  body?: unknown,
  token = "a".repeat(64),
  key = "note-1",
) {
  return new Request("http://localhost/api/apps/example-notes/v1/entries", {
    method,
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
      "idempotency-key": key,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
test("module writes are persisted once and remain outside Life Builder records", async () => {
  const { identity, notes, route } = setup();
  await identity.commit([
    {
      doc: record("goal", {
        id: "shared-goal",
        title: "Existing",
        criteria: [],
      }),
    },
  ]);
  const body = { title: "Synthetic note", text: "Verify module storage." };
  const first = await route(request("POST", body), context());
  assert.equal(first.status, 201);
  const saved = await first.json();
  const replay = await route(request("POST", body), context());
  assert.equal((await replay.json()).id, saved.id);
  assert.equal(
    (await notes.all()).filter((doc) => doc.type === "note").length,
    1,
  );
  assert.equal((await identity.all()).length, 1);
  const read = await route(request(), context());
  assert.equal((await read.json()).entries[0].title, body.title);
  const conflict = await route(
    request("POST", { ...body, title: "Different" }),
    context(),
  );
  assert.equal(conflict.status, 409);
});
test("learning agents cannot access module data, even with all goal IDs", async () => {
  const { identity, route } = setup();
  const token = "b".repeat(64);
  await identity.commit([
    {
      doc: record("agent", {
        id: "learning-agent",
        tokenHash: digest(token),
        goalIds: ["*"],
        permissions: ["learning:read", "learning:report"],
      }),
    },
  ]);
  const response = await route(request("GET", undefined, token), context());
  assert.equal(response.status, 403);
});
test("a module reader cannot write and is authorized using shared identities", async () => {
  const { identity, route } = setup();
  const token = "c".repeat(64);
  await identity.commit([
    {
      doc: record("agent", {
        id: "module-reader",
        tokenHash: digest(token),
        goalIds: ["*"],
        permissions: ["example-notes:read"],
      }),
    },
  ]);
  assert.equal(
    (await route(request("GET", undefined, token), context())).status,
    200,
  );
  const lifeRead = await handle(
    new Request("http://localhost/api/v1/goals", {
      headers: { authorization: "Bearer " + token },
    }),
    identity,
    ["goals"],
  );
  assert.equal(lifeRead.status, 403);
  assert.equal(
    (
      await route(
        request("POST", { title: "Example", text: "Denied" }, token),
        context(),
      )
    ).status,
    403,
  );
});
test("anonymous requests are rejected before unavailable module storage is touched", async () => {
  setup();
  let touched = false;
  const route = createModuleRoute(
    "example-notes",
    { GET: { permission: "example-notes:read", handle: notesService } },
    {
      moduleStore: () => {
        touched = true;
        throw new Error("Unavailable");
      },
    },
  );
  const response = await route(
    new Request("http://localhost/api/apps/example-notes/v1/entries"),
    context(),
  );
  assert.equal(response.status, 401);
  assert.equal(touched, false);
});
test("shared cookies allow module reads and reject cross-origin writes", async () => {
  const { route } = setup();
  const cookie = "life_session=" + session();
  assert.equal(
    (
      await route(
        new Request("http://localhost/api/apps/example-notes/v1/entries", {
          headers: { cookie },
        }),
        context(),
      )
    ).status,
    200,
  );
  const response = await route(
    new Request("http://localhost/api/apps/example-notes/v1/entries", {
      method: "POST",
      headers: {
        cookie,
        origin: "http://unrelated.example",
        "content-type": "application/json",
        "idempotency-key": "cross-origin",
      },
      body: JSON.stringify({ title: "Denied", text: "Denied" }),
    }),
    context(),
  );
  assert.equal(response.status, 403);
});
test("planned apps and unknown apps cannot resolve module storage", async () => {
  setup();
  for (const appId of ["trading-journal", "unknown"]) {
    const route = createModuleRoute(
      appId,
      { GET: { permission: appId + ":read", handle: notesService } },
      {
        moduleStore: () => {
          throw new Error("Must not resolve");
        },
      },
    );
    assert.equal((await route(request(), context())).status, 404);
  }
});
test("notes pagination returns each note once and rejects an unknown cursor", async () => {
  const { notes, route } = setup();
  await notes.commit(
    ["a", "b", "c"].map((id) => ({
      doc: record("note", { id, title: id, text: "Example" }),
    })),
  );
  const first = await route(
    new Request("http://localhost/api/apps/example-notes/v1/entries?limit=2", {
      headers: { authorization: "Bearer " + "a".repeat(64) },
    }),
    context(),
  );
  const page = await first.json();
  assert.deepEqual(
    page.entries.map((note: any) => note.id),
    ["a", "b"],
  );
  assert.equal(page.nextCursor, "b");
  const second = await route(
    new Request(
      "http://localhost/api/apps/example-notes/v1/entries?limit=2&cursor=b",
      { headers: { authorization: "Bearer " + "a".repeat(64) } },
    ),
    context(),
  );
  assert.deepEqual(
    (await second.json()).entries.map((note: any) => note.id),
    ["c"],
  );
  const invalid = await route(
    new Request(
      "http://localhost/api/apps/example-notes/v1/entries?cursor=missing",
      { headers: { authorization: "Bearer " + "a".repeat(64) } },
    ),
    context(),
  );
  assert.equal(invalid.status, 400);
});
test("the owner can issue a scoped module credential using the existing identity API", async () => {
  const { identity } = setup();
  const response = await handle(
    new Request("http://localhost/api/v1/agents", {
      method: "POST",
      headers: {
        authorization: "Bearer " + "a".repeat(64),
        "content-type": "application/json",
        "idempotency-key": "issue-module",
      },
      body: JSON.stringify({
        name: "Example module reader",
        goalIds: ["*"],
        permissions: ["example-notes:read"],
      }),
    }),
    identity,
    ["agents"],
  );
  assert.equal(response.status, 201);
  const { agent, token } = await response.json();
  assert.ok(token);
  assert.equal(agent.permissions[0], "example-notes:read");
  assert.equal(
    (await identity.all()).find((doc) => doc.type === "agent")?.tokenHash,
    digest(token),
  );
});
test("registered apps have distinct routes, containers, and scoped actions", () => {
  const ids = apps.map((app) => app.id),
    routes = apps.map((app) => app.route),
    containers = apps.flatMap((app) => (app.container ? [app.container] : []));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(routes).size, routes.length);
  assert.equal(new Set(containers).size, containers.length);
  for (const app of apps) {
    assert.match(app.id, /^[a-z][a-z0-9-]{2,62}$/);
    assert.equal(app.route, "/apps/" + app.id);
    assert.ok(["ready", "preview", "planned"].includes(app.status));
    if (app.container) assert.match(app.container, /^[a-z][a-z0-9-]{2,62}$/);
    for (const permission of app.permissions)
      assert.ok(permission.startsWith(app.id + ":"));
  }
});
