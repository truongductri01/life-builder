import test from "node:test";
import assert from "node:assert/strict";
import { MemoryStore, record } from "../lib/store";
import { ApiError, progress } from "../lib/model";
import { Actor, digest } from "../lib/auth";
import { command, learningReport, handle } from "../lib/service";
import { calendar } from "../lib/calendar";
const actor: Actor = {
  id: "tutor",
  owner: false,
  goalIds: ["goal"],
  permissions: ["learning:read", "learning:report", "milestone:report"],
};
async function setup() {
  const store = new MemoryStore();
  const goal = record("goal", { id: "goal", title: "Example", criteria: [] });
  const milestone = record("milestone", {
    id: "milestone",
    goalId: "goal",
    title: "Checkpoint",
    order: 0,
    criteria: [{ id: "review", label: "Review", met: false }],
  });
  const unit = record("unit", {
    id: "unit",
    goalId: "goal",
    milestoneId: "milestone",
    title: "Example unit",
    order: 0,
    required: true,
    status: "not_started",
    prerequisites: [],
    criteria: [{ id: "explain", label: "Explain" }],
  });
  await store.commit([goal, milestone, unit].map((doc) => ({ doc })));
  return { store, unit };
}
const report = (version: string, extra: any = {}) => ({
  goalId: "goal",
  milestoneId: "milestone",
  learningUnitId: "unit",
  expectedUnitVersion: version,
  kind: "completed",
  occurredAt: "2030-01-01T20:00:00Z",
  summary: "Actual demonstrated work",
  evidence: [{ criterionId: "explain", result: "met" }],
  ...extra,
});
test("completion is committed once and an idempotent retry precedes stale-version checks", async () => {
  const { store, unit } = await setup();
  const payload = report(unit.version);
  const first = await command(store, actor, "first", payload, (d) =>
    learningReport(d, actor, payload),
  );
  const replay = await command(store, actor, "first", payload, (d) =>
    learningReport(d, actor, payload),
  );
  assert.deepEqual(replay, first);
  const docs = await store.all();
  assert.equal(docs.filter((d) => d.type === "learningUpdate").length, 1);
  assert.equal(progress("goal", docs).completedUnits, 1);
  assert.equal(progress("goal", docs).completedMilestones, 0);
  await assert.rejects(
    () =>
      command(store, actor, "first", { ...payload, summary: "Changed" }, (d) =>
        learningReport(d, actor, payload),
      ),
    (e: any) => e.status === 409,
  );
});
test("two agents cannot award duplicate credit; a stale report fails", async () => {
  const { store, unit } = await setup();
  await command(store, actor, "first", report(unit.version), (d) =>
    learningReport(d, actor, report(unit.version)),
  );
  await assert.rejects(
    () =>
      command(store, actor, "stale", report(unit.version), (d) =>
        learningReport(d, actor, report(unit.version)),
      ),
    (e: any) => e.status === 412,
  );
  const current = (await store.all()).find((d) => d.id === "unit")!;
  const secondActor = { ...actor, id: "second" };
  await command(store, secondActor, "second", report(current.version), (d) =>
    learningReport(d, secondActor, report(current.version)),
  );
  assert.equal(progress("goal", await store.all()).completedUnits, 1);
});
test("criteria and scope are enforced", async () => {
  const { store, unit } = await setup();
  const docs = await store.all();
  assert.throws(
    () =>
      learningReport(
        [],
        { ...actor, goalIds: ["other"] },
        report(unit.version),
      ),
    (e: any) => e.status === 403,
  );
  assert.throws(
    () => learningReport([unit], actor, report(unit.version)),
    (e: any) => e.status === 404,
  );
  assert.throws(
    () => learningReport(docs, actor, report(unit.version, { evidence: [] })),
    (e: any) => e.status === 422,
  );
});
test("corrections preserve history and recompute unit completion", async () => {
  const { store, unit } = await setup();
  const first = await command(
    store,
    actor,
    "complete",
    report(unit.version),
    (d) => learningReport(d, actor, report(unit.version)),
  );
  const payload = report(first.unit.version, {
    kind: "correction",
    correctsUpdateId: first.update.id,
    replacementKind: "partial",
    summary: "Corrected: only partial understanding",
    evidence: [],
  });
  await command(store, actor, "correct", payload, (d) =>
    learningReport(d, actor, payload),
  );
  const docs = await store.all();
  assert.equal(docs.filter((d) => d.type === "learningUpdate").length, 2);
  assert.equal(progress("goal", docs).completedUnits, 0);
  assert.equal(docs.find((d) => d.id === "unit")!.status, "partial");
});
test("skipping an occurrence does not complete its learning unit", async () => {
  const { store, unit } = await setup();
  await store.commit([
    {
      doc: record("event", {
        id: "event",
        goalId: "goal",
        learningUnitId: "unit",
        status: "scheduled",
      }),
    },
  ]);
  const payload = report(unit.version, {
    kind: "skipped",
    occurrenceId: "event",
    evidence: [],
  });
  await command(store, actor, "skip", payload, (d) =>
    learningReport(d, actor, payload),
  );
  const docs = await store.all();
  assert.equal(docs.find((d) => d.id === "event")!.status, "skipped");
  assert.equal(progress("goal", docs).completedUnits, 0);
});
test("calendar preserves local time through daylight saving and retries", async () => {
  const store = new MemoryStore();
  await store.commit([
    {
      doc: record("schedule", {
        id: "weekly",
        title: "Practice",
        weekdays: [7],
        localTime: "20:00",
        firstDate: "2030-03-01",
        timezone: "America/Los_Angeles",
        durationMinutes: 30,
        location: "Home",
      }),
    },
  ]);
  const first = await calendar(
    store,
    "2030-03-03",
    "2030-03-18",
    "America/Los_Angeles",
  );
  assert.equal(first.length, 3);
  assert.ok(first[0].start.endsWith("04:00:00.000Z"));
  assert.ok(first[1].start.endsWith("03:00:00.000Z"));
  const again = await calendar(
    store,
    "2030-03-03",
    "2030-03-18",
    "America/Los_Angeles",
  );
  assert.deepEqual(
    again.map((x) => x.id),
    first.map((x) => x.id),
  );
});
test("single-occurrence edits persist after materialization", async () => {
  const store = new MemoryStore();
  await store.commit([
    {
      doc: record("schedule", {
        id: "weekly",
        title: "Practice",
        weekdays: [1],
        localTime: "20:00",
        firstDate: "2030-01-01",
        timezone: "UTC",
        durationMinutes: 30,
        location: "Home",
      }),
    },
  ]);
  const [event] = await calendar(store, "2030-01-07", "2030-01-08", "UTC");
  await store.commit([
    {
      doc: record(
        "event",
        { ...event, location: "Library", isException: true },
        event,
      ),
      previous: event,
    },
  ]);
  assert.equal(
    (await calendar(store, "2030-01-07", "2030-01-08", "UTC"))[0].location,
    "Library",
  );
});
test("API denies anonymous requests and reflects a tutor completion in briefing", async () => {
  const { store, unit } = await setup();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  process.env.SESSION_SECRET = "s".repeat(64);
  await store.commit([
    {
      doc: record("agent", {
        id: "tutor",
        name: "Tutor",
        goalIds: ["goal"],
        permissions: actor.permissions,
        tokenHash: digest("b".repeat(64)),
      }),
    },
  ]);
  let response = await handle(
    new Request("http://localhost/api/v1/goals"),
    store,
    ["goals"],
  );
  assert.equal(response.status, 401);
  response = await handle(
    new Request("http://localhost/api/v1/learning-updates", {
      method: "POST",
      headers: {
        authorization: "Bearer " + "b".repeat(64),
        "idempotency-key": "api-report",
        "content-type": "application/json",
      },
      body: JSON.stringify(report(unit.version)),
    }),
    store,
    ["learning-updates"],
  );
  assert.equal(response.status, 201);
  response = await handle(
    new Request(
      "http://localhost/api/v1/assistant/briefing?date=2030-01-01&timezone=UTC",
      { headers: { authorization: "Bearer " + "a".repeat(64) } },
    ),
    store,
    ["assistant", "briefing"],
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.goals[0].completedUnits, 1);
  assert.equal(data.latestUpdates[0].actorId, "tutor");
});
test("cookie writes require the website origin", async () => {
  const { store } = await setup();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  process.env.SESSION_SECRET = "s".repeat(64);
  const login = await handle(
    new Request("http://localhost/api/v1/auth/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "a".repeat(64) }),
    }),
    store,
    ["auth", "session"],
  );
  const cookie = login.headers.get("set-cookie")!.split(";")[0];
  const response = await handle(
    new Request("http://localhost/api/v1/goals", {
      method: "POST",
      headers: {
        cookie,
        "idempotency-key": "csrf",
        "content-type": "application/json",
      },
      body: JSON.stringify({ title: "Example" }),
    }),
    store,
    ["goals"],
  );
  assert.equal(response.status, 403);
});
test("agent issuance never persists a plaintext credential and supports safe replay", async () => {
  const { store } = await setup();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  process.env.SESSION_SECRET = "s".repeat(64);
  const request = () =>
    new Request("http://localhost/api/v1/agents", {
      method: "POST",
      headers: {
        authorization: "Bearer " + "a".repeat(64),
        "idempotency-key": "issue",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: "Tutor",
        goalIds: ["goal"],
        permissions: ["learning:read"],
      }),
    });
  const first = await (await handle(request(), store, ["agents"])).json();
  assert.ok(first.token);
  assert.ok(!JSON.stringify(await store.all()).includes(first.token));
  const replay = await (await handle(request(), store, ["agents"])).json();
  assert.equal(first.token, replay.token);
});

