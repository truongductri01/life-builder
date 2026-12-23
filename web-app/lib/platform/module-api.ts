import { authenticate, ownerKey, permit, type Actor } from "../auth";
import { ApiError } from "../model";
import { getStore, getModuleStore, type Store } from "../store";
import { appDefinition } from "./registry";
import { apiFailure } from "./http";
export type ModuleContext = { actor: Actor; store: Store; path: string[] };
type Handler = {
  permission: string;
  handle: (request: Request, context: ModuleContext) => Promise<Response>;
};
export function createModuleRoute(
  appId: string,
  handlers: Partial<Record<"GET" | "POST" | "PATCH" | "DELETE", Handler>>,
  dependencies: {
    identityStore?: () => Store;
    moduleStore?: (id: string) => Store;
  } = {},
) {
  return async (
    request: Request,
    context: { params: Promise<{ path?: string[] }> },
  ) => {
    try {
      const app = appDefinition(appId);
      if (!app || app.status === "planned" || appId === "life-builder")
        throw new ApiError(
          404,
          "APP_NOT_AVAILABLE",
          "This app is not available.",
        );
      const handler = handlers[request.method as keyof typeof handlers];
      if (!handler)
        throw new ApiError(405, "METHOD_NOT_ALLOWED", "Unsupported method.");
      if (!app.permissions.includes(handler.permission))
        throw new ApiError(
          500,
          "INVALID_MODULE_PERMISSION",
          "Module permission is not registered.",
        );
      const bearer = request.headers.get("authorization")?.startsWith("Bearer ")
        ? request.headers.get("authorization")!.slice(7)
        : null;
      // Browser sessions and owner keys need no identity lookup. Agents always use the shared identity store.
      const identities =
        bearer && !ownerKey(bearer)
          ? await (dependencies.identityStore || getStore)().all()
          : [];
      const actor = authenticate(request, identities);
      permit(actor, handler.permission);
      // Authentication/permission checks run before touching module storage.
      const store = (dependencies.moduleStore || getModuleStore)(appId);
      const { path = [] } = await context.params;
      return await handler.handle(request, { actor, store, path });
    } catch (error) {
      return apiFailure(error);
    }
  };
}
