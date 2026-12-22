import { ApiError } from "./model";
import { Store, record } from "./store";
import { loginPassword } from "./auth";
const ID = "system-login-guard",
  WINDOW = 15 * 60 * 1000,
  MAX_FAILURES = 5;
export async function attemptLogin(
  store: Store,
  password: string,
  now = Date.now(),
) {
  for (let retry = 0; retry < 5; retry++) {
    const current = (await store.all()).find((x) => x.id === ID);
    if (current?.blockedUntil > now)
      throw new ApiError(
        429,
        "LOGIN_LOCKED",
        "Too many failed sign-in attempts. Try again in 15 minutes.",
      );
    const valid = loginPassword(password),
      active = Boolean(current && current.windowStart + WINDOW > now),
      failures = valid ? 0 : (active ? current!.failedAttempts : 0) + 1;
    const guard = record(
      "loginGuard",
      {
        id: ID,
        windowStart: active ? current!.windowStart : now,
        failedAttempts: failures,
        blockedUntil: failures >= MAX_FAILURES ? now + WINDOW : 0,
      },
      current,
    );
    try {
      await store.commit([{ doc: guard, previous: current }]);
    } catch (error) {
      if (error instanceof ApiError && error.status === 412) continue;
      throw error;
    }
    if (!valid)
      throw new ApiError(401, "INVALID_PASSWORD", "The password is not valid.");
    return;
  }
  throw new ApiError(
    429,
    "LOGIN_BUSY",
    "Sign-in attempts are being processed. Try again shortly.",
  );
}
