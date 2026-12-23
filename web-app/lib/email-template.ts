import { DateTime } from "luxon";
export type EmailBriefing = {
  date: string;
  timezone: string;
  today: any[];
  upcoming: any[];
  prepareAhead: any[];
  goals: any[];
  overdue: any[];
  retrievedAt: string;
};
export function escapeHtml(value: unknown) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
}
export function renderDailyEmail(data: EmailBriefing, appUrl: string) {
  const link = new URL("/apps/life-builder", appUrl);
  if (!["https:", "http:"].includes(link.protocol))
    throw new Error("Use an HTTP application URL.");
  const esc = escapeHtml,
    day = DateTime.fromISO(data.date, { zone: data.timezone }).toFormat(
      "cccc, MMMM d, yyyy",
    );
  const time = (value: string) =>
    DateTime.fromISO(value).setZone(data.timezone).toFormat("h:mm a");
  const eventTimes = (event: any, withDate = false) => {
    const start = DateTime.fromISO(event.start).setZone(
      event.timezone || data.timezone,
    );
    const finish = DateTime.fromISO(event.end || event.start).setZone(
      event.endTimezone || event.timezone || data.timezone,
    );
    const endFormat =
      start.toISODate() === finish.toISODate()
        ? "h:mm a ZZZZ"
        : "MMM d, h:mm a ZZZZ";
    return (
      start.toFormat(withDate ? "ccc, MMM d · h:mm a ZZZZ" : "h:mm a ZZZZ") +
      (event.end ? " → " + finish.toFormat(endFormat) : "")
    );
  };
  const zoneLabel =
    DateTime.fromISO(data.date, { zone: data.timezone }).set({ hour: 12 })
      .offsetNameLong || data.timezone;
  const tasks = data.prepareAhead.slice(0, 30),
    today = data.today.filter((x) => x.status !== "cancelled").slice(0, 20),
    upcoming = data.upcoming
      .filter((x) => x.status !== "cancelled")
      .slice(0, 20),
    goals = data.goals.slice(0, 15);
  const row = (title: string, detail: string, accent = "") =>
    `<tr><td style="padding:12px 0;border-bottom:1px solid #edf0e9;"><div style="font:600 15px Arial,sans-serif;color:#203c38;line-height:1.5;">${esc(title)}</div><div style="font:13px Arial,sans-serif;color:#687870;line-height:1.7;margin-top:4px;">${esc(detail)}</div>${accent ? `<div style="font:600 11px Arial,sans-serif;color:#956536;margin-top:6px;">${esc(accent)}</div>` : ""}</td></tr>`;
  const section = (title: string, rows: string, empty: string) =>
    `<tr><td style="padding:22px 30px 6px;"><h2 style="margin:0 0 10px;font:700 18px Arial,sans-serif;color:#203c38;">${esc(title)}</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows || row(empty, "")}</table></td></tr>`;
  const prepRows = tasks
    .map((t) =>
      row(
        t.title,
        "Prepare by " + DateTime.fromISO(t.dueDate).toFormat("MMM d"),
        t.dueDate < data.date
          ? "OVERDUE"
          : t.dueDate === data.date
            ? "DUE TODAY"
            : "PREPARE AHEAD",
      ),
    )
    .join("");
  const todayRows = today
    .map((e) =>
      row(
        e.title,
        `${eventTimes(e)} · ${e.location || "Location not set"}`,
        e.status === "completed" ? "COMPLETED" : "",
      ),
    )
    .join("");
  const upcomingRows = upcoming
    .map((e) =>
      row(
        e.title,
        `${eventTimes(e, true)} · ${e.location || "Location not set"}`,
      ),
    )
    .join("");
  const goalRows = goals
    .map((g) =>
      row(
        g.title,
        `${g.completedUnits}/${g.totalUnits} required learning units · ${g.completedMilestones}/${g.totalMilestones} milestones complete`,
        g.nextUnit
          ? `NEXT: ${g.nextUnit.title} (${g.nextUnit.durationMinutes} minutes)`
          : "Review the next milestone",
      ),
    )
    .join("");
  const subject = `Life Builder · ${DateTime.fromISO(data.date).toFormat("MMM d")} daily briefing`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head><body style="margin:0;padding:0;background:#f4f6ef;"><div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your commitments, preparation tasks, and next learning step for ${esc(day)}.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6ef;"><tr><td align="center" style="padding:28px 12px;"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e4e9df;border-radius:16px;"><tr><td style="padding:30px;background:#e7efe3;border-radius:16px 16px 0 0;"><div style="font:700 12px Arial,sans-serif;letter-spacing:2px;color:#26725c;">LIFE BUILDER · DAILY BRIEFING</div><h1 style="font:700 27px Arial,sans-serif;line-height:1.3;letter-spacing:-.5px;color:#203c38;margin:15px 0 10px;">Your day, thoughtfully planned.</h1><p style="font:14px Arial,sans-serif;color:#526a5e;margin:0;line-height:1.7;">${esc(day)}<br>${esc(zoneLabel)} · ${today.length} ${today.length === 1 ? "commitment" : "commitments"} · ${tasks.length} preparation ${tasks.length === 1 ? "task" : "tasks"}</p><p style="margin:14px 0 0;"><a href="${esc(link.href)}" style="font:700 13px Arial,sans-serif;color:#26725c;text-decoration:none;">Open Life Builder ↗</a></p></td></tr>${section("Prepare ahead", prepRows, "No open preparation tasks in the next 14 days.")}${section("Today", todayRows, "No timed commitments today.")}${section("Coming up", upcomingRows, "No upcoming commitments in the next 14 days.")}${section("Milestones & next steps", goalRows, "No goals to report yet.")}${
    data.overdue.length
      ? section(
          "Review overdue work",
          data.overdue
            .slice(0, 10)
            .map((e) =>
              row(
                e.title,
                "Scheduled work is still unfinished. Review or reschedule it.",
              ),
            )
            .join(""),
          "",
        )
      : ""
  }<tr><td align="center" style="padding:28px 30px;"><a href="${esc(link.href)}" style="display:inline-block;background:#26725c;color:#ffffff;text-decoration:none;font:700 14px Arial,sans-serif;padding:14px 24px;border-radius:8px;">Open Life Builder</a><p style="font:12px Arial,sans-serif;line-height:1.7;color:#718075;margin:15px 0 0;">Review your calendar, update progress, and approve learning plans.</p></td></tr><tr><td style="padding:18px 30px;border-top:1px solid #edf0e9;font:11px Arial,sans-serif;line-height:1.7;color:#7c887f;">Event times show their local timezones. Prepared from your saved calendar and learning data. Suggested sessions need approval before becoming confirmed commitments.<br>Updated ${esc(DateTime.fromISO(data.retrievedAt).setZone(data.timezone).toFormat("MMM d · h:mm a"))}.<br><a href="${esc(link.href)}" style="color:#26725c;word-break:break-all;">${esc(link.href)}</a></td></tr></table></td></tr></table></body></html>`;
  const plainText = [
    `Life Builder — ${day}`,
    `Timezone: ${data.timezone}`,
    "",
    "Prepare ahead",
    ...tasks.map((t) => `- ${t.title} (due ${t.dueDate})`),
    "",
    "Today",
    ...today.map(
      (e) =>
        `- ${eventTimes(e)} — ${e.title} · ${e.location || "Location not set"}`,
    ),
    "",
    "Coming up",
    ...upcoming.map((e) => `- ${eventTimes(e, true)} — ${e.title}`),
    "",
    "Milestones & next steps",
    ...goals.map(
      (g) =>
        `- ${g.title}: ${g.completedUnits}/${g.totalUnits} units; next: ${g.nextUnit?.title || "Review milestone"}`,
    ),
    "",
    `Open Life Builder: ${link.href}`,
  ].join("\n");
  return { subject, html, plainText };
}
