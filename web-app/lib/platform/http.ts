import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError } from "../model";
export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}
export async function readJson(request: Request) {
  const text = await request.text();
  if (text.length > 256000)
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Use a smaller request.");
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Supply valid JSON.");
  }
}
export function apiFailure(error: unknown) {
  const requestId = randomUUID();
  if (error instanceof ApiError)
    return json(
      { error: { code: error.code, message: error.message, requestId } },
      error.status,
    );
  if (error instanceof z.ZodError)
    return json(
      {
        error: {
          code: "INVALID_REQUEST",
          message: "Request validation failed.",
          requestId,
        },
      },
      400,
    );
  console.error(
    JSON.stringify({
      requestId,
      error: error instanceof Error ? error.name : "UnknownError",
    }),
  );
  return json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "The service could not complete this request.",
        requestId,
      },
    },
    500,
  );
}
