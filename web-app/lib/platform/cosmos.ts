import { CosmosClient } from "@azure/cosmos";
import { DefaultAzureCredential } from "@azure/identity";
import { ApiError } from "../model";
import { appDefinition } from "./registry";
let client: CosmosClient | undefined;
/** Server-side only. One SDK client/credential per process; containers are handles, not creations. */
export function getCosmosClient() {
  if (!client) {
    if (!process.env.COSMOS_ENDPOINT)
      throw new ApiError(
        503,
        "STORAGE_NOT_CONFIGURED",
        "Configure Cosmos for production.",
      );
    client = new CosmosClient({
      endpoint: process.env.COSMOS_ENDPOINT,
      aadCredentials: new DefaultAzureCredential(),
    });
  }
  return client;
}
export function getCosmosContainer(name: string) {
  return getCosmosClient()
    .database(process.env.COSMOS_DATABASE || "life")
    .container(name);
}
/** For a module-specific paged repository; app IDs are fixed server configuration. */
export function getModuleContainer(appId: string) {
  const app = appDefinition(appId);
  if (
    !app ||
    !app.container ||
    app.status === "planned" ||
    appId === "life-builder"
  )
    throw new ApiError(404, "APP_NOT_AVAILABLE", "This app is not available.");
  return getCosmosContainer(app.container);
}
