import { createHmac } from "node:crypto";
import { ApiError, type Doc } from "../model";
import { digest, type Actor } from "../auth";
import { record, type Store, type Change } from "../store";
export async function command(
  store: Store,
  actor: Actor,
  key: string | null,
  payload: unknown,
  run: (docs: Doc[]) => { changes: Change[]; result: any },
) {
  if (!key || key.length > 200)
    throw new ApiError(
      400,
      "IDEMPOTENCY_KEY_REQUIRED",
      "Supply a stable Idempotency-Key for this logical command.",
    );
  const commandId = "cmd-" + digest(actor.id + ":" + key),
    hash = digest(JSON.stringify(payload));
  for (let attempt = 0; attempt < 3; attempt++) {
    const docs = await store.all(),
      existing = docs.find((x) => x.id === commandId);
    if (existing) {
      if (existing.requestHash !== hash)
        throw new ApiError(
          409,
          "IDEMPOTENCY_KEY_REUSED",
          "This key was already used for another request.",
        );
      return existing.result?.agent && (payload as any).path === "agents"
        ? {
            ...existing.result,
            token: createHmac("sha256", process.env.SESSION_SECRET!)
              .update(actor.id + ":" + key)
              .digest("hex"),
          }
        : existing.result;
    }
    const operation = run(docs);
    const audit = record("command", {
      id: commandId,
      actorId: actor.id,
      recordedAt: new Date().toISOString(),
      requestHash: hash,
      result: operation.result?.token
        ? { agent: operation.result.agent }
        : operation.result,
    });
    try {
      await store.commit([...operation.changes, { doc: audit }]);
      return operation.result;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 412) || attempt === 2)
        throw e;
    }
  }
  throw new ApiError(503, "COMMAND_FAILED", "Retry with the same key.");
}
