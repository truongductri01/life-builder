import catalog from "../../modules/catalog.json";
export interface AppDefinition {
  id: string;
  name: string;
  description: string;
  route: string;
  status: "ready" | "preview" | "planned";
  icon: string;
  container: string | null;
  permissions: string[];
}
export const apps = catalog as AppDefinition[];
export function appDefinition(id: string) {
  return apps.find((app) => app.id === id);
}
export const modulePermissions = apps.flatMap((app) => app.permissions);
