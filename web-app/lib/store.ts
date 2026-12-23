import type { Container } from "@azure/cosmos";
import { getCosmosContainer, getModuleContainer } from "./platform/cosmos";
import { appDefinition } from "./platform/registry";
import { randomUUID } from "node:crypto";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { ApiError, Doc } from "./model";
export type Change = { doc: Doc; previous?: Doc };
export interface Store {
  all(): Promise<Doc[]>;
  commit(changes: Change[]): Promise<void>;
}
export function record(
  type: string,
  data: Record<string, any>,
  previous?: Doc,
): Doc {
  return {
    ...data,
    id: data.id || randomUUID(),
    userId: "owner",
    type,
    version: randomUUID(),
    ...(previous ? { _etag: previous._etag } : {}),
  };
}
export class MemoryStore implements Store {
  protected docs = new Map<string, Doc>();
  async all() {
    return structuredClone([...this.docs.values()]);
  }
  async commit(changes: Change[]) {
    for (const { doc, previous } of changes) {
      const current = this.docs.get(doc.id);
      if (previous ? current?.version !== previous.version : Boolean(current))
        throw new ApiError(
          412,
          "WRITE_CONFLICT",
          "State changed; reread before submitting a revised command.",
        );
    }
    for (const { doc } of changes) this.docs.set(doc.id, structuredClone(doc));
  }
}
class FileStore extends MemoryStore {
  private loaded = false;
  private queue: Promise<void> = Promise.resolve();
  constructor(private path: string) {
    super();
  }
  private async load() {
    if (this.loaded) return;
    try {
      const data = JSON.parse(await readFile(this.path, "utf8"));
      this.docs = new Map(data.map((d: Doc) => [d.id, d]));
    } catch (e: any) {
      if (e.code !== "ENOENT") throw e;
    }
    this.loaded = true;
  }
  async all() {
    await this.queue;
    await this.load();
    return super.all();
  }
  async commit(changes: Change[]) {
    const op = this.queue.then(async () => {
      await this.load();
      const before = new Map(this.docs);
      await super.commit(changes);
      try {
        await mkdir(dirname(this.path), { recursive: true });
        await writeFile(
          this.path + ".tmp",
          JSON.stringify([...this.docs.values()]),
        );
        await rename(this.path + ".tmp", this.path);
      } catch (e) {
        this.docs = before;
        throw e;
      }
    });
    this.queue = op.catch(() => {});
    return op;
  }
}
export class CosmosStore implements Store {
  constructor(
    private container: Container = getCosmosContainer(
      process.env.COSMOS_CONTAINER || "records",
    ),
  ) {}
  async all() {
    const { resources } = await this.container.items
      .query<Doc>(
        {
          query: "SELECT * FROM c WHERE c.userId = @userId",
          parameters: [{ name: "@userId", value: "owner" }],
        },
        { partitionKey: "owner", maxItemCount: 100 },
      )
      .fetchAll();
    if (resources.length > 10000)
      throw new ApiError(
        503,
        "CAPACITY_LIMIT",
        "This MVP needs a paginated storage upgrade.",
      );
    return resources;
  }
  async commit(changes: Change[]) {
    if (changes.length === 0) return;
    if (changes.length > 100)
      throw new ApiError(
        422,
        "BATCH_LIMIT",
        "Split this command into smaller batches.",
      );
    const operations = changes.map(({ doc, previous }) => {
      const clean = { ...doc };
      delete clean._etag;
      return previous
        ? {
            operationType: "Replace" as const,
            id: doc.id,
            resourceBody: clean,
            ifMatch: previous._etag,
          }
        : { operationType: "Create" as const, resourceBody: clean };
    });
    const result = await this.container.items.batch(operations, "owner");
    const failed = result.result?.find(
      (x) => x.statusCode >= 400 && x.statusCode !== 424,
    );
    const code = failed?.statusCode || result.code || 200;
    if (code === 409 || code === 412)
      throw new ApiError(
        412,
        "WRITE_CONFLICT",
        "State changed; reread current context.",
      );
    if (code >= 400)
      throw new ApiError(
        503,
        "STORAGE_UNAVAILABLE",
        "Persistent storage is unavailable. Retry with the same idempotency key.",
      );
  }
}
let singleton: Store;
export function getStore(): Store {
  if (!singleton) {
    if (process.env.COSMOS_ENDPOINT) singleton = new CosmosStore();
    else if (
      process.env.NODE_ENV !== "production" &&
      process.env.STORE_MODE === "file"
    )
      singleton = new FileStore(process.env.DATA_FILE || ".data/state.json");
    else
      throw new ApiError(
        503,
        "STORAGE_NOT_CONFIGURED",
        "Configure Cosmos for production or explicitly enable the local file store.",
      );
  }
  return singleton;
}

const moduleStores = new Map<string, Store>();
/** A fixed manifest app ID selects storage. Never accept a container name from HTTP input. */
export function getModuleStore(appId: string): Store {
  const app = appDefinition(appId);
  if (
    !app ||
    app.status === "planned" ||
    !app.container ||
    appId === "life-builder"
  )
    throw new ApiError(404, "APP_NOT_AVAILABLE", "This app is not available.");
  let store = moduleStores.get(appId);
  if (!store) {
    if (process.env.COSMOS_ENDPOINT)
      store = new CosmosStore(getModuleContainer(appId));
    else if (
      process.env.NODE_ENV !== "production" &&
      process.env.STORE_MODE === "file"
    ) {
      const base = process.env.DATA_FILE || ".data/state.json";
      store = new FileStore(base + "." + app.id + ".json");
    } else
      throw new ApiError(
        503,
        "STORAGE_NOT_CONFIGURED",
        "Configure persistent module storage.",
      );
    moduleStores.set(appId, store);
  }
  return store;
}
