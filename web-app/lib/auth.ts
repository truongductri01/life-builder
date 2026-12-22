import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { ApiError, Doc } from "./model";
export type Actor = {
  id: string;
  owner: boolean;
  goalIds: string[];
  permissions: string[];
};
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function equal(a: string, b: string) {
  return (
    a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
export function ownerKey(value: string) {
  const hash = process.env.OWNER_TOKEN_HASH;
  return Boolean(hash && equal(digest(value), hash));
}
export function loginPassword(value: string) {
  const hash = process.env.APP_PASSWORD_HASH || process.env.OWNER_TOKEN_HASH;
  return Boolean(hash && equal(digest(value), hash));
}
function signingSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new ApiError(
      503,
      "AUTH_NOT_CONFIGURED",
      "Configure the private session signing secret.",
    );
  return secret;
}
export function session() {
  const value = Buffer.from(
    JSON.stringify({
      exp: Date.now() + 8 * 60 * 60 * 1000,
      nonce: randomBytes(16).toString("hex"),
    }),
  ).toString("base64url");
  return (
    value +
    "." +
    createHmac("sha256", signingSecret()).update(value).digest("base64url")
  );
}
function validSession(value: string) {
  try {
    const [body, sig] = value.split(".");
    return Boolean(
      body &&
      sig &&
      equal(
        sig,
        createHmac("sha256", signingSecret()).update(body).digest("base64url"),
      ) &&
      JSON.parse(Buffer.from(body, "base64url").toString()).exp > Date.now(),
    );
  } catch {
    return false;
  }
}
export function authenticate(request: Request, docs: Doc[]): Actor {
  const auth = request.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const token = auth.slice(7);
    if (ownerKey(token))
      return { id: "owner", owner: true, goalIds: ["*"], permissions: ["*"] };
    const hash = digest(token);
    const agent = docs.find(
      (x) => x.type === "agent" && !x.revoked && equal(x.tokenHash, hash),
    );
    if (agent)
      return {
        id: agent.id,
        owner: false,
        goalIds: agent.goalIds,
        permissions: agent.permissions,
      };
  } else {
    const cookie = request.headers
      .get("cookie")
      ?.split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith("life_session="))
      ?.slice("life_session=".length);
    if (cookie && validSession(cookie)) {
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
        const origin = request.headers.get("origin");
        const host =
          request.headers.get("x-forwarded-host") ||
          request.headers.get("host") ||
          new URL(request.url).host;
        if (!origin || new URL(origin).host !== host)
          throw new ApiError(
            403,
            "ORIGIN_DENIED",
            "Use the website origin for session-based writes.",
          );
      }
      return { id: "owner", owner: true, goalIds: ["*"], permissions: ["*"] };
    }
  }
  throw new ApiError(
    401,
    "UNAUTHENTICATED",
    "Sign in or supply an authorized API credential.",
  );
}
export function permit(actor: Actor, permission: string, goalId?: string) {
  if (actor.owner) return;
  if (
    !actor.permissions.includes(permission) ||
    (goalId && !actor.goalIds.includes("*") && !actor.goalIds.includes(goalId))
  )
    throw new ApiError(
      403,
      "FORBIDDEN",
      "This agent is not authorized for this action or goal.",
    );
}
export function onlyOwner(actor: Actor) {
  if (!actor.owner)
    throw new ApiError(
      403,
      "OWNER_REQUIRED",
      "Only the owner can change this configuration.",
    );
}
export const publicDoc = (doc: Doc) => {
  const { _etag, tokenHash, ...safe } = doc;
  return safe;
};
