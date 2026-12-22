import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
export class LifeClient {
  constructor({ url, token }) {
    this.url = url.replace(/\/$/, "");
    this.token = token;
  }
  async request(path, { method = "GET", body, key = randomUUID() } = {}) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const response = await fetch(this.url + "/api/v1/" + path, {
          method,
          headers: {
            authorization: "Bearer " + this.token,
            ...(body
              ? { "content-type": "application/json", "idempotency-key": key }
              : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
        const result = await response.json();
        if (response.ok) return result;
        if (response.status === 429 || response.status >= 500) {
          if (attempt < 4) {
            await new Promise((r) =>
              setTimeout(r, Math.min(30000, 2000 * 2 ** attempt)),
            );
            continue;
          }
        }
        const error = new Error(result.error?.message || "API request failed.");
        error.status = response.status;
        error.code = result.error?.code;
        throw error;
      } catch (error) {
        if (error.status || attempt === 4) throw error;
        await new Promise((r) =>
          setTimeout(r, Math.min(30000, 2000 * 2 ** attempt)),
        );
      }
    }
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [configPath, path, bodyFile] = process.argv.slice(2);
  if (!configPath || !path)
    throw new Error(
      "Usage: node scripts/api-client.mjs <private-config.json> <api-path> [private-body.json]",
    );
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const client = new LifeClient(config);
  const body = bodyFile
    ? JSON.parse(await readFile(bodyFile, "utf8"))
    : undefined;
  console.log(
    JSON.stringify(
      await client.request(path, { method: body ? "POST" : "GET", body }),
      null,
      2,
    ),
  );
}
