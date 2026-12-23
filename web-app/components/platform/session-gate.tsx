"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { requestApi } from "../../lib/platform/client";
import styles from "./platform.module.css";
const SessionContext = createContext<{ signOut: () => Promise<void> } | null>(
  null,
);
export function useWorkspaceSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("Wrap this app with SessionGate.");
  return value;
}
export function SessionGate({ children }: { children: ReactNode }) {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    requestApi("/api/v1/", "auth/session")
      .then(() => setAuthenticated(true))
      .catch((e) => {
        setAuthenticated(false);
        if (e.status !== 401)
          setError(e.message || "Unable to connect. Please try again.");
      });
  }, []);
  async function signOut() {
    await requestApi("/api/v1/", "auth/logout", "POST", {});
    setAuthenticated(false);
  }
  async function login(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await requestApi("/api/v1/", "auth/session", "POST", { token: password });
      setPassword("");
      setAuthenticated(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }
  if (authenticated === null)
    return (
      <main className={styles.login}>
        <p role="status">Opening your workspace…</p>
      </main>
    );
  if (!authenticated)
    return (
      <main className={styles.login}>
        <section className={styles.loginCard}>
          <span className={styles.mark}>T</span>
          <p className={styles.eyebrow}>YOUR APPS, TOGETHER</p>
          <h1>Your personal workspace</h1>
          <p>One place for your plans, learning, and the apps you build.</p>
          <form onSubmit={login}>
            <label className={styles.field}>
              Password
              <input
                type="password"
                name="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                enterKeyHint="go"
                minLength={4}
                required
              />
            </label>
            <button className={styles.primary} disabled={busy}>
              {busy ? "Signing in…" : "Open my workspace"}
            </button>
          </form>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <small>
            Your password stays private. Repeated failed attempts are
            temporarily blocked.
          </small>
        </section>
      </main>
    );
  return (
    <SessionContext.Provider value={{ signOut }}>
      {children}
    </SessionContext.Provider>
  );
}