test("future weekly-series edit preserves completed instances and cancels unfinished ones", async () => {
  const store = new MemoryStore();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  const schedule = record("schedule", {
    id: "rule",
    title: "Practice",
    weekdays: [1],
    localTime: "20:00",
    firstDate: "2030-01-01",
    timezone: "UTC",
    durationMinutes: 30,
    location: "Home",
  });
  await store.commit([{ doc: schedule }]);
  const events = await calendar(store, "2030-01-07", "2030-01-22", "UTC");
  await store.commit([
    {
      doc: record("event", { ...events[0], status: "completed" }, events[0]),
      previous: events[0],
    },
  ]);
  const response = await handle(
    new Request("http://localhost/api/v1/schedules/rule", {
      method: "PATCH",
      headers: {
        authorization: "Bearer " + "a".repeat(64),
        "idempotency-key": "series-edit",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        expectedVersion: schedule.version,
        effectiveFrom: "2030-01-07",
        localTime: "21:00",
      }),
    }),
    store,
    ["schedules", "rule"],
  );
  assert.equal(response.status, 200);
  const docs = await store.all();
  assert.equal(docs.find((x) => x.id === events[0].id)!.status, "completed");
  assert.equal(docs.find((x) => x.id === events[1].id)!.status, "cancelled");
  assert.equal(docs.filter((x) => x.type === "schedule").length, 2);
});
test("recurring learning assigns distinct unfinished units without inventing completions", async () => {
  const { store } = await setup();
  const next = record("unit", {
    id: "unit-2",
    goalId: "goal",
    milestoneId: "milestone",
    title: "Next",
    order: 1,
    required: true,
    status: "not_started",
    prerequisites: ["unit"],
    criteria: [],
  });
  await store.commit([
    { doc: next },
    {
      doc: record("schedule", {
        id: "study",
        goalId: "goal",
        title: "Study",
        weekdays: [1, 3],
        localTime: "20:00",
        firstDate: "2030-01-01",
        timezone: "UTC",
        durationMinutes: 30,
        location: "Home",
      }),
    },
  ]);
  const events = await calendar(store, "2030-01-07", "2030-01-11", "UTC");
  assert.deepEqual(
    events.map((x) => x.learningUnitId),
    ["unit", "unit-2"],
  );
  assert.equal(progress("goal", await store.all()).completedUnits, 0);
});

