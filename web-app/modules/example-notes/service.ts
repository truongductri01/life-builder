import { z } from "zod";
import { ApiError } from "../../lib/model";
import { record, type Store } from "../../lib/store";
import { command } from "../../lib/platform/commands";
import { publicDoc, type Actor } from "../../lib/auth";
import { json, readJson } from "../../lib/platform/http";
export async function notesService(
  request: Request,
  { actor, store, path }: { actor: Actor; store: Store; path: string[] },
) {
  if (path.join("/") !== "entries")
    throw new ApiError(404, "NOT_FOUND", "Route not found.");
  if (request.method === "GET") {
    const url = new URL(request.url);
    const limit = z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .parse(url.searchParams.get("limit") || 25);
    const cursor = url.searchParams.get("cursor");
    const entries = (await store.all())
      .filter((doc) => doc.type === "note")
      .sort((a, b) => a.id.localeCompare(b.id));
    const index = cursor ? entries.findIndex((doc) => doc.id === cursor) : -1;
    if (cursor && index === -1)
      throw new ApiError(400, "INVALID_CURSOR", "Start a new page query.");
    const page = entries.slice(index + 1, index + 1 + limit);
    return json({
      entries: page.map(publicDoc),
      nextCursor: index + 1 + limit < entries.length ? page.at(-1)?.id : null,
    });
  }
  const data = z
    .object({
      title: z.string().trim().min(1).max(120),
      text: z.string().trim().min(1).max(4000),
    })
    .strict()
    .parse(await readJson(request));
  const result = await command(
    store,
    actor,
    request.headers.get("idempotency-key"),
    { appId: "example-notes", method: "POST", path: "entries", data },
    () => {
      const note = record("note", {
        ...data,
        actorId: actor.id,
        recordedAt: new Date().toISOString(),
      });
      return { changes: [{ doc: note }], result: publicDoc(note) };
    },
  );
  return json(result, 201);
}
