export async function requestApi<T = any>(
  prefix: string,
  path: string,
  method = "GET",
  body?: unknown,
  key = crypto.randomUUID(),
): Promise<T> {
  try {
    const response = await fetch(prefix + path, {
      method,
      headers:
        body === undefined
          ? undefined
          : { "content-type": "application/json", "idempotency-key": key },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const data = await response.json();
    if (!response.ok)
      throw Object.assign(new Error(data.error?.message || "Request failed."), {
        status: response.status,
      });
    return data;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    )
      throw new Error(
        "The app is taking too long to connect. Please try again.",
      );
    throw error;
  }
}
