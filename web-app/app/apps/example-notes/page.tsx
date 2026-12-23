"use client";
import { useEffect, useState, type FormEvent } from "react";
import { requestApi } from "@/lib/platform/client";
import styles from "@/components/platform/platform.module.css";
type Note = { id: string; title: string; text: string; recordedAt: string };
export default function Notes() {
  const [entries, setEntries] = useState<Note[]>([]),
    [cursor, setCursor] = useState<string | null>(null);
  const [title, setTitle] = useState(""),
    [text, setText] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const prefix = "/api/apps/example-notes/v1/";
  async function load(next?: string) {
    const page = await requestApi<{
      entries: Note[];
      nextCursor: string | null;
    }>(prefix, "entries" + (next ? "?cursor=" + encodeURIComponent(next) : ""));
    setEntries((previous) =>
      next ? [...previous, ...page.entries] : page.entries,
    );
    setCursor(page.nextCursor);
  }
  useEffect(() => {
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await requestApi(prefix, "entries", "POST", { title, text });
      setTitle("");
      setText("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className={styles.homeMain}>
      <p className={styles.eyebrow}>PREVIEW APP</p>
      <h1>Notes workspace</h1>
      <p>
        A simple space for notes. This preview demonstrates a separate app and
        persistent data.
      </p>
      <div className={styles.notesGrid}>
        <section className={styles.card}>
          <h2>Add a note</h2>
          <form onSubmit={save}>
            <label className={styles.field}>
              Title
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                required
              />
            </label>
            <label className={styles.field}>
              Note
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={4000}
                required
              />
            </label>
            <button className={styles.primary} disabled={busy}>
              {busy ? "Saving…" : "Save note"}
            </button>
          </form>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </section>
        <section aria-label="Saved notes">
          {loading ? (
            <p role="status">Loading notes…</p>
          ) : entries.length === 0 ? (
            <p>No notes yet. Add your first note.</p>
          ) : (
            entries.map((note) => (
              <article className={styles.card} key={note.id}>
                <h2>{note.title}</h2>
                <p className={styles.noteText}>{note.text}</p>
                <small>{new Date(note.recordedAt).toLocaleString()}</small>
              </article>
            ))
          )}
          {cursor && (
            <button
              className={styles.secondary}
              onClick={() => load(cursor).catch((e) => setError(e.message))}
            >
              Load more
            </button>
          )}
        </section>
      </div>
    </main>
  );
}
