"use client";
import Link from "next/link";
import { apps } from "../lib/platform/registry";
import { AppNavigation } from "../components/platform/app-navigation";
import styles from "../components/platform/platform.module.css";
export default function WorkspaceHome() {
  return (
    <>
      <AppNavigation />
      <main className={styles.homeMain}>
        <div className={styles.homeHeading}>
          <p className={styles.eyebrow}>YOUR PERSONAL WORKSPACE</p>
          <h1>What would you like to open?</h1>
          <p>
            Your plans, projects, and progress—each with a space of its own.
          </p>
        </div>
        <div className={styles.cards}>
          {apps.map((app) => (
            <article className={styles.card} key={app.id}>
              <div className={styles.cardTop}>
                <span className={styles.appIcon} aria-hidden="true">
                  {app.icon}
                </span>
                <span className={styles.badge}>
                  {app.status === "ready"
                    ? "Available"
                    : app.status === "preview"
                      ? "Preview"
                      : "Coming soon"}
                </span>
              </div>
              <h2>{app.name}</h2>
              <p>{app.description}</p>
              {app.status === "planned" ? (
                <span className={styles.planned}>Planned workspace</span>
              ) : (
                <Link className={styles.open} href={app.route}>
                  Open {app.name}
                  <span aria-hidden="true"> ↗</span>
                </Link>
              )}
            </article>
          ))}
        </div>
      </main>
    </>
  );
}
