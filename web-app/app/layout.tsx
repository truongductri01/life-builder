import type { Viewport } from "next";
import "./globals.css";
import { SessionGate } from "@/components/platform/session-gate";
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#f7f7f2",
};
export const metadata = {
  title: "Personal Workspace",
  description: "Your apps, plans, and progress in one place.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SessionGate>{children}</SessionGate>
      </body>
    </html>
  );
}
