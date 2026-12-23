import test from "node:test";
import assert from "node:assert/strict";
import { DateTime } from "luxon";
import { renderDailyEmail } from "../lib/email-template";
import { deliverEmail, EmailTransport } from "../lib/email-delivery";
import { MemoryStore, record } from "../lib/store";
import { handle } from "../lib/service";
import { digest } from "../lib/auth";
const briefing = {
  date: "2030-01-01",
  timezone: "UTC",
  today: [
    {
      title: "Example meeting",
      start: "2030-01-01T20:00:00Z",
      end: "2030-01-01T21:00:00Z",
      location: "Online",
      status: "scheduled",
    },
  ],
  upcoming: [
    {
      title: "Example trip",
      start: "2030-01-03T10:00:00Z",
      location: "Example airport",
      status: "scheduled",
    },
  ],
  prepareAhead: [{ title: "Pack luggage", dueDate: "2030-01-01" }],
  goals: [
    {
      title: "Build a service",
      completedUnits: 2,
      totalUnits: 4,
      completedMilestones: 1,
      totalMilestones: 3,
      nextUnit: { title: "Next lesson", durationMinutes: 30 },
    },
  ],
  overdue: [],
  retrievedAt: "2030-01-01T06:00:00Z",
};
function configure() {
  process.env.EMAIL_CONNECTION_STRING =
    "endpoint=https://example.communication.azure.com/;accesskey=example";
  process.env.EMAIL_SENDER_ADDRESS = "sender@example.com";
  process.env.DAILY_EMAIL_TO = "recipient@example.com";
  process.env.PUBLIC_APP_URL = "https://example.com";
  process.env.EMAIL_TIMEZONE = "UTC";
  process.env.OWNER_TOKEN_HASH = digest("a".repeat(64));
  process.env.SESSION_SECRET = "s".repeat(64);
}
async function queue(store: MemoryStore, extra: any = {}) {
  const content = renderDailyEmail(briefing, "https://example.com");
  const doc = record("emailNotification", {
    id: "email-test",
    date: briefing.date,
    timezone: "UTC",
    ...content,
    operationId: "00000000-0000-4000-8000-000000000001",
    state: "queued",
    attempts: 0,
    ...extra,
  });
  await store.commit([{ doc }]);
  return doc;
}
test("HTML and text email include app links, preparation, time, and progress", () => {
  const email = renderDailyEmail(briefing, "https://example.com");
  assert.ok(email.html.includes("Open Life Builder"));
  assert.ok(
    email.html.includes('href="https://example.com/apps/life-builder"'),
  );
  assert.ok(
    email.plainText.includes(
      "Open Life Builder: https://example.com/apps/life-builder",
    ),
  );
  assert.ok(email.html.includes("Pack luggage"));
  assert.ok(email.html.includes("DUE TODAY"));
  assert.ok(email.html.includes("2/4 required learning units"));
  assert.ok(!email.html.includes("<script"));
});
test("untrusted titles and locations are escaped in email HTML", () => {
  const email = renderDailyEmail(
    {
      ...briefing,
      today: [
        {
          ...briefing.today[0],
          title: "<img src=x onerror=alert(1)>",
          location: "<script>alert(1)</script>",
        },
      ],
    },
    "https://example.com",
  );
  assert.ok(email.html.includes("&lt;img"));
  assert.ok(!email.html.includes("<img src=x"));
  assert.ok(!email.html.includes("<script>"));
  assert.throws(() => renderDailyEmail(briefing, "javascript:alert(1)"));
});
test("persisted delivery deduplication sends once and disables tracking", async () => {
  configure();
  const store = new MemoryStore();
  const doc = await queue(store);
  let calls = 0;
  const transport: EmailTransport = {
    async send(message, id, resume, onResume) {
      calls++;
      assert.equal(message.disableUserEngagementTracking, true);
      assert.equal(message.recipients.to![0].address, "recipient@example.com");
      await onResume("saved-poller");
      return { id, status: "Succeeded" };
    },
  };
  const first = await deliverEmail(store, doc.id, transport);
  const second = await deliverEmail(store, doc.id, transport);
  assert.equal(first.status, "accepted");
  assert.equal(second.alreadySent, true);
  assert.equal(calls, 1);
  assert.equal((await store.all())[0].resumeToken, "saved-poller");
});
test("active delivery lease prevents a second sender", async () => {
  configure();
  const store = new MemoryStore();
  await queue(store, {
    state: "sending",
    leaseId: "another-worker",
    leaseUntil: Date.now() + 60000,
  });
  let calls = 0;
  const response = await deliverEmail(store, "email-test", {
    async send() {
      calls++;
      return { id: "x", status: "Succeeded" };
    },
  });
  assert.equal(response.status, "pending");
  assert.equal(calls, 0);
});
test("a transient failure retains the operation ID and resumes safely", async () => {
  configure();
  const store = new MemoryStore();
  const doc = await queue(store);
  let calls = 0;
  const ids: string[] = [];
  const transport: EmailTransport = {
    async send(message, id, resume, onResume) {
      calls++;
      ids.push(id);
      if (calls === 1) {
        await onResume("resume-existing");
        throw new Error("Transient failure");
      }
      assert.equal(resume, "resume-existing");
      return { id, status: "Succeeded" };
    },
  };
  await assert.rejects(
    () => deliverEmail(store, doc.id, transport),
    (e: any) => e.status === 503,
  );
  assert.equal((await store.all())[0].state, "retryable");
  assert.equal(
    (await deliverEmail(store, doc.id, transport)).status,
    "accepted",
  );
  assert.equal(ids[0], ids[1]);
});
test("email sending is scoped and rejects caller-provided destinations", async () => {
  configure();
  const store = new MemoryStore();
  const token = "b".repeat(64);
  await store.commit([
    {
      doc: record("agent", {
        id: "tutor",
        goalIds: ["*"],
        permissions: ["learning:read", "assistant:read"],
        tokenHash: digest(token),
      }),
    },
  ]);
  const today = DateTime.now().setZone("UTC").toISODate();
  const response = await handle(
    new Request("http://localhost/api/v1/notifications/email", {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "idempotency-key": "denied",
        "content-type": "application/json",
      },
      body: JSON.stringify({ date: today, timezone: "UTC" }),
    }),
    store,
    ["notifications", "email"],
  );
  assert.equal(response.status, 403);
  const invalid = await handle(
    new Request("http://localhost/api/v1/notifications/email", {
      method: "POST",
      headers: {
        authorization: "Bearer " + "a".repeat(64),
        "idempotency-key": "recipient-denied",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        date: today,
        timezone: "UTC",
        to: "other@example.com",
      }),
    }),
    store,
    ["notifications", "email"],
  );
  assert.equal(invalid.status, 400);
});
test("daily send rejects other dates while authenticated preview permits them", async () => {
  configure();
  const store = new MemoryStore();
  const response = await handle(
    new Request("http://localhost/api/v1/notifications/email", {
      method: "POST",
      headers: {
        authorization: "Bearer " + "a".repeat(64),
        "idempotency-key": "future-denied",
        "content-type": "application/json",
      },
      body: JSON.stringify({ date: "2030-01-01", timezone: "UTC" }),
    }),
    store,
    ["notifications", "email"],
  );
  assert.equal(response.status, 422);
  const preview = await handle(
    new Request(
      "http://localhost/api/v1/notifications/email/preview?date=2030-01-01&timezone=UTC",
      { headers: { authorization: "Bearer " + "a".repeat(64) } },
    ),
    store,
    ["notifications", "email", "preview"],
  );
  assert.equal(preview.status, 200);
  assert.ok(preview.headers.get("content-type")!.includes("text/html"));
  assert.ok((await preview.text()).includes("Open Life Builder"));
});

