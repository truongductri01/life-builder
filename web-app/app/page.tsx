"use client";
import { useEffect, useState, FormEvent } from "react";
import { DateTime } from "luxon";
type Item = Record<string, any>;
async function api(path: string, method = "GET", body?: unknown) {
  const response = await fetch("/api/v1/" + path, {
    method,
    headers: body
      ? {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
        }
      : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.error?.message || "Request failed"), {
      status: response.status,
    });
  return data;
}
const pretty = (value: string, zone: string) =>
  DateTime.fromISO(value).setZone(zone).toFormat("h:mm a");
const statusLabel = (s: string) => s?.replaceAll("_", " ") || "not started";
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Submit({
  busy,
  children,
}: {
  busy: boolean;
  children: React.ReactNode;
}) {
  return (
    <button className="primary" type="submit" disabled={busy}>
      {busy ? "Saving…" : children}
    </button>
  );
}
export default function Home() {
  const [auth, setAuth] = useState<boolean | null>(null),
    [token, setToken] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [view, setView] = useState("calendar"),
    [mode, setMode] = useState("week"),
    [zone, setZone] = useState("UTC"),
    [anchor, setAnchor] = useState(DateTime.now().toISODate()!),
    [goals, setGoals] = useState<Item[]>([]),
    [events, setEvents] = useState<Item[]>([]),
    [preparations, setPreparations] = useState<Item[]>([]),
    [agents, setAgents] = useState<Item[]>([]),
    [plans, setPlans] = useState<Item[]>([]),
    [selected, setSelected] = useState<Item | null>(null),
    [modal, setModal] = useState(""),
    [newToken, setNewToken] = useState(""),
    [proposals, setProposals] = useState<Item[]>([]),
    [emailStatus, setEmailStatus] = useState<Item>({
      emailConfigured: false,
      recent: [],
    });
  const start = DateTime.fromISO(anchor, { zone }).startOf(
      mode === "month" ? "month" : "week",
    ),
    gridStart = mode === "month" ? start.startOf("week") : start,
    end =
      mode === "month" ? gridStart.plus({ days: 42 }) : start.plus({ days: 7 });
  const days = Array.from({ length: mode === "month" ? 42 : 7 }, (_, i) =>
    gridStart.plus({ days: i }),
  );
  const today = DateTime.now().setZone(zone).toISODate()!,
    agenda = events.filter(
      (x) =>
        DateTime.fromISO(x.start).setZone(zone).toISODate() === today &&
        x.status !== "cancelled",
    );
  const units = goals.flatMap((g) =>
      g.milestones.flatMap((m: Item) => m.units),
    ),
    completed = units.filter(
      (x) => x.required && x.status === "completed",
    ).length,
    total = units.filter((x) => x.required).length;
  async function refresh() {
    const [g, c, a, p, cp, n] = await Promise.all([
      api("goals"),
      api(
        `calendar?from=${gridStart.toISODate()}&to=${end.toISODate()}&timezone=${encodeURIComponent(zone)}`,
      ),
      api("agents"),
      api("weekly-plans"),
      api("curriculum-proposals"),
      api("notifications/status"),
    ]);
    setGoals(g);
    setEvents(c.events);
    setPreparations(c.preparations);
    setAgents(a);
    setPlans(p);
    setProposals(cp);
    setEmailStatus(n);
    setSelected((prev) =>
      prev ? c.events.find((e: Item) => e.id === prev.id) || null : null,
    );
  }
  useEffect(() => {
    setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    api("auth/session")
      .then(() => setAuth(true))
      .catch((e) => {
        setAuth(false);
        if (e.status !== 401)
          setError("The app is taking too long to connect. Please try again.");
      });
  }, []);
  useEffect(() => {
    if (auth) refresh().catch((e) => setError(e.message));
  }, [auth, anchor, mode, zone]);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      await refresh();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function login(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("auth/session", "POST", { token });
      setToken("");
      setAuth(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function formData(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    return Object.fromEntries(
      new FormData(e.currentTarget).entries(),
    ) as Record<string, string>;
  }
  const goalOptions = (
    <>
      <option value="">Choose a goal</option>
      {goals.map((g) => (
        <option key={g.id} value={g.id}>
          {g.title}
        </option>
      ))}
    </>
  );
  const goalFor = (event: Item) => goals.find((g) => g.id === event.goalId),
    eventClass = (event: Item) =>
      event.status === "completed"
        ? "done"
        : event.goalId
          ? "learning"
          : "appointment";
  function eventButton(event: Item, compact = false) {
    return (
      <button
        key={event.id}
        className={"event " + eventClass(event) + (compact ? " compact" : "")}
        onClick={() => {
          setSelected(event);
          setModal("event-detail");
        }}
      >
        <span className="event-time">{pretty(event.start, zone)}</span>
        <strong>{event.title}</strong>
        {!compact && (
          <span>
            {event.location || "Location not set"} · {statusLabel(event.status)}
          </span>
        )}
      </button>
    );
  }
  if (auth === null)
    return (
      <main className="login">
        <p>Opening your week…</p>
      </main>
    );
  if (!auth)
    return (
      <main className="login">
        <div className="login-card">
          <div className="brand-mark">L</div>
          <p className="eyebrow">YOUR WEEK, WITH INTENTION</p>
          <h1>Life Builder</h1>
          <p>
            A calm place to plan your time and make progress on what matters.
          </p>
          <form onSubmit={login}>
            <Field label="Password">
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoComplete="current-password"
                name="password"
                enterKeyHint="go"
                minLength={4}
                required
              />
            </Field>
            <Submit busy={busy}>Open my workspace</Submit>
          </form>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <small>
            Your password stays private. Repeated failed attempts are
            temporarily blocked.
          </small>
        </div>
      </main>
    );
  return (
    <div className="shell">
      <aside className="sidebar">
        <a href="/" className="brand">
          <span className="brand-mark">L</span>Life Builder
        </a>
        <p className="sidebar-caption">MAKE ROOM FOR WHAT MATTERS</p>
        <nav>
          {[
            ["today", "☀", "Today"],
            ["calendar", "▦", "Calendar"],
            ["goals", "◎", "Goals & learning"],
            ["agents", "↗", "Agent connections"],
          ].map(([key, icon, label]) => (
            <button
              key={key}
              className={view === key ? "active" : ""}
              onClick={() => {
                setView(key);
                if (key === "today") setAnchor(today);
              }}
            >
              <span>{icon}</span>
              {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="connection-dot" /> Connected workspace
          <p>Every small session counts.</p>
          <button
            className="text-button"
            onClick={() =>
              api("auth/logout", "POST", {}).then(() => setAuth(false))
            }
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="workspace">
        <header className="topbar">
          <span>{DateTime.now().setZone(zone).toFormat("cccc, MMMM d")}</span>
          <select
            aria-label="Calendar timezone"
            value={zone}
            onChange={(e) => setZone(e.target.value)}
          >
            {[
              ...new Set([
                zone,
                "America/Los_Angeles",
                "America/New_York",
                "Asia/Ho_Chi_Minh",
                "UTC",
              ]),
            ].map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </header>
        <div className="heading">
          <div>
            <p className="eyebrow">A LITTLE PROGRESS, EVERY DAY</p>
            <h1>
              {view === "calendar"
                ? "Your week, thoughtfully planned."
                : view === "goals"
                  ? "Turn goals into small steps."
                  : view === "agents"
                    ? "Learning, kept in sync."
                    : "Make today count."}
            </h1>
            <p>
              {view === "agents"
                ? "Connect your tutors to the same goals and milestones."
                : "A clear view of your commitments and the learning that moves you forward."}
            </p>
          </div>
          <button
            className="primary"
            onClick={() =>
              setModal(
                view === "goals"
                  ? "goal"
                  : view === "agents"
                    ? "agent"
                    : "event",
              )
            }
          >
            ＋{" "}
            {view === "goals"
              ? "New goal"
              : view === "agents"
                ? "Connect agent"
                : "Add event"}
          </button>
        </div>
        {error && (
          <div className="error banner" role="alert">
            {error}
            <button onClick={() => setError("")} aria-label="Dismiss error">
              ×
            </button>
          </div>
        )}
        {notice && (
          <div className="notice banner" role="status">
            {notice}
            <button onClick={() => setNotice("")} aria-label="Dismiss notice">
              ×
            </button>
          </div>
        )}
        <section className="stats">
          <div>
            <span>Learning progress</span>
            <strong>
              {completed}
              <small> / {total} units</small>
            </strong>
          </div>
          <div>
            <span>Active goals</span>
            <strong>{goals.filter((g) => g.status === "active").length}</strong>
          </div>
          <div>
            <span>Today's commitments</span>
            <strong>{agenda.length}</strong>
          </div>
          <div>
            <span>Preparation tasks</span>
            <strong>{preparations.filter((p) => !p.completed).length}</strong>
          </div>
        </section>
        {view === "calendar" && (
          <div className="calendar-layout">
            <section className="card calendar-card">
              <div className="calendar-toolbar">
                <div>
                  <h2>
                    {mode === "month"
                      ? start.toFormat("MMMM yyyy")
                      : start.toFormat("MMM d") +
                        " – " +
                        end.minus({ days: 1 }).toFormat("MMM d, yyyy")}
                  </h2>
                  <p className="muted">{zone.replaceAll("_", " ")}</p>
                </div>
                <div className="calendar-controls">
                  <button
                    aria-label="Previous period"
                    onClick={() =>
                      setAnchor(
                        start
                          .minus(
                            mode === "month" ? { months: 1 } : { weeks: 1 },
                          )
                          .toISODate()!,
                      )
                    }
                  >
                    ‹
                  </button>
                  <button onClick={() => setAnchor(today)}>Today</button>
                  <button
                    aria-label="Next period"
                    onClick={() =>
                      setAnchor(
                        start
                          .plus(mode === "month" ? { months: 1 } : { weeks: 1 })
                          .toISODate()!,
                      )
                    }
                  >
                    ›
                  </button>
                  <div className="segmented">
                    {["week", "month"].map((m) => (
                      <button
                        key={m}
                        className={mode === m ? "selected" : ""}
                        onClick={() => setMode(m)}
                      >
                        {m === "week" ? "Week" : "Month"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="calendar-scroll">
                <div className={"calendar-grid " + mode}>
                  {days.map((day) => (
                    <div
                      key={day.toISODate()}
                      className={
                        "day " +
                        (day.toISODate() === today ? "today " : "") +
                        (day.month !== start.month && mode === "month"
                          ? "other-month"
                          : "")
                      }
                    >
                      <div className="day-label">
                        <span>{day.toFormat("ccc")}</span>
                        <strong>{day.day}</strong>
                      </div>
                      <div className="day-events">
                        {events
                          .filter(
                            (e) =>
                              e.status !== "cancelled" &&
                              DateTime.fromISO(e.start) <
                                day.plus({ days: 1 }) &&
                              DateTime.fromISO(e.end) > day,
                          )
                          .map((e) => eventButton(e, mode === "month"))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="legend">
                <span>
                  <i className="learning-dot" />
                  Goal & learning
                </span>
                <span>
                  <i className="appointment-dot" />
                  Appointments
                </span>
                <span>
                  <i className="done-dot" />
                  Completed
                </span>
              </div>
            </section>
            <aside className="right-rail">
              <section className="card">
                <h2>Keep showing up.</h2>
                <p className="muted">
                  Small, consistent sessions build a bigger story.
                </p>
                <button
                  className="secondary"
                  onClick={() => setModal("schedule")}
                >
                  ＋ Weekly learning rhythm
                </button>
              </section>
              <section className="card">
                <h2>Up next</h2>
                {events
                  .filter(
                    (e) =>
                      e.start >= new Date().toISOString() &&
                      e.status === "scheduled",
                  )
                  .slice(0, 4)
                  .map((e) => (
                    <div key={e.id} className="up-next">
                      <small>
                        {DateTime.fromISO(e.start)
                          .setZone(zone)
                          .toFormat("ccc, MMM d · h:mm a")}
                      </small>
                      <button
                        className="text-button"
                        onClick={() => {
                          setSelected(e);
                          setModal("event-detail");
                        }}
                      >
                        {e.title}
                      </button>
                      <span>{e.location || "Location not set"}</span>
                    </div>
                  ))}
                {!events.length && (
                  <p className="empty">
                    Your week is open. Add a commitment or a learning rhythm.
                  </p>
                )}
              </section>
              <section className="card">
                <h2>Weekly planning</h2>
                <p className="muted">
                  Review commitments and overlaps before approving your week.
                </p>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      await api(
                        `calendar?from=${start.toISODate()}&to=${start.plus({ days: 7 }).toISODate()}&timezone=${encodeURIComponent(zone)}`,
                      );
                      const p = await api("weekly-plans/proposals", "POST", {
                        weekStart: start.toISODate(),
                        timezone: zone,
                      });
                      setNotice(
                        `Plan created with ${p.events.length} events and ${p.conflicts.length} overlaps.`,
                      );
                    })
                  }
                >
                  Plan this week
                </button>
                {plans
                  .filter((p) => p.weekStart === start.toISODate())
                  .map((p) => (
                    <div className="plan" key={p.id}>
                      <span>
                        {statusLabel(p.status)} · {p.events.length} events ·{" "}
                        {p.conflicts.length} overlaps
                      </span>
                      {(p.suggestedSessions || []).map((session: Item) => (
                        <p key={session.id}>
                          {p.status === "proposed" ? "Suggested" : "Planned"}:{" "}
                          {DateTime.fromISO(session.start)
                            .setZone(zone)
                            .toFormat("ccc, h:mm a")}{" "}
                          · {session.title}
                        </p>
                      ))}
                      {p.status === "proposed" && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            act(async () => {
                              await api(
                                `weekly-plans/${p.id}/approve`,
                                "POST",
                                { expectedVersion: p.version },
                              );
                              setNotice("Week approved.");
                            })
                          }
                        >
                          Approve plan
                        </button>
                      )}
                    </div>
                  ))}
              </section>
            </aside>
          </div>
        )}
        {view === "today" && (
          <div className="two-column">
            <section className="card">
              <h2>Today's agenda</h2>
              {agenda.map((e) => eventButton(e))}
              {!agenda.length && (
                <p className="empty">
                  No sessions in this calendar range today. Choose Today in the
                  calendar to load the current week.
                </p>
              )}
              <h2 className="section-space">Prepare ahead</h2>
              {preparations
                .filter((p) => !p.completed)
                .map((p) => (
                  <div className="task" key={p.id}>
                    <input
                      aria-label={"Complete " + p.title}
                      type="checkbox"
                      onChange={() =>
                        act(() =>
                          api(`preparations/${p.id}`, "PATCH", {
                            expectedVersion: p.version,
                            completed: true,
                          }),
                        )
                      }
                    />
                    <span>
                      {p.title}
                      <small>Due {p.dueDate}</small>
                    </span>
                  </div>
                ))}
              {!preparations.filter((p) => !p.completed).length && (
                <p className="muted">
                  No open preparation tasks in this calendar range.
                </p>
              )}
            </section>
            <section className="card">
              <h2>Your next small steps</h2>
              {goals.map((g) => (
                <div className="next-step" key={g.id}>
                  <p className="eyebrow">{g.title}</p>
                  <h3>{g.nextUnit?.title || "Plan the next milestone"}</h3>
                  <p>
                    {g.nextUnit
                      ? `${g.nextUnit.durationMinutes} minutes · next eligible learning unit`
                      : "Add units or review milestone completion criteria."}
                  </p>
                </div>
              ))}
            </section>
          </div>
        )}
        {view === "goals" && (
          <section className="goal-list">
            {goals.map((g) => (
              <article className="card goal-card" key={g.id}>
                <div className="goal-heading">
                  <div>
                    <p className="eyebrow">{statusLabel(g.status)} GOAL</p>
                    <h2>{g.title}</h2>
                    <p>{g.description}</p>
                  </div>
                  <div className="progress-number">
                    {g.unitProgress ?? 0}%
                    <small>
                      {g.completedUnits}/{g.totalUnits} required units
                    </small>
                  </div>
                </div>
                <div className="progress-bar">
                  <span style={{ width: `${g.unitProgress || 0}%` }} />
                </div>
                <p className="muted">
                  {g.completedMilestones} of {g.totalMilestones} milestones
                  complete ·{" "}
                  {g.successCriteria || "Define success as you shape the goal."}
                </p>
                {g.milestones.map((m: Item) => (
                  <div className="milestone" key={m.id}>
                    <div className="milestone-heading">
                      <h3>
                        {m.completed ? "✓" : "○"} {m.title}
                      </h3>
                      <span>
                        {m.blocked
                          ? "Blocked"
                          : m.totalUnits
                            ? `${m.completedUnits}/${m.totalUnits} units`
                            : "Curriculum to expand"}
                      </span>
                    </div>
                    {m.units.map((u: Item) => (
                      <div className="unit" key={u.id}>
                        <span
                          className={
                            "unit-dot " +
                            (u.status === "completed" ? "complete" : "")
                          }
                        />
                        <div>
                          <strong>{u.title}</strong>
                          <small>
                            {u.durationMinutes} min · {statusLabel(u.status)}
                            {u.blocked ? " · blocked" : ""}
                          </small>
                        </div>
                        <button
                          disabled={busy}
                          onClick={() => {
                            setSelected({
                              ...u,
                              goalId: g.id,
                              milestoneId: m.id,
                            });
                            setModal("complete");
                          }}
                        >
                          Report work
                        </button>
                      </div>
                    ))}
                    {m.criteria?.map((c: Item) => (
                      <label key={c.id} className="criterion">
                        <input
                          type="checkbox"
                          checked={c.met}
                          disabled={busy}
                          onChange={() =>
                            act(() =>
                              api("milestone-updates", "POST", {
                                goalId: g.id,
                                milestoneId: m.id,
                                expectedMilestoneVersion: m.version,
                                kind: "criteria",
                                summary:
                                  "Owner reviewed the milestone criterion.",
                                criteriaResults: [
                                  { criterionId: c.id, met: !c.met },
                                ],
                              }),
                            )
                          }
                        />
                        {c.label}
                      </label>
                    ))}
                    <button
                      className="text-button"
                      onClick={() => {
                        setSelected({
                          goalId: g.id,
                          milestoneId: m.id,
                          order: m.units.length,
                        });
                        setModal("unit");
                      }}
                    >
                      ＋ Add learning unit
                    </button>
                  </div>
                ))}
                <button
                  className="secondary"
                  onClick={() => {
                    setSelected({ goalId: g.id, order: g.milestones.length });
                    setModal("milestone");
                  }}
                >
                  ＋ Add milestone
                </button>
              </article>
            ))}
            {!goals.length && (
              <section className="card empty">
                <h2>Start with one meaningful goal.</h2>
                <p>
                  Add a goal, break it into milestones, and schedule your first
                  small step.
                </p>
              </section>
            )}
          </section>
        )}
        {view === "agents" && (
          <div className="two-column">
            <section className="card">
              <h2>Connected learning agents</h2>
              <p className="muted">
                Each credential has its own permissions and assigned goals.
              </p>
              {agents.map((a) => (
                <div className="agent-row" key={a.id}>
                  <h3>{a.name}</h3>
                  <span>{a.revoked ? "Revoked" : "Active"}</span>
                  <p>{a.permissions.join(", ")}</p>
                  <small>
                    Goals:{" "}
                    {a.goalIds
                      .map((id: string) =>
                        id === "*"
                          ? "All goals"
                          : goals.find((g) => g.id === id)?.title || id,
                      )
                      .join(", ")}
                  </small>
                  {!a.revoked && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        act(() =>
                          api(`agents/${a.id}`, "PATCH", {
                            expectedVersion: a.version,
                            revoked: true,
                          }),
                        )
                      }
                    >
                      Revoke credential
                    </button>
                  )}
                </div>
              ))}
              {!agents.length && (
                <p className="empty">
                  Connect a tutor to report actual learning and keep your
                  milestones current.
                </p>
              )}
            </section>
            <section className="card">
              <h2>Email delivery</h2>
              <p className="muted">
                {emailStatus.emailConfigured
                  ? "Daily email is enabled. Your assistant sends a formatted briefing with an app link."
                  : "Email delivery is not configured yet."}
              </p>
              {emailStatus.emailConfigured && (
                <>
                  <a
                    href={`/api/v1/notifications/email/preview?date=${emailStatus.date || today}&timezone=${encodeURIComponent(emailStatus.timezone || zone)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Preview today's email
                  </a>
                  <button
                    className="secondary section-space"
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        const result = await api(
                          "notifications/email",
                          "POST",
                          {
                            date: emailStatus.date || today,
                            timezone: emailStatus.timezone || zone,
                          },
                        );
                        setNotice(
                          result.alreadySent
                            ? "Today's email was already accepted for delivery."
                            : result.status === "pending"
                              ? "Email delivery is in progress."
                              : "Email accepted for delivery.",
                        );
                      })
                    }
                  >
                    Send today's briefing
                  </button>
                  {(emailStatus.recent || []).slice(0, 3).map((item: Item) => (
                    <p className="muted" key={item.id}>
                      {item.date} · {item.status}
                    </p>
                  ))}
                </>
              )}
              <h2 className="section-space">Curriculum proposals</h2>
              {proposals.map((p) => (
                <div className="plan" key={p.id}>
                  <h3>{p.summary}</h3>
                  <p>
                    {p.proposedChanges.length} changes · {p.status}
                  </p>
                  {p.status === "proposed" && (
                    <button
                      onClick={() =>
                        act(() =>
                          api(`curriculum-proposals/${p.id}/apply`, "POST", {
                            expectedVersion: p.version,
                          }),
                        )
                      }
                    >
                      Apply reviewed changes
                    </button>
                  )}
                </div>
              ))}
              {!proposals.length && (
                <p className="muted">
                  Tutors can propose curriculum changes separately from
                  reporting progress.
                </p>
              )}
              <h2 className="section-space">Integration</h2>
              <p>
                Agents read <code>/api/v1/agent/context</code> and post to{" "}
                <code>/api/v1/learning-updates</code> with a bearer credential,
                an idempotency key, and the current unit version.
              </p>
              <p className="muted">
                The API checks saved completion criteria. A scheduled class is
                not counted as completed work.
              </p>
            </section>
          </div>
        )}
      </main>
      {modal && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setModal("");
            setNewToken("");
          }}
        >
          <section
            className="modal card"
            role="dialog"
            aria-modal="true"
            aria-label="Workspace action"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close"
              aria-label="Close dialog"
              onClick={() => {
                setModal("");
                setNewToken("");
              }}
            >
              ×
            </button>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {modal === "goal" && (
              <>
                <h2>A goal worth making time for</h2>
                <form
                  onSubmit={(e) => {
                    const f = formData(e);
                    act(async () => {
                      await api("goals", "POST", {
                        title: f.title,
                        description: f.description,
                        successCriteria: f.successCriteria,
                      });
                      setModal("");
                    });
                  }}
                >
                  <Field label="Goal">
                    <input name="title" required maxLength={300} />
                  </Field>
                  <Field label="Why it matters">
                    <textarea name="description" />
                  </Field>
                  <Field label="What success looks like">
                    <textarea name="successCriteria" />
                  </Field>
                  <Submit busy={busy}>Create goal</Submit>
                </form>
              </>
            )}
            {modal === "milestone" && (
              <>
                <h2>Create a milestone</h2>
                <form
                  onSubmit={(e) => {
                    const f = formData(e);
                    act(async () => {
                      await api("milestones", "POST", {
                        ...selected,
                        title: f.title,
                        criteria: f.criterion
                          ? [{ id: "review", label: f.criterion }]
                          : [],
                      });
                      setModal("");
                    });
                  }}
                >
                  <Field label="Milestone">
                    <input name="title" required />
                  </Field>
                  <Field label="Completion criterion">
                    <input
                      name="criterion"
                      placeholder="Optional demonstrated outcome"
                    />
                  </Field>
                  <Submit busy={busy}>Add milestone</Submit>
                </form>
              </>
            )}
            {modal === "unit" && (
              <>
                <h2>A small learning step</h2>
                <form
                  onSubmit={(e) => {
                    const f = formData(e);
                    act(async () => {
                      await api("units", "POST", {
                        ...selected,
                        title: f.title,
                        durationMinutes: Number(f.duration),
                        criteria: f.criterion
                          ? [{ id: "understanding", label: f.criterion }]
                          : [],
                      });
                      setModal("");
                    });
                  }}
                >
                  <Field label="Learning unit">
                    <input name="title" required />
                  </Field>
                  <Field label="Minutes">
                    <input
                      name="duration"
                      type="number"
                      min={5}
                      max={240}
                      defaultValue={30}
                    />
                  </Field>
                  <Field label="Evidence needed to complete">
                    <input
                      name="criterion"
                      placeholder="Explain the idea or demonstrate the result"
                    />
                  </Field>
                  <Submit busy={busy}>Add unit</Submit>
                </form>
              </>
            )}
            {modal === "event" && (
              <>
                <h2>Make room in your week</h2>
                <form
                  onSubmit={(e) => {
                    const f = formData(e);
                    act(async () => {
                      await api("events", "POST", {
                        title: f.title,
                        start: DateTime.fromISO(f.start, { zone }).toISO(),
                        end: DateTime.fromISO(f.end, { zone }).toISO(),
                        timezone: zone,
                        location: f.location,
                        ...(f.goalId ? { goalId: f.goalId } : {}),
                        notes: f.notes,
                      });
                      setModal("");
                    });
                  }}
                >
                  <Field label="Event">
                    <input name="title" required />
                  </Field>
                  <div className="form-row">
                    <Field label="Starts">
                      <input
                        name="start"
                        type="datetime-local"
                        defaultValue={anchor + "T20:00"}
                        required
                      />
                    </Field>
                    <Field label="Ends">
                      <input
                        name="end"
                        type="datetime-local"
                        defaultValue={anchor + "T20:30"}
                        required
                      />
                    </Field>
                  </div>
                  <Field label="Where">
                    <input
                      name="location"
                      placeholder="Home, online, or an address"
                    />
                  </Field>
                  <Field label="Goal (optional)">
                    <select name="goalId">{goalOptions}</select>
                  </Field>
                  <Field label="Notes">
                    <textarea name="notes" />
                  </Field>
                  <Submit busy={busy}>Add event</Submit>
                </form>
              </>
            )}
            {modal === "schedule" && (
              <>
                <h2>Your weekly learning rhythm</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = Object.fromEntries(
                        new FormData(e.currentTarget),
                      ) as Record<string, string>,
                      weekdays = new FormData(e.currentTarget)
                        .getAll("weekdays")
                        .map(Number);
                    act(async () => {
                      await api("schedules", "POST", {
                        title: f.title,
                        goalId: f.goalId,
                        weekdays,
                        localTime: f.time,
                        firstDate: f.firstDate,
                        timezone: zone,
                        durationMinutes: Number(f.duration),
                        location: f.location,
                      });
                      setModal("");
                    });
                  }}
                >
                  <Field label="Session title">
                    <input
                      name="title"
                      required
                      placeholder="Technical learning"
                    />
                  </Field>
                  <Field label="Goal">
                    <select name="goalId" required>
                      {goalOptions}
                    </select>
                  </Field>
                  <div className="weekday-picker">
                    {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                      (day, i) => (
                        <label key={day}>
                          <input
                            type="checkbox"
                            name="weekdays"
                            value={i + 1}
                          />
                          {day}
                        </label>
                      ),
                    )}
                  </div>
                  <div className="form-row">
                    <Field label="Time">
                      <input
                        name="time"
                        type="time"
                        defaultValue="20:00"
                        required
                      />
                    </Field>
                    <Field label="Minutes">
                      <input
                        name="duration"
                        type="number"
                        defaultValue={30}
                        min={5}
                        max={240}
                      />
                    </Field>
                  </div>
                  <Field label="First date">
                    <input
                      name="firstDate"
                      type="date"
                      defaultValue={today}
                      required
                    />
                  </Field>
                  <Field label="Where">
                    <input name="location" defaultValue="Home" />
                  </Field>
                  <Submit busy={busy}>Create rhythm</Submit>
                </form>
              </>
            )}
            {modal === "event-detail" && selected && (
              <>
                <p className="eyebrow">
                  {goalFor(selected)?.title || "APPOINTMENT"}
                </p>
                <h2>{selected.title}</h2>
                <p>
                  {DateTime.fromISO(selected.start)
                    .setZone(zone)
                    .toFormat("cccc, MMMM d · h:mm a")}{" "}
                  – {pretty(selected.end, zone)}
                </p>
                <p>⌖ {selected.location || "Location not set"}</p>
                <p className="muted">
                  {selected.notes || statusLabel(selected.status)}
                </p>
                {selected.learningUnitId && (
                  <button
                    className="primary"
                    onClick={() => {
                      const u = units.find(
                        (x) => x.id === selected.learningUnitId,
                      );
                      if (u) {
                        setSelected({ ...u, occurrenceId: selected.id });
                        setModal("complete");
                      }
                    }}
                  >
                    Report learning
                  </button>
                )}
                <details>
                  <summary>Reschedule this occurrence</summary>
                  <form
                    onSubmit={(e) => {
                      const f = formData(e);
                      act(async () => {
                        await api(`events/${selected.id}`, "PATCH", {
                          expectedVersion: selected.version,
                          start: DateTime.fromISO(f.start, { zone }).toISO(),
                          end: DateTime.fromISO(f.end, { zone }).toISO(),
                          location: f.location,
                        });
                        setModal("");
                      });
                    }}
                  >
                    <Field label="Start">
                      <input
                        name="start"
                        type="datetime-local"
                        defaultValue={DateTime.fromISO(selected.start)
                          .setZone(zone)
                          .toFormat("yyyy-MM-dd'T'HH:mm")}
                        required
                      />
                    </Field>
                    <Field label="End">
                      <input
                        name="end"
                        type="datetime-local"
                        defaultValue={DateTime.fromISO(selected.end)
                          .setZone(zone)
                          .toFormat("yyyy-MM-dd'T'HH:mm")}
                        required
                      />
                    </Field>
                    <Field label="Location">
                      <input name="location" defaultValue={selected.location} />
                    </Field>
                    <Submit busy={busy}>Save occurrence</Submit>
                  </form>
                </details>
                <h3 className="section-space">Prepare for this event</h3>
                {preparations
                  .filter((p) => p.eventId === selected.id)
                  .map((p) => (
                    <p key={p.id}>
                      {p.completed ? "✓" : "○"} {p.title} · {p.dueDate}
                    </p>
                  ))}
                <form
                  onSubmit={(e) => {
                    const f = formData(e);
                    act(() =>
                      api("preparations", "POST", {
                        eventId: selected.id,
                        title: f.title,
                        dueDate: f.dueDate,
                      }),
                    );
                  }}
                >
                  <Field label="Preparation task">
                    <input name="title" required />
                  </Field>
                  <Field label="Due date">
                    <input
                      type="date"
                      name="dueDate"
                      defaultValue={DateTime.fromISO(selected.start)
                        .setZone(zone)
                        .toISODate()!}
                      required
                    />
                  </Field>
                  <Submit busy={busy}>Add preparation</Submit>
                </form>
              </>
            )}
            {modal === "complete" && selected && (
              <>
                <h2>Report actual learning</h2>
                <p>{selected.title}</p>
                <form
                  onSubmit={(e) => {
                    const f = formData(e),
                      data = {
                        goalId: selected.goalId,
                        milestoneId: selected.milestoneId,
                        learningUnitId: selected.id,
                        expectedUnitVersion: selected.version,
                        kind: f.kind,
                        occurredAt: new Date().toISOString(),
                        durationMinutes: Number(f.duration),
                        summary: f.summary,
                        evidence:
                          f.kind === "completed"
                            ? selected.criteria.map((c: Item) => ({
                                criterionId: c.id,
                                result: "met",
                                note: f.summary,
                              }))
                            : [],
                        ...(selected.occurrenceId
                          ? { occurrenceId: selected.occurrenceId }
                          : {}),
                      };
                    act(async () => {
                      await api("learning-updates", "POST", data);
                      setModal("");
                      setNotice(
                        "Learning report saved. Your progress is up to date.",
                      );
                    });
                  }}
                >
                  <Field label="Status">
                    <select name="kind">
                      <option value="completed">Completed</option>
                      <option value="partial">Partial progress</option>
                      <option value="blocked">Blocked</option>
                      <option value="unblocked">Unblocked</option>
                      <option value="skipped">Skipped</option>
                    </select>
                  </Field>
                  <Field label="Minutes spent">
                    <input
                      name="duration"
                      type="number"
                      min={0}
                      max={1440}
                      defaultValue={selected.durationMinutes}
                    />
                  </Field>
                  <Field label="What you demonstrated or what blocked you">
                    <textarea name="summary" required />
                  </Field>
                  {selected.criteria?.length > 0 && (
                    <div className="criteria-box">
                      <p>Completing confirms you met these criteria:</p>
                      {selected.criteria.map((c: Item) => (
                        <p key={c.id}>• {c.label}</p>
                      ))}
                    </div>
                  )}
                  <Submit busy={busy}>Save report</Submit>
                </form>
              </>
            )}
            {modal === "agent" && (
              <>
                <h2>Connect a learning agent</h2>
                {newToken ? (
                  <>
                    <p>
                      Save this credential privately in the agent's runtime
                      configuration.
                    </p>
                    <textarea
                      readOnly
                      value={newToken}
                      aria-label="New agent credential"
                    />
                    <button
                      className="primary"
                      onClick={() =>
                        navigator.clipboard
                          .writeText(newToken)
                          .then(() => setNotice("Credential copied."))
                      }
                    >
                      Copy credential
                    </button>
                  </>
                ) : (
                  <form
                    onSubmit={(e) => {
                      const f = formData(e);
                      act(async () => {
                        const result = await api("agents", "POST", {
                          name: f.name,
                          goalIds: [f.goalId],
                          permissions: [
                            "learning:read",
                            "learning:report",
                            "milestone:report",
                            "curriculum:propose",
                          ],
                        });
                        setNewToken(result.token);
                      });
                    }}
                  >
                    <Field label="Agent name">
                      <input
                        name="name"
                        required
                        placeholder="Technical tutor"
                      />
                    </Field>
                    <Field label="Assigned goal">
                      <select name="goalId" required>
                        {goalOptions}
                      </select>
                    </Field>
                    <p className="muted">
                      This agent can report learning and milestone progress and
                      propose curriculum changes. It cannot change your
                      calendar.
                    </p>
                    <Submit busy={busy}>Create credential</Submit>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
