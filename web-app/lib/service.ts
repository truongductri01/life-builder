import { attemptLogin } from "./login-guard";
import { renderDailyEmail } from "./email-template";
import { deliverEmail, emailConfigured } from "./email-delivery";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { DateTime } from "luxon";
import { z } from "zod";
import {
  ApiError,
  Doc,
  schemas,
  required,
  checkVersion,
  progress,
} from "./model";
import { Store, Change, record } from "./store";
import {
  Actor,
  authenticate,
  digest,
  onlyOwner,
  permit,
  publicDoc,
  session,
} from "./auth";
import { calendar, date, range } from "./calendar";
const owner = "owner";
const sessions = new Map<string, { count: number; reset: number }>();
const reply = (
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      ...headers,
    },
  });
const visible = (actor: Actor, doc: Doc) =>
  actor.owner ||
  actor.goalIds.includes("*") ||
  Boolean(doc.goalId && actor.goalIds.includes(doc.goalId));
const find = (docs: Doc[], id: string, type?: string) =>
  required(
    docs.find((x) => x.id === id),
    type,
  );
function parent(docs: Doc[], data: any) {
  find(docs, data.goalId, "goal");
  if (
    data.milestoneId &&
    find(docs, data.milestoneId, "milestone").goalId !== data.goalId
  )
    throw new ApiError(
      422,
      "RELATIONSHIP_MISMATCH",
      "The milestone belongs to another goal.",
    );
  if (
    data.learningUnitId &&
    find(docs, data.learningUnitId, "unit").goalId !== data.goalId
  )
    throw new ApiError(
      422,
      "RELATIONSHIP_MISMATCH",
      "The unit belongs to another goal.",
    );
}
async function body(request: Request) {
  const raw = await request.text();
  if (raw.length > 256000)
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Use a smaller command.");
  try {
    return JSON.parse(raw);
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Supply a JSON object.");
  }
}
export async function command(
  store: Store,
  actor: Actor,
  key: string | null,
  payload: unknown,
  run: (docs: Doc[]) => { changes: Change[]; result: any },
) {
  if (!key || key.length > 200)
    throw new ApiError(
      400,
      "IDEMPOTENCY_KEY_REQUIRED",
      "Supply a stable Idempotency-Key for this logical command.",
    );
  const commandId = "cmd-" + digest(actor.id + ":" + key),
    hash = digest(JSON.stringify(payload));
  for (let attempt = 0; attempt < 3; attempt++) {
    const docs = await store.all(),
      existing = docs.find((x) => x.id === commandId);
    if (existing) {
      if (existing.requestHash !== hash)
        throw new ApiError(
          409,
          "IDEMPOTENCY_KEY_REUSED",
          "This key was already used for another request.",
        );
      return existing.result?.agent && (payload as any).path === "agents"
        ? {
            ...existing.result,
            token: createHmac("sha256", process.env.SESSION_SECRET!)
              .update(actor.id + ":" + key)
              .digest("hex"),
          }
        : existing.result;
    }
    const operation = run(docs);
    const audit = record("command", {
      id: commandId,
      actorId: actor.id,
      recordedAt: new Date().toISOString(),
      requestHash: hash,
      result: operation.result?.token
        ? { agent: operation.result.agent }
        : operation.result,
    });
    try {
      await store.commit([...operation.changes, { doc: audit }]);
      return operation.result;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 412) || attempt === 2)
        throw e;
    }
  }
  throw new ApiError(503, "COMMAND_FAILED", "Retry with the same key.");
}
function validateCurriculum(goalId: string, docs: Doc[]) {
  const units = docs.filter((x) => x.type === "unit" && x.goalId === goalId),
    visited = new Set<string>(),
    active = new Set<string>();
  for (const unit of units)
    for (const id of unit.prerequisites) {
      const prerequisite = find(docs, id, "unit");
      if (prerequisite.goalId !== goalId)
        throw new ApiError(
          422,
          "INVALID_PREREQUISITE",
          "Prerequisites must belong to the same goal.",
        );
    }
  function visit(unit: Doc) {
    if (active.has(unit.id))
      throw new ApiError(
        422,
        "CYCLIC_PREREQUISITE",
        "Learning prerequisites must not contain cycles.",
      );
    if (visited.has(unit.id)) return;
    active.add(unit.id);
    for (const id of unit.prerequisites) visit(find(docs, id, "unit"));
    active.delete(unit.id);
    visited.add(unit.id);
  }
  units.forEach(visit);
}
function evaluateUnit(unit: Doc, reports: Doc[]) {
  const corrected = new Set(
    reports
      .filter((r) => r.kind === "correction")
      .map((r) => r.correctsUpdateId),
  );
  const effective = reports
    .filter((r) => !corrected.has(r.id))
    .sort(
      (a, b) =>
        (a.sequence || 0) - (b.sequence || 0) ||
        a.recordedAt.localeCompare(b.recordedAt),
    );
  let status = unit.importedCompleted ? "completed" : "not_started",
    blocked = false;
  for (const report of effective) {
    const kind =
      report.kind === "correction" ? report.replacementKind : report.kind;
    if (kind === "completed") status = "completed";
    else if (kind === "started" && status !== "completed") status = "started";
    else if (kind === "partial" && status !== "completed") status = "partial";
    if (kind === "blocked") blocked = true;
    if (kind === "unblocked" || kind === "completed") blocked = false;
  }
  return { status, blocked };
}
export function learningReport(docs: Doc[], actor: Actor, raw: unknown) {
  const data = schemas.update.parse(raw);
  permit(actor, "learning:report", data.goalId);
  parent(docs, data);
  const unit = find(docs, data.learningUnitId, "unit");
  if (unit.milestoneId !== data.milestoneId)
    throw new ApiError(
      422,
      "RELATIONSHIP_MISMATCH",
      "The learning unit belongs to another milestone.",
    );
  checkVersion(unit, data.expectedUnitVersion);
  const event = data.occurrenceId
    ? find(docs, data.occurrenceId, "event")
    : null;
  if (
    event &&
    (event.goalId !== data.goalId || event.learningUnitId !== unit.id)
  )
    throw new ApiError(
      422,
      "RELATIONSHIP_MISMATCH",
      "The occurrence does not match the reported learning unit.",
    );
  if (data.kind === "correction") {
    const previous = find(docs, data.correctsUpdateId || "", "learningUpdate");
    if (previous.learningUnitId !== unit.id || !data.replacementKind)
      throw new ApiError(
        422,
        "INVALID_CORRECTION",
        "Reference a report for this unit and supply replacementKind.",
      );
    if (!actor.owner && previous.actorId !== actor.id)
      throw new ApiError(
        403,
        "CORRECTION_DENIED",
        "Agents can correct only their own reports.",
      );
    if (
      docs.some(
        (x) =>
          x.type === "learningUpdate" && x.correctsUpdateId === previous.id,
      )
    )
      throw new ApiError(
        409,
        "ALREADY_CORRECTED",
        "Correct the latest replacement report instead.",
      );
  } else if (data.correctsUpdateId || data.replacementKind)
    throw new ApiError(
      422,
      "INVALID_CORRECTION",
      "Correction fields require kind correction.",
    );
  const effectiveKind =
    data.kind === "correction" ? data.replacementKind : data.kind;
  if (effectiveKind === "completed") {
    if (
      (unit.criteria || []).some(
        (c: any) =>
          !data.evidence.some(
            (e) => e.criterionId === c.id && e.result === "met",
          ),
      )
    )
      throw new ApiError(
        422,
        "CRITERIA_UNMET",
        "Include evidence for every required completion criterion.",
      );
    if (
      unit.prerequisites.some(
        (id: string) => find(docs, id, "unit").status !== "completed",
      )
    )
      throw new ApiError(
        409,
        "PREREQUISITE_INCOMPLETE",
        "Complete prerequisite units first.",
      );
  }
  if (
    data.evidence.some(
      (e) => !(unit.criteria || []).some((c: any) => c.id === e.criterionId),
    )
  )
    throw new ApiError(
      422,
      "UNKNOWN_CRITERION",
      "Evidence references an unknown criterion.",
    );
  const report = record("learningUpdate", {
    ...data,
    sequence: (unit.reportSequence || 0) + 1,
    actorId: actor.id,
    recordedAt: new Date().toISOString(),
  });
  const projection = evaluateUnit(unit, [
    ...docs.filter(
      (x) => x.type === "learningUpdate" && x.learningUnitId === unit.id,
    ),
    report,
  ]);
  const updated = record(
    "unit",
    {
      ...unit,
      ...projection,
      reportSequence: report.sequence,
      lastUpdateId: report.id,
    },
    unit,
  );
  const changed = docs.map((x) => (x.id === unit.id ? updated : x));
  const p = progress(data.goalId, changed);
  const changes: Change[] = [{ doc: report }, { doc: updated, previous: unit }];
  if (event && (data.kind === "skipped" || effectiveKind === "completed"))
    changes.push({
      doc: record(
        "event",
        { ...event, status: data.kind === "skipped" ? "skipped" : "completed" },
        event,
      ),
      previous: event,
    });
  if (data.kind === "correction") {
    const original = find(docs, data.correctsUpdateId!, "learningUpdate");
    const originalEvent = original.occurrenceId
      ? docs.find((x) => x.id === original.occurrenceId && x.type === "event")
      : null;
    if (originalEvent && !changes.some((c) => c.doc.id === originalEvent.id)) {
      const stillCompleted = [
        ...docs.filter((x) => x.type === "learningUpdate"),
        report,
      ].some(
        (x) =>
          x.occurrenceId === originalEvent.id &&
          x.kind === "completed" &&
          x.id !== original.id &&
          !docs.some((c) => c.correctsUpdateId === x.id),
      );
      changes.push({
        doc: record(
          "event",
          {
            ...originalEvent,
            status: stillCompleted ? "completed" : "scheduled",
          },
          originalEvent,
        ),
        previous: originalEvent,
      });
    }
  }
  return {
    changes,
    result: {
      update: publicDoc(report),
      unit: publicDoc(updated),
      progress: p,
      nextUnit: p.nextUnit,
    },
  };
}
export async function handle(
  request: Request,
  store: Store,
  segments: string[],
): Promise<Response> {
  const path = segments.join("/"),
    method = request.method,
    url = new URL(request.url),
    requestId = randomUUID();
  try {
    if (path === "health" && method === "GET")
      return reply({ status: "ok", version: "0.1.0" });
    if (path === "auth/session" && method === "POST") {
      const ip =
        request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
      const now = Date.now();
      if (sessions.size > 2000) sessions.clear();
      const attempts = sessions.get(ip);
      if (attempts && attempts.reset > now && attempts.count >= 15)
        throw new ApiError(
          429,
          "TRY_LATER",
          "Too many sign-in attempts. Try again in 15 minutes.",
        );
      sessions.set(ip, {
        count: attempts && attempts.reset > now ? attempts.count + 1 : 1,
        reset: attempts && attempts.reset > now ? attempts.reset : now + 900000,
      });
      const data = z
        .object({ token: z.string().min(4).max(500) })
        .parse(await body(request));
      await attemptLogin(store, data.token);
      const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
      return reply({ authenticated: true }, 200, {
        "set-cookie":
          "life_session=" +
          session() +
          "; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800" +
          secure,
      });
    }
    if (path === "auth/logout" && method === "POST")
      return reply({ authenticated: false }, 200, {
        "set-cookie":
          "life_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" +
          (process.env.NODE_ENV === "production" ? "; Secure" : ""),
      });
    if (
      path === "auth/session" &&
      method === "GET" &&
      !request.headers.get("authorization")?.startsWith("Bearer ")
    ) {
      const actor = authenticate(request, []);
      return reply({
        authenticated: true,
        actorId: actor.id,
        owner: actor.owner,
      });
    }
    const docs = await store.all();
    const actor = authenticate(request, docs);
    if (path === "auth/session" && method === "GET")
      return reply({
        authenticated: true,
        actorId: actor.id,
        owner: actor.owner,
      });
    async function currentBriefing(dateValue: string, timezone: string) {
      const target = new URL(request.url);
      target.pathname = "/api/v1/assistant/briefing";
      target.search = new URLSearchParams({
        date: dateValue,
        timezone,
      }).toString();
      const response = await handle(
        new Request(target.toString(), { headers: request.headers }),
        store,
        ["assistant", "briefing"],
      );
      if (!response.ok)
        throw new ApiError(
          response.status,
          "BRIEFING_UNAVAILABLE",
          "Could not retrieve current briefing data.",
        );
      return response.json();
    }
    if (path === "notifications/email/preview" && method === "GET") {
      permit(actor, "notifications:send");
      const timezone =
        process.env.EMAIL_TIMEZONE || url.searchParams.get("timezone") || "UTC";
      const dateValue =
        url.searchParams.get("date") ||
        DateTime.now().setZone(timezone).toISODate()!;
      z.iso.date().parse(dateValue);
      const template = renderDailyEmail(
        await currentBriefing(dateValue, timezone),
        process.env.PUBLIC_APP_URL || new URL(request.url).origin,
      );
      return new Response(template.html, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "content-security-policy":
            "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
        },
      });
    }
    if (path === "notifications/status" && method === "GET") {
      onlyOwner(actor);
      return reply({
        emailConfigured: emailConfigured(),
        timezone: process.env.EMAIL_TIMEZONE || "UTC",
        date: DateTime.now()
          .setZone(process.env.EMAIL_TIMEZONE || "UTC")
          .toISODate(),
        recent: docs
          .filter((x) => x.type === "emailNotification")
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 10)
          .map((x) => ({
            id: x.id,
            date: x.date,
            status: x.state,
            acceptedAt: x.acceptedAt || null,
          })),
      });
    }
    if (method === "GET") {
      if (path === "goals") {
        permit(actor, "learning:read");
        return reply(
          docs
            .filter(
              (x) =>
                x.type === "goal" &&
                (actor.owner ||
                  actor.goalIds.includes("*") ||
                  actor.goalIds.includes(x.id)),
            )
            .map((g) => ({ ...publicDoc(g), ...progress(g.id, docs) })),
        );
      }
      if (path.startsWith("goals/")) {
        const g = find(docs, segments[1], "goal");
        permit(actor, "learning:read", g.id);
        return reply({ ...publicDoc(g), ...progress(g.id, docs) });
      }
      if (path === "agent/context") {
        const goalId = url.searchParams.get("goalId") || "";
        permit(actor, "learning:read", goalId);
        const g = find(docs, goalId, "goal");
        return reply({
          goal: publicDoc(g),
          ...progress(g.id, docs),
          sessions: docs
            .filter(
              (x) =>
                x.type === "event" &&
                x.goalId === g.id &&
                x.start >= new Date().toISOString(),
            )
            .map(publicDoc),
          latestUpdates: docs
            .filter(
              (x) =>
                ["learningUpdate", "milestoneUpdate"].includes(x.type) &&
                x.goalId === g.id,
            )
            .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
            .slice(0, 30)
            .map(publicDoc),
          retrievedAt: new Date().toISOString(),
        });
      }
      if (path === "learning-updates") {
        const goalId = url.searchParams.get("goalId") || "";
        permit(actor, "learning:read", goalId);
        find(docs, goalId, "goal");
        const cursor = Number(url.searchParams.get("cursor") || 0);
        if (!Number.isInteger(cursor) || cursor < 0)
          throw new ApiError(
            400,
            "INVALID_CURSOR",
            "Use the nextCursor returned by the previous response.",
          );
        const items = docs
          .filter((x) => x.type === "learningUpdate" && x.goalId === goalId)
          .sort(
            (a, b) =>
              b.recordedAt.localeCompare(a.recordedAt) ||
              b.id.localeCompare(a.id),
          );
        return reply({
          items: items.slice(cursor, cursor + 50).map(publicDoc),
          nextCursor: cursor + 50 < items.length ? String(cursor + 50) : null,
        });
      }
      if (path === "calendar") {
        permit(
          actor,
          actor.permissions.includes("assistant:read")
            ? "assistant:read"
            : "learning:read",
        );
        const timezone = url.searchParams.get("timezone") || "UTC",
          from = url.searchParams.get("from") || "",
          to = url.searchParams.get("to") || "";
        const events = await calendar(store, from, to, timezone);
        const fresh = await store.all();
        return reply({
          events: events.filter((e) => visible(actor, e)).map(publicDoc),
          preparations: fresh
            .filter(
              (x) =>
                x.type === "preparation" &&
                events.some((e) => e.id === x.eventId && visible(actor, e)),
            )
            .map(publicDoc),
          retrievedAt: new Date().toISOString(),
        });
      }
      if (path === "assistant/briefing") {
        permit(actor, "assistant:read");
        const timezone = url.searchParams.get("timezone") || "UTC",
          today =
            url.searchParams.get("date") ||
            DateTime.now().setZone(timezone).toISODate()!;
        const local = date(today, timezone).startOf("day"),
          to = local.plus({ days: 14 }).toISODate()!;
        const events = (await calendar(store, today, to, timezone)).filter(
          (e) => visible(actor, e),
        );
        const fresh = await store.all();
        const goals = fresh.filter(
          (x) =>
            x.type === "goal" &&
            (actor.owner ||
              actor.goalIds.includes("*") ||
              actor.goalIds.includes(x.id)),
        );
        return reply({
          date: today,
          timezone,
          today: events
            .filter((x) => date(x.start, timezone).toISODate() === today)
            .map(publicDoc),
          upcoming: events
            .filter((x) => date(x.start, timezone).toISODate() !== today)
            .map(publicDoc),
          prepareAhead: fresh
            .filter(
              (x) =>
                x.type === "preparation" &&
                !x.completed &&
                events.some((e) => e.id === x.eventId),
            )
            .map(publicDoc),
          goals: goals.map((x) => ({
            ...publicDoc(x),
            ...progress(x.id, fresh),
          })),
          latestUpdates: fresh
            .filter(
              (x) =>
                ["learningUpdate", "milestoneUpdate"].includes(x.type) &&
                visible(actor, x),
            )
            .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
            .slice(0, 20)
            .map(publicDoc),
          overdue: fresh
            .filter(
              (x) =>
                x.type === "event" &&
                x.status === "scheduled" &&
                x.end < local.toUTC().toISO()! &&
                visible(actor, x),
            )
            .slice(-30)
            .map(publicDoc),
          retrievedAt: new Date().toISOString(),
        });
      }
      if (
        [
          "schedules",
          "agents",
          "weekly-plans",
          "curriculum-proposals",
          "preparations",
        ].includes(path)
      ) {
        onlyOwner(actor);
        const type = (
          {
            schedules: "schedule",
            agents: "agent",
            "weekly-plans": "weeklyPlan",
            "curriculum-proposals": "curriculumProposal",
            preparations: "preparation",
          } as Record<string, string>
        )[path];
        return reply(docs.filter((x) => x.type === type).map(publicDoc));
      }
      throw new ApiError(404, "NOT_FOUND", "Endpoint not found.");
    }
    const raw = await body(request),
      key = request.headers.get("idempotency-key");
    if (path === "notifications/email" && method === "POST") {
      permit(actor, "notifications:send");
      permit(actor, "assistant:read");
      const input = z
        .object({ date: z.iso.date(), timezone: z.string().max(80) })
        .strict()
        .parse(raw);
      if (!emailConfigured())
        throw new ApiError(
          503,
          "EMAIL_NOT_CONFIGURED",
          "Email delivery is not configured.",
        );
      const zone = process.env.EMAIL_TIMEZONE || input.timezone;
      const currentDate = DateTime.now().setZone(zone).toISODate();
      if (!currentDate || input.timezone !== zone || input.date !== currentDate)
        throw new ApiError(
          422,
          "EMAIL_DATE_MISMATCH",
          "Daily email can be sent only for today in the configured timezone. Use preview for another date.",
        );
      const id =
        "email-daily-" +
        input.date +
        "-" +
        digest(process.env.DAILY_EMAIL_TO!).slice(0, 16);
      const content = renderDailyEmail(
        await currentBriefing(input.date, zone),
        process.env.PUBLIC_APP_URL!,
      );
      await command(
        store,
        actor,
        key,
        { method, path, body: input },
        (fresh) => {
          const existing = fresh.find((x) => x.id === id);
          if (existing) return { changes: [], result: { id } };
          const doc = record("emailNotification", {
            id,
            ...input,
            ...content,
            state: "queued",
            operationId: randomUUID(),
            actorId: actor.id,
            createdAt: new Date().toISOString(),
            attempts: 0,
          });
          return { changes: [{ doc }], result: { id } };
        },
      );
      const delivery = await deliverEmail(store, id);
      return reply(delivery, delivery.status === "pending" ? 202 : 200);
    }
    const result = await command(
      store,
      actor,
      key,
      { method, path, body: raw },
      (fresh) => {
        if (path === "learning-updates" || path === "completions")
          return learningReport(
            fresh,
            actor,
            path === "completions" ? { ...raw, kind: "completed" } : raw,
          );
        if (path === "milestone-updates") {
          const data = schemas.milestoneUpdate.parse(raw);
          permit(actor, "milestone:report", data.goalId);
          parent(fresh, data);
          const milestone = find(fresh, data.milestoneId, "milestone");
          checkVersion(milestone, data.expectedMilestoneVersion);
          if (
            data.criteriaResults.some(
              (c) =>
                !milestone.criteria.some((v: any) => v.id === c.criterionId),
            )
          )
            throw new ApiError(
              422,
              "UNKNOWN_CRITERION",
              "Use a saved milestone criterion ID.",
            );
          if (data.kind !== "criteria" && data.criteriaResults.length)
            throw new ApiError(
              422,
              "INVALID_UPDATE",
              "Criterion changes require kind criteria.",
            );
          const report = record("milestoneUpdate", {
            ...data,
            actorId: actor.id,
            recordedAt: new Date().toISOString(),
          });
          const updated = record(
            "milestone",
            {
              ...milestone,
              blocked:
                data.kind === "blocked"
                  ? true
                  : data.kind === "unblocked"
                    ? false
                    : milestone.blocked || false,
              criteria: milestone.criteria.map((c: any) => ({
                ...c,
                met:
                  data.criteriaResults.find((x) => x.criterionId === c.id)
                    ?.met ?? c.met,
              })),
            },
            milestone,
          );
          return {
            changes: [{ doc: report }, { doc: updated, previous: milestone }],
            result: {
              update: publicDoc(report),
              milestone: publicDoc(updated),
              progress: progress(
                data.goalId,
                fresh.map((x) => (x.id === updated.id ? updated : x)),
              ),
            },
          };
        }
        if (path === "curriculum-proposals") {
          const data = z
            .object({
              goalId: z.string(),
              summary: z.string().min(1).max(4000),
              proposedChanges: z
                .array(
                  z.object({
                    entityType: z.enum(["goal", "milestone", "unit"]),
                    entityId: z.string().optional(),
                    operation: z.enum(["create", "patch"]),
                    data: z.record(z.string(), z.unknown()),
                  }),
                )
                .min(1)
                .max(30),
            })
            .strict()
            .parse(raw);
          permit(actor, "curriculum:propose", data.goalId);
          find(fresh, data.goalId, "goal");
          const targets = data.proposedChanges
            .filter((x) => x.operation === "patch")
            .map((change) => {
              const target = find(
                fresh,
                change.entityId || "",
                change.entityType,
              );
              if (
                (target.type === "goal" ? target.id : target.goalId) !==
                data.goalId
              )
                throw new ApiError(
                  422,
                  "RELATIONSHIP_MISMATCH",
                  "Proposal targets must belong to the assigned goal.",
                );
              return {
                id: target.id,
                type: target.type,
                version: target.version,
              };
            });
          if (new Set(targets.map((x) => x.id)).size !== targets.length)
            throw new ApiError(
              422,
              "DUPLICATE_TARGET",
              "Combine changes for each curriculum target.",
            );
          const doc = record("curriculumProposal", {
            ...data,
            baseVersions: targets,
            status: "proposed",
            actorId: actor.id,
            recordedAt: new Date().toISOString(),
          });
          return { changes: [{ doc }], result: publicDoc(doc) };
        }
        if (path === "weekly-plans/proposals")
          permit(actor, "planning:propose");
        else if (path.startsWith("weekly-plans/") && segments[2] === "approve")
          permit(actor, "planning:approve");
        else onlyOwner(actor);
        if (path === "agents" && method === "POST") {
          const data = schemas.agent.parse(raw);
          for (const goalId of data.goalIds)
            if (goalId !== "*") find(fresh, goalId, "goal");
          const token = createHmac("sha256", process.env.SESSION_SECRET!)
            .update(actor.id + ":" + key)
            .digest("hex");
          const agent = record("agent", {
            ...data,
            tokenHash: digest(token),
            revoked: false,
          });
          return {
            changes: [{ doc: agent }],
            result: { agent: publicDoc(agent), token },
          };
        }
        if (path.startsWith("agents/") && method === "PATCH") {
          const agent = find(fresh, segments[1], "agent");
          checkVersion(agent, raw.expectedVersion);
          const updated = record(
            "agent",
            { ...agent, revoked: z.boolean().parse(raw.revoked) },
            agent,
          );
          return {
            changes: [{ doc: updated, previous: agent }],
            result: publicDoc(updated),
          };
        }
        const createType = (
          {
            goals: "goal",
            milestones: "milestone",
            units: "unit",
            events: "event",
            schedules: "schedule",
            preparations: "preparation",
          } as Record<string, keyof typeof schemas>
        )[path];
        if (createType && method === "POST") {
          const data = (schemas[createType] as z.ZodType<any>).parse(raw);
          if (data.goalId) parent(fresh, data);
          if (createType === "unit") {
            for (const prerequisite of data.prerequisites) {
              const p = find(fresh, prerequisite, "unit");
              if (p.goalId !== data.goalId)
                throw new ApiError(
                  422,
                  "RELATIONSHIP_MISMATCH",
                  "Prerequisites must belong to this goal.",
                );
            }
            data.status = "not_started";
            data.blocked = false;
          }
          if (createType === "event") {
            if (data.endTimezone) date(data.end, data.endTimezone);
            if (
              date(data.end, data.timezone) <= date(data.start, data.timezone)
            )
              throw new ApiError(
                422,
                "INVALID_TIME",
                "End must be after start.",
              );
            data.start = date(data.start, data.timezone).toUTC().toISO();
            data.end = date(data.end, data.timezone).toUTC().toISO();
            data.status = "scheduled";
          }
          if (createType === "schedule") {
            date(data.firstDate, data.timezone);
            if (data.lastDate && data.lastDate < data.firstDate)
              throw new ApiError(
                422,
                "INVALID_DATE",
                "Last date must follow first date.",
              );
          }
          if (createType === "preparation") find(fresh, data.eventId, "event");
          if (createType === "goal" && data.status === "completed")
            throw new ApiError(
              422,
              "PROGRESS_DERIVED",
              "Create goals as active or paused; completion is derived.",
            );
          const doc = record(createType, data);
          if (fresh.some((x) => x.id === doc.id))
            throw new ApiError(409, "ID_EXISTS", "Use a different ID.");
          return { changes: [{ doc }], result: publicDoc(doc) };
        }
        const patchType = (
          {
            goals: "goal",
            milestones: "milestone",
            units: "unit",
            events: "event",
            preparations: "preparation",
          } as Record<string, keyof typeof schemas>
        )[segments[0]];
        if (patchType && segments.length === 2 && method === "PATCH") {
          const existing = find(fresh, segments[1], patchType);
          checkVersion(existing, raw.expectedVersion);
          const { expectedVersion, ...patch } = raw;
          const schema = (schemas[patchType] as any).partial();
          const parsed = schema.parse(patch);
          const values = Object.fromEntries(
            Object.entries(parsed).filter(([key]) => Object.hasOwn(patch, key)),
          ) as Record<string, any>;
          if (
            (values.id && values.id !== existing.id) ||
            (values.goalId && values.goalId !== existing.goalId) ||
            (values.milestoneId && values.milestoneId !== existing.milestoneId)
          )
            throw new ApiError(
              422,
              "IMMUTABLE_LINK",
              "IDs and parent relationships cannot be changed.",
            );
          if (patchType === "goal" && values.status === "completed")
            throw new ApiError(
              422,
              "PROGRESS_DERIVED",
              "Completion is derived from saved criteria.",
            );
          if (patchType === "unit" && values.prerequisites) {
            if (values.prerequisites.includes(existing.id))
              throw new ApiError(
                422,
                "INVALID_PREREQUISITE",
                "A unit cannot depend on itself.",
              );
            for (const id of values.prerequisites) {
              const p = find(fresh, id, "unit");
              if (p.goalId !== existing.goalId)
                throw new ApiError(
                  422,
                  "RELATIONSHIP_MISMATCH",
                  "Prerequisites must belong to this goal.",
                );
            }
            const visited = new Set<string>();
            const reaches = (id: string): boolean => {
              if (id === existing.id) return true;
              if (visited.has(id)) return false;
              visited.add(id);
              return find(fresh, id, "unit").prerequisites.some(reaches);
            };
            if (values.prerequisites.some(reaches))
              throw new ApiError(
                422,
                "CYCLIC_PREREQUISITE",
                "Prerequisites must not contain cycles.",
              );
          }
          const updated = record(
            patchType,
            { ...existing, ...values },
            existing,
          );
          if (patchType === "event") {
            if (updated.endTimezone) date(updated.end, updated.endTimezone);
            if (
              date(updated.end, updated.timezone) <=
              date(updated.start, updated.timezone)
            )
              throw new ApiError(
                422,
                "INVALID_TIME",
                "End must be after start.",
              );
            updated.start = date(updated.start, updated.timezone)
              .toUTC()
              .toISO();
            updated.end = date(updated.end, updated.timezone).toUTC().toISO();
            updated.isException = Boolean(existing.sourceRuleId);
          }
          return {
            changes: [{ doc: updated, previous: existing }],
            result: publicDoc(updated),
          };
        }
        if (path.startsWith("schedules/") && method === "PATCH") {
          const old = find(fresh, segments[1], "schedule");
          checkVersion(old, raw.expectedVersion);
          const { expectedVersion, effectiveFrom, ...input } = raw;
          const effective = z.iso.date().parse(effectiveFrom);
          if (effective < old.firstDate)
            throw new ApiError(
              422,
              "INVALID_DATE",
              "Choose a boundary within this series.",
            );
          const next = schemas.schedule.parse(
            Object.fromEntries(
              Object.entries({
                ...old,
                ...input,
                id: undefined,
                firstDate: effective,
              }).filter(([k]) =>
                Object.keys(schemas.schedule.shape).includes(k),
              ),
            ),
          );
          const closed = record(
            "schedule",
            {
              ...old,
              lastDate: date(effective, old.timezone)
                .minus({ days: 1 })
                .toISODate(),
            },
            old,
          );
          const newRule = record("schedule", next);
          const cancelled = fresh
            .filter(
              (x) =>
                x.type === "event" &&
                x.sourceRuleId === old.id &&
                x.originalLocalDate >= effective &&
                x.status !== "completed",
            )
            .map((e) => ({
              doc: record("event", { ...e, status: "cancelled" }, e),
              previous: e,
            }));
          return {
            changes: [
              { doc: closed, previous: old },
              { doc: newRule },
              ...cancelled,
            ],
            result: {
              previousRule: publicDoc(closed),
              newRule: publicDoc(newRule),
            },
          };
        }
        if (path === "imports" && method === "POST") {
          const data = z
            .object({
              goal: schemas.goal,
              milestones: z.array(schemas.milestone).max(20),
              units: z
                .array(
                  schemas.unit.extend({
                    status: z
                      .enum(["completed", "not_started", "partial", "started"])
                      .default("not_started"),
                    completionEvidence: z.string().max(4000).optional(),
                  }),
                )
                .max(60),
              source: z.record(z.string(), z.unknown()).optional(),
            })
            .strict()
            .parse(raw);
          if (
            !data.goal.id ||
            data.milestones.some((x) => !x.id) ||
            data.units.some((x) => !x.id)
          )
            throw new ApiError(
              422,
              "STABLE_IDS_REQUIRED",
              "Imports require stable entity IDs.",
            );
          const goal = record("goal", { ...data.goal, source: data.source });
          const milestones = data.milestones.map((m) => record("milestone", m));
          const units = data.units.map((u) => {
            if (u.status === "completed" && !u.completionEvidence)
              throw new ApiError(
                422,
                "EVIDENCE_REQUIRED",
                "Imported completions require saved evidence.",
              );
            return record("unit", {
              ...u,
              importedCompleted: u.status === "completed",
              blocked: false,
            });
          });
          const imported = [goal, ...milestones, ...units];
          if (
            new Set(imported.map((x) => x.id)).size !== imported.length ||
            imported.some((x) => fresh.some((d) => d.id === x.id))
          )
            throw new ApiError(
              409,
              "IMPORT_EXISTS",
              "This import conflicts with existing IDs.",
            );
          for (const m of milestones)
            if (m.goalId !== goal.id)
              throw new ApiError(
                422,
                "RELATIONSHIP_MISMATCH",
                "Imported milestones must belong to the goal.",
              );
          for (const unit of units) {
            parent(imported, unit);
            if (
              unit.prerequisites.some(
                (id: string) => !units.some((x) => x.id === id),
              )
            )
              throw new ApiError(
                422,
                "INVALID_PREREQUISITE",
                "Imported prerequisites must exist.",
              );
          }
          validateCurriculum(goal.id, imported);
          return {
            changes: imported.map((doc) => ({ doc })),
            result: { goal: publicDoc(goal), ...progress(goal.id, imported) },
          };
        }
        if (path === "weekly-plans/proposals") {
          const data = z
            .object({
              weekStart: z.iso.date(),
              timezone: z.string(),
              summary: z
                .string()
                .max(4000)
                .default(
                  "Review scheduled commitments and next learning steps.",
                ),
              suggestedSessions: z.array(schemas.event).max(20).default([]),
            })
            .strict()
            .parse(raw);
          const start = date(data.weekStart, data.timezone).startOf("day"),
            end = start.plus({ days: 7 });
          const events = fresh.filter(
            (x) =>
              x.type === "event" &&
              x.status !== "cancelled" &&
              visible(actor, x) &&
              date(x.start, data.timezone) >= start &&
              date(x.start, data.timezone) < end,
          );
          const unitVersions: { id: string; version: string }[] = [];
          const suggestedSessions = data.suggestedSessions.map((input) => {
            if (input.goalId) {
              permit(actor, "planning:propose", input.goalId);
              parent(fresh, input);
            } else if (!actor.owner && !actor.goalIds.includes("*"))
              throw new ApiError(
                403,
                "FORBIDDEN",
                "A scoped agent must link proposed sessions to assigned goals.",
              );
            if (input.endTimezone) date(input.end, input.endTimezone);
            const begin = date(input.start, input.timezone),
              finish = date(input.end, input.timezone);
            if (
              begin < start ||
              begin >= end ||
              finish <= begin ||
              finish > end
            )
              throw new ApiError(
                422,
                "INVALID_TIME",
                "Suggested sessions must fall within the proposed week.",
              );
            if (input.learningUnitId) {
              const unit = find(fresh, input.learningUnitId, "unit");
              unitVersions.push({ id: unit.id, version: unit.version });
            }
            const event = record("event", {
              ...input,
              start: begin.toUTC().toISO(),
              end: finish.toUTC().toISO(),
              status: "scheduled",
              proposalSource: true,
            });
            if (fresh.some((x) => x.id === event.id))
              throw new ApiError(
                409,
                "ID_EXISTS",
                "A suggested occurrence ID already exists.",
              );
            return event;
          });
          if (
            new Set(suggestedSessions.map((x) => x.id)).size !==
            suggestedSessions.length
          )
            throw new ApiError(
              422,
              "DUPLICATE_SESSION",
              "Suggested session IDs must be distinct.",
            );
          const combined = [...events, ...suggestedSessions],
            conflicts: string[][] = [];
          for (let i = 0; i < combined.length; i++)
            for (let j = i + 1; j < combined.length; j++)
              if (
                combined[i].start < combined[j].end &&
                combined[j].start < combined[i].end
              )
                conflicts.push([combined[i].id, combined[j].id]);
          const plan = record("weeklyPlan", {
            weekStart: data.weekStart,
            timezone: data.timezone,
            summary: data.summary,
            status: "proposed",
            events: events.map((e) => ({ id: e.id, version: e.version })),
            suggestedSessions,
            unitVersions,
            conflicts,
            createdAt: new Date().toISOString(),
          });
          return { changes: [{ doc: plan }], result: publicDoc(plan) };
        }
        if (path.startsWith("weekly-plans/") && segments[2] === "approve") {
          const input = z
            .object({
              expectedVersion: z.string(),
              acceptConflicts: z.boolean().default(false),
            })
            .strict()
            .parse(raw);
          const plan = find(fresh, segments[1], "weeklyPlan");
          checkVersion(plan, input.expectedVersion);
          if (plan.status !== "proposed")
            throw new ApiError(
              409,
              "PLAN_ALREADY_APPLIED",
              "This plan is not awaiting approval.",
            );
          const weekStart = date(plan.weekStart, plan.timezone).startOf("day"),
            weekEnd = weekStart.plus({ days: 7 });
          const currentEvents = fresh.filter(
            (x) =>
              x.type === "event" &&
              x.status !== "cancelled" &&
              visible(actor, x) &&
              date(x.start, plan.timezone) >= weekStart &&
              date(x.start, plan.timezone) < weekEnd,
          );
          if (
            currentEvents.length !== plan.events.length ||
            currentEvents.some(
              (x) => !plan.events.some((e: any) => e.id === x.id),
            )
          )
            throw new ApiError(
              412,
              "CALENDAR_CHANGED",
              "Calendar commitments changed; recreate and review the plan.",
            );
          for (const event of plan.events)
            checkVersion(find(fresh, event.id, "event"), event.version);
          for (const unit of plan.unitVersions || []) {
            const current = find(fresh, unit.id, "unit");
            permit(actor, "planning:approve", current.goalId);
            checkVersion(current, unit.version);
          }
          for (const event of plan.suggestedSessions || [])
            if (fresh.some((x) => x.id === event.id))
              throw new ApiError(
                409,
                "SESSION_EXISTS",
                "A proposed occurrence ID now exists; recreate the proposal.",
              );
          if (plan.conflicts.length && !input.acceptConflicts)
            throw new ApiError(
              409,
              "PLAN_CONFLICTS",
              "Resolve conflicts or explicitly accept them.",
            );
          const updated = record(
            "weeklyPlan",
            {
              ...plan,
              status: "approved",
              approvedAt: new Date().toISOString(),
            },
            plan,
          );
          return {
            changes: [
              { doc: updated, previous: plan },
              ...(plan.suggestedSessions || []).map((doc: Doc) => ({
                doc: {
                  ...doc,
                  proposalSource: false,
                  approvedPlanId: plan.id,
                  notes:
                    doc.notes ===
                    "Proposed learning session; awaiting weekly plan approval."
                      ? "Learning session from an approved weekly plan."
                      : doc.notes,
                },
              })),
            ],
            result: publicDoc(updated),
          };
        }
        if (
          path.startsWith("curriculum-proposals/") &&
          segments[2] === "apply"
        ) {
          const proposal = find(fresh, segments[1], "curriculumProposal");
          checkVersion(proposal, raw.expectedVersion);
          if (proposal.status !== "proposed")
            throw new ApiError(
              409,
              "PROPOSAL_APPLIED",
              "This proposal is already applied.",
            );
          if (
            proposal.proposedChanges.some(
              (c: any) => c.operation === "patch",
            ) &&
            !proposal.baseVersions
          )
            throw new ApiError(
              412,
              "PROPOSAL_REFRESH_REQUIRED",
              "Recreate this proposal using current curriculum versions.",
            );
          for (const target of proposal.baseVersions || [])
            checkVersion(find(fresh, target.id, target.type), target.version);
          const working = [...fresh],
            changes: Change[] = [];
          for (const change of proposal.proposedChanges) {
            const kind = change.entityType as "goal" | "milestone" | "unit";
            const previous =
              change.operation === "patch"
                ? find(working, change.entityId, kind)
                : undefined;
            if (
              previous &&
              (kind === "goal" ? previous.id : previous.goalId) !==
                proposal.goalId
            )
              throw new ApiError(
                422,
                "RELATIONSHIP_MISMATCH",
                "Proposal changes must belong to its goal.",
              );
            const values = (schemas[kind] as z.ZodType<any>).parse(
              change.operation === "patch"
                ? Object.fromEntries(
                    Object.entries({ ...previous, ...change.data }).filter(
                      ([k]) =>
                        Object.keys((schemas[kind] as any).shape).includes(k),
                    ),
                  )
                : change.data,
            );
            if (
              previous &&
              (values.id !== previous.id ||
                (kind === "unit" &&
                  values.milestoneId !== previous.milestoneId))
            )
              throw new ApiError(
                422,
                "IMMUTABLE_LINK",
                "Existing IDs and unit parent relationships cannot be changed.",
              );
            if (kind === "goal" && values.status === "completed")
              throw new ApiError(
                422,
                "PROGRESS_DERIVED",
                "Goal completion is derived from the saved learning criteria.",
              );
            const doc = record(
              kind,
              {
                ...previous,
                ...values,
                ...(kind === "unit" && !previous
                  ? { status: "not_started", blocked: false }
                  : {}),
              },
              previous,
            );
            if (
              (kind === "goal" && doc.id !== proposal.goalId) ||
              (kind !== "goal" && doc.goalId !== proposal.goalId)
            )
              throw new ApiError(
                422,
                "RELATIONSHIP_MISMATCH",
                "Proposal changes must stay in the assigned goal.",
              );
            if (kind === "unit") parent(working, doc);
            if (!previous && working.some((x) => x.id === doc.id))
              throw new ApiError(
                409,
                "ID_EXISTS",
                "Proposed ID already exists.",
              );
            working.splice(
              0,
              working.length,
              ...working.filter((x) => x.id !== doc.id),
              doc,
            );
            changes.push({ doc, previous });
          }
          validateCurriculum(proposal.goalId, working);
          const updated = record(
            "curriculumProposal",
            {
              ...proposal,
              status: "applied",
              appliedAt: new Date().toISOString(),
            },
            proposal,
          );
          return {
            changes: [...changes, { doc: updated, previous: proposal }],
            result: publicDoc(updated),
          };
        }
        throw new ApiError(404, "NOT_FOUND", "Endpoint not found.");
      },
    );
    return reply(result, method === "POST" ? 201 : 200, {
      "x-request-id": requestId,
    });
  } catch (error) {
    if (error instanceof z.ZodError)
      return reply(
        {
          error: {
            code: "INVALID_REQUEST",
            message: "Request validation failed.",
            details: error.issues.map((x) => ({
              path: x.path,
              message: x.message,
            })),
            requestId,
          },
        },
        400,
      );
    if (error instanceof ApiError)
      return reply(
        { error: { code: error.code, message: error.message, requestId } },
        error.status,
      );
    console.error(
      JSON.stringify({
        requestId,
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    return reply(
      {
        error: {
          code: "INTERNAL_ERROR",
          message:
            "The service could not complete this request. Retry with the same idempotency key.",
          requestId,
        },
      },
      500,
    );
  }
}