test("weekly suggestions remain outside the calendar until approved and cannot apply twice", async () => {
  const { store } = await setup();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  const headers = {
    authorization: "Bearer " + "a".repeat(64),
    "content-type": "application/json",
  };
  const send = (path: string, data: unknown, key: string) =>
    handle(
      new Request("http://localhost/api/v1/" + path, {
        method: "POST",
        headers: { ...headers, "idempotency-key": key },
        body: JSON.stringify(data),
      }),
      store,
      path.split("/"),
    );
  const proposal = await send(
    "weekly-plans/proposals",
    {
      weekStart: "2030-01-07",
      timezone: "UTC",
      suggestedSessions: [
        {
          title: "Suggested practice",
          goalId: "goal",
          learningUnitId: "unit",
          start: "2030-01-08T20:00:00Z",
          end: "2030-01-08T20:30:00Z",
          timezone: "UTC",
        },
      ],
    },
    "proposal",
  );
  assert.equal(proposal.status, 201);
  const plan = await proposal.json();
  assert.equal((await store.all()).filter((x) => x.type === "event").length, 0);
  const result = await send(
    "weekly-plans/" + plan.id + "/approve",
    { expectedVersion: plan.version },
    "approval",
  );
  assert.equal(result.status, 201);
  assert.equal((await store.all()).filter((x) => x.type === "event").length, 1);
  assert.equal(
    (await store.all()).find((x) => x.type === "event")!.approvedPlanId,
    plan.id,
  );
  const replay = await send(
    "weekly-plans/" + plan.id + "/approve",
    { expectedVersion: plan.version },
    "approval",
  );
  assert.equal(replay.status, 201);
  assert.equal((await store.all()).filter((x) => x.type === "event").length, 1);
});
test("weekly approval rejects a newer learning-unit version", async () => {
  const { store, unit } = await setup();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  const headers = {
    authorization: "Bearer " + "a".repeat(64),
    "content-type": "application/json",
  };
  const response = await handle(
    new Request("http://localhost/api/v1/weekly-plans/proposals", {
      method: "POST",
      headers: { ...headers, "idempotency-key": "stale-plan" },
      body: JSON.stringify({
        weekStart: "2030-01-07",
        timezone: "UTC",
        suggestedSessions: [
          {
            title: "Practice",
            goalId: "goal",
            learningUnitId: "unit",
            start: "2030-01-08T20:00:00Z",
            end: "2030-01-08T20:30:00Z",
            timezone: "UTC",
          },
        ],
      }),
    }),
    store,
    ["weekly-plans", "proposals"],
  );
  const plan = await response.json();
  await store.commit([
    {
      doc: record("unit", { ...unit, status: "partial" }, unit),
      previous: unit,
    },
  ]);
  const approval = await handle(
    new Request(
      "http://localhost/api/v1/weekly-plans/" + plan.id + "/approve",
      {
        method: "POST",
        headers: { ...headers, "idempotency-key": "approve-stale" },
        body: JSON.stringify({ expectedVersion: plan.version }),
      },
    ),
    store,
    ["weekly-plans", plan.id, "approve"],
  );
  assert.equal(approval.status, 412);
  assert.equal((await store.all()).filter((x) => x.type === "event").length, 0);
});
test("a goal-scoped planning agent cannot propose a session for another goal", async () => {
  const { store } = await setup();
  const token = "c".repeat(64);
  await store.commit([
    {
      doc: record("agent", {
        id: "planner",
        goalIds: ["other"],
        permissions: ["planning:propose"],
        tokenHash: digest(token),
      }),
    },
  ]);
  const response = await handle(
    new Request("http://localhost/api/v1/weekly-plans/proposals", {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "idempotency-key": "denied-plan",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        weekStart: "2030-01-07",
        timezone: "UTC",
        suggestedSessions: [
          {
            title: "Practice",
            goalId: "goal",
            learningUnitId: "unit",
            start: "2030-01-08T20:00:00Z",
            end: "2030-01-08T20:30:00Z",
            timezone: "UTC",
          },
        ],
      }),
    }),
    store,
    ["weekly-plans", "proposals"],
  );
  assert.equal(response.status, 403);
});

