import "./globals.css";
export const metadata = {
  title: "Life Builder",
  description: "A calm place for your week and your goals.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
