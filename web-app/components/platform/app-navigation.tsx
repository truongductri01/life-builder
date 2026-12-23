"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { apps } from "../../lib/platform/registry";
import { useWorkspaceSession } from "./session-gate";
import styles from "./platform.module.css";
export function AppNavigation() {
  const pathname = usePathname();
  const { signOut } = useWorkspaceSession();
  const [error, setError] = useState("");
  return (
    <header className={styles.navigation}>
      <Link href="/" className={styles.home}>
        ◈ Apps home
      </Link>
      <nav aria-label="Workspace apps" className={styles.appLinks}>
        {apps
          .filter((app) => app.status !== "planned")
          .map((app) => (
            <Link
              key={app.id}
              href={app.route}
              aria-current={pathname.startsWith(app.route) ? "page" : undefined}
            >
              {app.name}
            </Link>
          ))}
      </nav>
      <button
        className={styles.secondary}
        onClick={() => signOut().catch((e) => setError(e.message))}
      >
        Sign out
      </button>
      {error && <span role="alert">{error}</span>}
    </header>
  );
}