test("weekly approval detects a new calendar commitment after review", async () => {
  const { store } = await setup();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  const headers = {
    authorization: "Bearer " + "a".repeat(64),
    "content-type": "application/json",
  };
  const create = await handle(
    new Request("http://localhost/api/v1/weekly-plans/proposals", {
      method: "POST",
      headers: { ...headers, "idempotency-key": "calendar-plan" },
      body: JSON.stringify({ weekStart: "2030-01-07", timezone: "UTC" }),
    }),
    store,
    ["weekly-plans", "proposals"],
  );
  const plan = await create.json();
  await store.commit([
    {
      doc: record("event", {
        id: "new-event",
        start: "2030-01-08T20:00:00Z",
        end: "2030-01-08T20:30:00Z",
        status: "scheduled",
      }),
    },
  ]);
  const approve = await handle(
    new Request(
      "http://localhost/api/v1/weekly-plans/" + plan.id + "/approve",
      {
        method: "POST",
        headers: { ...headers, "idempotency-key": "changed-calendar-approval" },
        body: JSON.stringify({ expectedVersion: plan.version }),
      },
    ),
    store,
    ["weekly-plans", plan.id, "approve"],
  );
  assert.equal(approve.status, 412);
});

test("curriculum approval rejects newer target changes rather than overwriting them", async () => {
  const { store, unit } = await setup();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  const headers = {
    authorization: "Bearer " + "a".repeat(64),
    "content-type": "application/json",
  };
  const request = await handle(
    new Request("http://localhost/api/v1/curriculum-proposals", {
      method: "POST",
      headers: { ...headers, "idempotency-key": "curriculum-plan" },
      body: JSON.stringify({
        goalId: "goal",
        summary: "Rename the unit",
        proposedChanges: [
          {
            entityType: "unit",
            entityId: "unit",
            operation: "patch",
            data: { title: "Proposed title" },
          },
        ],
      }),
    }),
    store,
    ["curriculum-proposals"],
  );
  assert.equal(request.status, 201);
  const plan = await request.json();
  await store.commit([
    {
      doc: record("unit", { ...unit, title: "Newer title" }, unit),
      previous: unit,
    },
  ]);
  const result = await handle(
    new Request(
      "http://localhost/api/v1/curriculum-proposals/" + plan.id + "/apply",
      {
        method: "POST",
        headers: { ...headers, "idempotency-key": "apply-curriculum" },
        body: JSON.stringify({ expectedVersion: plan.version }),
      },
    ),
    store,
    ["curriculum-proposals", plan.id, "apply"],
  );
  assert.equal(result.status, 412);
  assert.equal(
    (await store.all()).find((x) => x.id === "unit")!.title,
    "Newer title",
  );
});
test("reviewed curriculum changes cannot create prerequisite cycles", async () => {
  const { store, unit } = await setup();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  const next = record("unit", {
    ...unit,
    id: "unit-two",
    title: "Second",
    order: 1,
    prerequisites: ["unit"],
  });
  await store.commit([{ doc: next }]);
  const headers = {
    authorization: "Bearer " + "a".repeat(64),
    "content-type": "application/json",
  };
  const request = await handle(
    new Request("http://localhost/api/v1/curriculum-proposals", {
      method: "POST",
      headers: { ...headers, "idempotency-key": "cycle-plan" },
      body: JSON.stringify({
        goalId: "goal",
        summary: "Invalid dependency",
        proposedChanges: [
          {
            entityType: "unit",
            entityId: "unit",
            operation: "patch",
            data: { prerequisites: ["unit-two"] },
          },
        ],
      }),
    }),
    store,
    ["curriculum-proposals"],
  );
  const plan = await request.json();
  const result = await handle(
    new Request(
      "http://localhost/api/v1/curriculum-proposals/" + plan.id + "/apply",
      {
        method: "POST",
        headers: { ...headers, "idempotency-key": "apply-cycle" },
        body: JSON.stringify({ expectedVersion: plan.version }),
      },
    ),
    store,
    ["curriculum-proposals", plan.id, "apply"],
  );
  assert.equal(result.status, 422);
  assert.deepEqual(
    (await store.all()).find((x) => x.id === "unit")!.prerequisites,
    [],
  );
});
test("a valid curriculum proposal applies and preserves recorded completion", async () => {
  const { store, unit } = await setup();
  await command(store, actor, "prior-completion", report(unit.version), (d) =>
    learningReport(d, actor, report(unit.version)),
  );
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  const headers = {
    authorization: "Bearer " + "a".repeat(64),
    "content-type": "application/json",
  };
  const request = await handle(
    new Request("http://localhost/api/v1/curriculum-proposals", {
      method: "POST",
      headers: { ...headers, "idempotency-key": "rename-plan" },
      body: JSON.stringify({
        goalId: "goal",
        summary: "Rename",
        proposedChanges: [
          {
            entityType: "unit",
            entityId: "unit",
            operation: "patch",
            data: { title: "Updated title" },
          },
        ],
      }),
    }),
    store,
    ["curriculum-proposals"],
  );
  const plan = await request.json();
  const response = await handle(
    new Request(
      "http://localhost/api/v1/curriculum-proposals/" + plan.id + "/apply",
      {
        method: "POST",
        headers: { ...headers, "idempotency-key": "rename-apply" },
        body: JSON.stringify({ expectedVersion: plan.version }),
      },
    ),
    store,
    ["curriculum-proposals", plan.id, "apply"],
  );
  assert.equal(response.status, 201);
  assert.equal(progress("goal", await store.all()).completedUnits, 1);
});

