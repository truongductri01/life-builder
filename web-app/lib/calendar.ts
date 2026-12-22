import { DateTime } from "luxon";
import { createHash } from "node:crypto";
import { ApiError, Doc, progress } from "./model";
import { Store, record } from "./store";
export function date(value: string, timezone: string) {
  const result = DateTime.fromISO(value, { zone: timezone });
  if (!result.isValid)
    throw new ApiError(
      422,
      "INVALID_TIME",
      "Use a valid IANA timezone and ISO date/time.",
    );
  return result;
}
export function range(from: string, to: string, timezone: string) {
  const start = date(from, timezone).startOf("day"),
    end = date(to, timezone).startOf("day");
  if (end <= start || end.diff(start, "days").days > 93)
    throw new ApiError(
      422,
      "INVALID_RANGE",
      "Use an exclusive end date and a range of 1–93 days.",
    );
  return { start, end };
}
export async function calendar(
  store: Store,
  from: string,
  to: string,
  timezone: string,
) {
  const { start, end } = range(from, to, timezone);
  for (let retry = 0; retry < 4; retry++) {
    const docs = await store.all(),
      creates: Doc[] = [];
    for (const rule of docs.filter((x) => x.type === "schedule")) {
      const ruleStart = start
          .setZone(rule.timezone)
          .startOf("day")
          .minus({ days: 1 }),
        ruleEnd = end.setZone(rule.timezone).plus({ days: 1 });
      for (let day = ruleStart; day < ruleEnd; day = day.plus({ days: 1 })) {
        const localDate = day.toISODate()!;
        if (
          localDate < rule.firstDate ||
          (rule.lastDate && localDate > rule.lastDate) ||
          !rule.weekdays.includes(day.weekday)
        )
          continue;
        const [hour, minute] = rule.localTime.split(":").map(Number),
          instant = day.set({ hour, minute });
        // Policy: skip nonexistent wall times; choose Luxon's earlier offset when a wall time occurs twice.
        if (instant.hour !== hour || instant.minute !== minute) continue;
        const possibilities = instant
          .getPossibleOffsets()
          .sort((a, b) => a.toMillis() - b.toMillis());
        const local = possibilities[0] || instant;
        const finish = local.plus({ minutes: rule.durationMinutes });
        if (finish <= start || local >= end) continue;
        const eventId =
          "occ-" +
          createHash("sha256")
            .update(rule.id + ":" + localDate + ":" + rule.localTime)
            .digest("hex")
            .slice(0, 32);
        if (
          docs.some((x) => x.id === eventId) ||
          creates.some((x) => x.id === eventId)
        )
          continue;
        const planned = [
          ...docs.filter(
            (x) =>
              x.type === "event" &&
              x.status === "scheduled" &&
              x.end >= start.toUTC().toISO()!,
          ),
          ...creates,
        ];
        const unit = rule.learningUnitId
          ? docs.find((x) => x.id === rule.learningUnitId)
          : rule.goalId
            ? progress(rule.goalId, docs)
                .milestones.flatMap((x) => x.units)
                .find(
                  (x) =>
                    x.status !== "completed" &&
                    !x.blocked &&
                    !planned.some((e) => e.learningUnitId === x.id),
                )
            : null;
        creates.push(
          record("event", {
            id: eventId,
            title: unit ? rule.title + " · " + unit.title : rule.title,
            start: local.toUTC().toISO(),
            end: finish.toUTC().toISO(),
            timezone: rule.timezone,
            location: rule.location,
            goalId: rule.goalId,
            learningUnitId: unit?.id,
            sourceRuleId: rule.id,
            originalLocalDate: localDate,
            originalLocalTime: rule.localTime,
            status: "scheduled",
            notes: "",
          }),
        );
      }
    }
    try {
      for (let i = 0; i < creates.length; i += 90)
        await store.commit(creates.slice(i, i + 90).map((doc) => ({ doc })));
      break;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 412) || retry === 3) throw e;
    }
  }
  const docs = await store.all();
  return docs
    .filter(
      (x) =>
        x.type === "event" &&
        DateTime.fromISO(x.start) < end &&
        DateTime.fromISO(x.end) > start,
    )
    .sort((a, b) => a.start.localeCompare(b.start));
}