test("owner delivery status exposes no recipient or email body", async () => {
  configure();
  const store = new MemoryStore();
  await queue(store);
  const response = await handle(
    new Request("http://localhost/api/v1/notifications/status", {
      headers: { authorization: "Bearer " + "a".repeat(64) },
    }),
    store,
    ["notifications", "status"],
  );
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.ok(!text.includes("recipient@example.com"));
  assert.ok(!text.includes("<html"));
  const data = JSON.parse(text);
  assert.equal(data.emailConfigured, true);
  assert.equal(data.recent.length, 1);
});

test("travel email preserves airport-local departure and arrival times", () => {
  const data = {
    ...briefing,
    timezone: "America/Los_Angeles",
    today: [
      {
        title: "Example flight",
        start: "2030-01-01T20:00:00-08:00",
        end: "2030-01-01T23:00:00-07:00",
        timezone: "America/Los_Angeles",
        endTimezone: "America/Denver",
        location: "Example airports",
        status: "scheduled",
      },
    ],
  };
  const email = renderDailyEmail(data, "https://example.com");
  assert.ok(email.html.includes("8:00 PM PST"));
  assert.ok(email.html.includes("11:00 PM MST"));
  assert.ok(email.html.includes("1 commitment"));
  assert.ok(email.plainText.includes("11:00 PM MST"));
});