test("partial event edits preserve omitted location and notes defaults", async () => {
  const store = new MemoryStore();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  const event = record("event", {
    id: "event-detail",
    title: "Example trip",
    start: "2030-01-01T20:00:00Z",
    end: "2030-01-01T22:00:00Z",
    timezone: "UTC",
    location: "Example airport",
    notes: "Keep preparation notes.",
    status: "scheduled",
  });
  await store.commit([{ doc: event }]);
  const response = await handle(
    new Request("http://localhost/api/v1/events/event-detail", {
      method: "PATCH",
      headers: {
        authorization: "Bearer " + "a".repeat(64),
        "content-type": "application/json",
        "idempotency-key": "edit-end-zone",
      },
      body: JSON.stringify({
        expectedVersion: event.version,
        endTimezone: "America/Denver",
      }),
    }),
    store,
    ["events", "event-detail"],
  );
  assert.equal(response.status, 200);
  const edited = await response.json();
  assert.equal(edited.location, "Example airport");
  assert.equal(edited.notes, "Keep preparation notes.");
  assert.equal(edited.endTimezone, "America/Denver");
});
test("partial goal title edits preserve paused status and existing criteria", async () => {
  const store = new MemoryStore();
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  const goal = record("goal", {
    id: "goal-detail",
    title: "Example",
    description: "Keep context",
    status: "paused",
    successCriteria: "Keep outcome",
    criteria: [{ id: "criterion", label: "Keep criterion", met: false }],
  });
  await store.commit([{ doc: goal }]);
  const response = await handle(
    new Request("http://localhost/api/v1/goals/goal-detail", {
      method: "PATCH",
      headers: {
        authorization: "Bearer " + "a".repeat(64),
        "content-type": "application/json",
        "idempotency-key": "rename-goal",
      },
      body: JSON.stringify({ expectedVersion: goal.version, title: "Renamed" }),
    }),
    store,
    ["goals", "goal-detail"],
  );
  assert.equal(response.status, 200);
  const edited = await response.json();
  assert.equal(edited.status, "paused");
  assert.equal(edited.description, "Keep context");
  assert.equal(edited.successCriteria, "Keep outcome");
  assert.equal(edited.criteria.length, 1);
});
