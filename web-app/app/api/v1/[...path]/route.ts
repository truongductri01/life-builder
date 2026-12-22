import { handle } from "@/lib/service";
import { getStore } from "@/lib/store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function route(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  // Health does not access persistent data; login attempts use a persistent guard.
  const lazy = {
    all: () => getStore().all(),
    commit: (changes: Parameters<ReturnType<typeof getStore>["commit"]>[0]) =>
      getStore().commit(changes),
  };
  return handle(request, lazy, path);
}
export { route as GET, route as POST, route as PATCH };
