import { EmailClient, EmailMessage } from "@azure/communication-email";
import { randomUUID } from "node:crypto";
import { ApiError, Doc } from "./model";
import { Store, record } from "./store";
export interface EmailTransport {
  send(
    message: EmailMessage,
    operationId: string,
    resumeFrom: string | undefined,
    onResume: (token: string) => Promise<void>,
  ): Promise<{ id: string; status: string }>;
}
export function emailConfigured() {
  return Boolean(
    process.env.EMAIL_CONNECTION_STRING &&
    process.env.EMAIL_SENDER_ADDRESS &&
    process.env.DAILY_EMAIL_TO &&
    process.env.PUBLIC_APP_URL,
  );
}
export function azureEmailTransport(): EmailTransport {
  if (!emailConfigured())
    throw new ApiError(
      503,
      "EMAIL_NOT_CONFIGURED",
      "Email delivery is not configured.",
    );
  const client = new EmailClient(process.env.EMAIL_CONNECTION_STRING!);
  return {
    async send(message, operationId, resumeFrom, onResume) {
      const poller = await client.beginSend(message, {
        operationId,
        resumeFrom,
        updateIntervalInMs: 1000,
      });
      await onResume(poller.toString());
      const result = await poller.pollUntilDone();
      return { id: result.id, status: result.status };
    },
  };
}
function result(doc: Doc, alreadySent = false) {
  return {
    id: doc.id,
    date: doc.date,
    status: doc.state,
    operationId: doc.operationId,
    alreadySent,
  };
}
async function revise(
  store: Store,
  id: string,
  leaseId: string,
  fields: Record<string, unknown>,
) {
  const current = (await store.all()).find((x) => x.id === id);
  if (!current || current.leaseId !== leaseId)
    throw new ApiError(
      409,
      "DELIVERY_LEASE_LOST",
      "Another worker owns this delivery.",
    );
  const updated = record(
    "emailNotification",
    { ...current, ...fields },
    current,
  );
  await store.commit([{ doc: updated, previous: current }]);
  return updated;
}
export async function deliverEmail(
  store: Store,
  id: string,
  transport?: EmailTransport,
) {
  let current = (await store.all()).find(
    (x) => x.id === id && x.type === "emailNotification",
  );
  if (!current)
    throw new ApiError(404, "NOT_FOUND", "Email delivery record not found.");
  if (current.state === "accepted") return result(current, true);
  if (current.state === "sending" && current.leaseUntil > Date.now())
    return { ...result(current), status: "pending" };
  const sender = transport || azureEmailTransport();
  const leaseId = randomUUID();
  const claimed = record(
    "emailNotification",
    {
      ...current,
      state: "sending",
      leaseId,
      leaseUntil: Date.now() + 180000,
      attempts: (current.attempts || 0) + 1,
    },
    current,
  );
  try {
    await store.commit([{ doc: claimed, previous: current }]);
  } catch (error) {
    if (error instanceof ApiError && error.status === 412) {
      current = (await store.all()).find((x) => x.id === id)!;
      return current.state === "accepted"
        ? result(current, true)
        : { ...result(current), status: "pending" };
    }
    throw error;
  }
  try {
    const response = await sender.send(
      {
        senderAddress: process.env.EMAIL_SENDER_ADDRESS!,
        recipients: { to: [{ address: process.env.DAILY_EMAIL_TO! }] },
        content: {
          subject: claimed.subject,
          html: claimed.html,
          plainText: claimed.plainText,
        },
        disableUserEngagementTracking: true,
      },
      claimed.operationId,
      claimed.resumeToken,
      async (token) => {
        await revise(store, id, leaseId, { resumeToken: token });
      },
    );
    if (response.status !== "Succeeded")
      throw new ApiError(
        503,
        "EMAIL_PROVIDER_FAILED",
        "The email provider did not accept the message.",
      );
    const accepted = await revise(store, id, leaseId, {
      state: "accepted",
      acceptedAt: new Date().toISOString(),
      leaseUntil: 0,
      providerOperationId: response.id,
    });
    return result(accepted);
  } catch (error) {
    try {
      await revise(store, id, leaseId, {
        state: "retryable",
        leaseUntil: 0,
        lastErrorCode:
          error instanceof ApiError ? error.code : "EMAIL_TRANSPORT_ERROR",
      });
    } catch {}
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      503,
      "EMAIL_DELIVERY_RETRYABLE",
      "Email delivery could not be confirmed. Retry the same request; the provider operation ID is preserved.",
    );
  }
}
