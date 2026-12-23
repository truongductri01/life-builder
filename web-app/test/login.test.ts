import test from "node:test";
import assert from "node:assert/strict";
import { digest, authenticate, loginPassword, session } from "../lib/auth";
import { attemptLogin } from "../lib/login-guard";
import { MemoryStore, record } from "../lib/store";
import { handle } from "../lib/service";
const password = "0482",
  apiKey = "a".repeat(64);
function configure() {
  process.env.APP_PASSWORD_HASH = digest(password);
  process.env.OWNER_TOKEN_HASH = digest(apiKey);
  process.env.SESSION_SECRET = "s".repeat(64);
}
test("a fresh browser receives sign-in status without accessing storage", async () => {
  configure();
  const unavailable = {
    all: async () => {
      throw new Error("Storage unavailable");
    },
    commit: async () => {
      throw new Error("Storage unavailable");
    },
  };
  const response = await handle(
    new Request("http://localhost/api/v1/auth/session"),
    unavailable,
    ["auth", "session"],
  );
  assert.equal(response.status, 401);
});
test("an existing browser session is verified without accessing storage", async () => {
  configure();
  const unavailable = {
    all: async () => {
      throw new Error("Storage unavailable");
    },
    commit: async () => {
      throw new Error("Storage unavailable");
    },
  };
  const response = await handle(
    new Request("http://localhost/api/v1/auth/session", {
      headers: { cookie: "life_session=" + session() },
    }),
    unavailable,
    ["auth", "session"],
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).owner, true);
});
test("four-character password preserves a leading zero and remains separate from API credentials", () => {
  configure();
  assert.equal(loginPassword(password), true);
  assert.equal(loginPassword("482"), false);
  assert.equal(loginPassword(apiKey), false);
  assert.throws(
    () =>
      authenticate(
        new Request("http://localhost", {
          headers: { authorization: "Bearer " + password },
        }),
        [],
      ),
    (e: any) => e.status === 401,
  );
  assert.equal(
    authenticate(
      new Request("http://localhost", {
        headers: { authorization: "Bearer " + apiKey },
      }),
      [],
    ).owner,
    true,
  );
});
test("account lockout persists across workers and expires after fifteen minutes", async () => {
  configure();
  const store = new MemoryStore();
  const now = 1000000;
  for (let i = 0; i < 5; i++)
    await assert.rejects(
      () => attemptLogin(store, "wrong-password", now + i),
      (e: any) => e.status === 401,
    );
  const restarted = new MemoryStore();
  await restarted.commit((await store.all()).map((doc) => ({ doc })));
  await assert.rejects(
    () => attemptLogin(restarted, password, now + 100),
    (e: any) => e.status === 429,
  );
  await attemptLogin(restarted, password, now + 16 * 60 * 1000);
  assert.equal((await restarted.all())[0].failedAttempts, 0);
});
test("valid sign-in resets failures before the lockout threshold", async () => {
  configure();
  const store = new MemoryStore();
  await assert.rejects(() => attemptLogin(store, "wrong-password"));
  await assert.rejects(() => attemptLogin(store, "wrong-password"));
  await attemptLogin(store, password);
  assert.equal((await store.all())[0].failedAttempts, 0);
  assert.equal((await store.all())[0].blockedUntil, 0);
});
test("password sign-in creates a usable cookie while guessed password bearer requests fail", async () => {
  configure();
  const store = new MemoryStore();
  await store.commit([
    { doc: record("goal", { id: "example", title: "Example", criteria: [] }) },
  ]);
  const login = await handle(
    new Request("http://localhost/api/v1/auth/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: password }),
    }),
    store,
    ["auth", "session"],
  );
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie")!.split(";")[0];
  assert.ok(login.headers.get("set-cookie")!.includes("HttpOnly"));
  const goals = await handle(
    new Request("http://localhost/api/v1/goals", { headers: { cookie } }),
    store,
    ["goals"],
  );
  assert.equal(goals.status, 200);
  const guessed = await handle(
    new Request("http://localhost/api/v1/goals", {
      headers: { authorization: "Bearer " + password },
    }),
    store,
    ["goals"],
  );
  assert.equal(guessed.status, 401);
});
test("rotating forwarded IP values cannot bypass persistent account lockout", async () => {
  configure();
  const store = new MemoryStore();
  for (let i = 0; i < 5; i++) {
    const response = await handle(
      new Request("http://localhost/api/v1/auth/session", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "example-" + i,
        },
        body: JSON.stringify({ token: "wrong-password" }),
      }),
      store,
      ["auth", "session"],
    );
    assert.equal(response.status, 401);
  }
  const blocked = await handle(
    new Request("http://localhost/api/v1/auth/session", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "another-example",
      },
      body: JSON.stringify({ token: password }),
    }),
    store,
    ["auth", "session"],
  );
  assert.equal(blocked.status, 429);
});
test("legacy long-key sign-in works only when no separate app password is configured", () => {
  configure();
  delete process.env.APP_PASSWORD_HASH;
  assert.equal(loginPassword(apiKey), true);
  assert.equal(loginPassword(password), false);
});
