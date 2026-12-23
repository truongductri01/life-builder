import { AppNavigation } from "@/components/platform/app-navigation";
export default function AppsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <AppNavigation />
      {children}
    </>
  );
}
