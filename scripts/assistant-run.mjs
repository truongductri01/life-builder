import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
const { DateTime } = createRequire(import.meta.url)(
  "../web-app/node_modules/luxon",
);
import { LifeClient } from "./api-client.mjs";
function localDate(timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function shift(iso, days) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const [file, mode = "daily"] = process.argv.slice(2);
if (!file || !["daily", "weekly"].includes(mode))
  throw new Error(
    "Usage: node scripts/assistant-run.mjs <private-config.json> [daily|weekly]",
  );
const config = JSON.parse(await readFile(file, "utf8"));
if (!config.knowledgeDir || !config.timezone)
  throw new Error("Configure the private knowledge directory and timezone.");
const client = new LifeClient(config),
  today = localDate(config.timezone);
const briefing = await client.request(
  `assistant/briefing?date=${today}&timezone=${encodeURIComponent(config.timezone)}`,
);
const time = (value) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: config.timezone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
const lines = [
  `# ${mode === "weekly" ? "Weekly planning" : "Daily briefing"} — ${today}`,
  "",
  `Retrieved: ${briefing.retrievedAt}. Timezone: ${config.timezone}. Source: ${config.url}.`,
  "",
  "## Prepare ahead",
  "",
];
for (const event of briefing.upcoming)
  lines.push(
    `- ${DateTime.fromISO(event.start).setZone(config.timezone).toISODate()} · ${event.title} · ${event.location || "Location not set"}`,
  );
for (const task of briefing.prepareAhead)
  lines.push(`- Prepare by ${task.dueDate}: ${task.title}`);
if (!briefing.upcoming.length && !briefing.prepareAhead.length)
  lines.push(
    "No upcoming commitments or open preparation tasks in the next 14 days.",
  );
lines.push("", "## Today", "");
for (const event of briefing.today)
  lines.push(
    `- ${time(event.start)} · ${event.title} · ${event.location || "Location not set"} · ${event.status}`,
  );
if (!briefing.today.length) lines.push("No timed commitments today.");
lines.push("", "## Milestones and next actions", "");
for (const goal of briefing.goals) {
  lines.push(
    `- ${goal.title}: ${goal.completedUnits}/${goal.totalUnits} required units and ${goal.completedMilestones}/${goal.totalMilestones} milestones complete.`,
  );
  if (goal.nextUnit)
    lines.push(
      `  Next: ${goal.nextUnit.title} (${goal.nextUnit.durationMinutes} minutes).`,
    );
  for (const milestone of goal.milestones)
    if (milestone.blocked) lines.push(`  Blocked: ${milestone.title}.`);
}
for (const event of briefing.overdue)
  lines.push(
    `- Overdue scheduled work: ${event.title}. Review or reschedule; not automatically completed.`,
  );
if (mode === "weekly") {
  const weekday = new Date(today + "T12:00:00Z").getUTCDay(),
    weekStart = shift(today, weekday === 0 ? 1 : 1 - weekday),
    weekEnd = shift(weekStart, 7);
  await client.request(
    `calendar?from=${weekStart}&to=${weekEnd}&timezone=${encodeURIComponent(config.timezone)}`,
  );
  const suggestions = [];
  for (const rhythm of config.proposedLearningRhythms || []) {
    const goal = briefing.goals.find((g) => g.id === rhythm.goalId);
    if (!goal) continue;
    const pending = goal.milestones
      .flatMap((m) => m.units)
      .filter((u) => u.status !== "completed" && !u.blocked);
    let index = 0;
    for (const weekday of [...rhythm.weekdays].sort((a, b) => a - b)) {
      const unit = pending[index++];
      if (!unit) break;
      const start = DateTime.fromISO(
        shift(weekStart, weekday - 1) + "T" + rhythm.localTime,
        { zone: config.timezone },
      );
      suggestions.push({
        title: rhythm.title + " · " + unit.title,
        goalId: goal.id,
        learningUnitId: unit.id,
        start: start.toISO(),
        end: start.plus({ minutes: unit.durationMinutes || 30 }).toISO(),
        timezone: config.timezone,
        location: rhythm.location || "",
        notes: "Learning session from weekly planning.",
      });
    }
  }
  const payload = {
    weekStart,
    timezone: config.timezone,
    summary:
      "Review fixed commitments, next learning units, preparation needs, and any schedule overlaps.",
    suggestedSessions: suggestions,
  };
  const key =
    "weekly-plan-" +
    weekStart +
    "-" +
    createHash("sha256")
      .update(JSON.stringify(payload))
      .digest("hex")
      .slice(0, 16);
  const plan = await client.request("weekly-plans/proposals", {
    method: "POST",
    key,
    body: payload,
  });
  for (const suggestion of plan.suggestedSessions || [])
    lines.push(
      `- Suggested ${new Intl.DateTimeFormat("en-US", { timeZone: config.timezone, weekday: "long", hour: "numeric", minute: "2-digit" }).format(new Date(suggestion.start))}: ${suggestion.title}.`,
    );
  lines.push(
    "",
    "## Proposed week",
    "",
    `Plan ID: ${plan.id}. Status: ${plan.status}. Scheduled events: ${plan.events.length}. Suggested learning sessions: ${(plan.suggestedSessions || []).length}. Overlaps: ${plan.conflicts.length}.`,
    "",
    "Review the proposal in the website before approving. Add or adjust learning rhythms to fit availability; this run does not approve a plan automatically.",
  );
}
lines.push("", `[Open Life Builder](${new URL("/apps/life-builder", config.url).href})`);
const directory = join(
  config.knowledgeDir,
  mode === "weekly" ? "plans" : "briefings",
);
await mkdir(directory, { recursive: true });
const target = join(directory, today + "-" + mode + ".md");
await writeFile(target, lines.join("\n") + "\n");
console.log(lines.join("\n"));
console.log("\nSaved to the private knowledge folder.");

if (mode === "daily" && config.sendDailyEmail) {
  const delivery = await client.request("notifications/email", {
    method: "POST",
    key: "daily-email-" + today,
    body: { date: today, timezone: config.timezone },
  });
  const label = delivery.alreadySent
    ? "Already accepted earlier today"
    : delivery.status;
  await writeFile(
    target,
    lines.join("\n") + "\n\nEmail delivery: " + label + ".\n",
  );
  console.log(
    "Email delivery: " +
      label +
      ". Provider acceptance does not guarantee inbox delivery.",
  );
}
