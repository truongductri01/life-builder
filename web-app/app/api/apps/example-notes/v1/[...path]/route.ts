import { createModuleRoute } from "@/lib/platform/module-api";
import { notesService } from "@/modules/example-notes/service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const route = createModuleRoute("example-notes", {
  GET: { permission: "example-notes:read", handle: notesService },
  POST: { permission: "example-notes:write", handle: notesService },
});
export { route as GET, route as POST };
