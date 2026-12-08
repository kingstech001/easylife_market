import { randomBytes, createHash } from "crypto";
import { SignJWT, jwtVerify } from "jose";

export const GOOGLE_FLOW_COOKIE = "google_auth_flow";
export const flowCookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/api/auth/google", maxAge: 600 };
export function safeGoogleRedirect(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value)) return null;
  return value;
}
export function googleConfig(origin: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const secret = process.env.JWT_SECRET;
  if (!clientId || !clientSecret || !secret || !process.env.REFRESH_TOKEN_SECRET) throw new Error("Google sign-in is not configured");
  const base = process.env.NODE_ENV === "production" ? process.env.NEXT_PUBLIC_APP_URL : origin;
  if (!base) throw new Error("App URL is not configured");
  return { clientId, clientSecret, secret: new TextEncoder().encode(secret), callback: new URL("/api/auth/google/callback", base).toString(), origin: new URL(base).origin };
}
export async function createGoogleFlow(config: ReturnType<typeof googleConfig>, data: { mode: "login" | "signup"; role: "buyer" | "seller"; redirect: string | null }) {
  const state = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const cookie = await new SignJWT({ ...data, state, nonce, verifier }).setProtectedHeader({ alg: "HS256" })
    .setIssuedAt().setExpirationTime("10m").setAudience("google-auth-flow").sign(config.secret);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.callback, response_type: "code", scope: "openid email profile", state, nonce, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", prompt: "select_account" }).toString();
  return { cookie, url };
}
export async function readGoogleFlow(cookie: string, state: string | null, secret: Uint8Array) {
  const { payload } = await jwtVerify(cookie, secret, { algorithms: ["HS256"], audience: "google-auth-flow" });
  if (!state || payload.state !== state || typeof payload.nonce !== "string" || typeof payload.verifier !== "string" ||
    !["login", "signup"].includes(String(payload.mode)) || !["buyer", "seller"].includes(String(payload.role))) throw new Error("Invalid Google flow");
  return { nonce: payload.nonce, verifier: payload.verifier, mode: payload.mode as "login" | "signup", role: payload.role as "buyer" | "seller", redirect: safeGoogleRedirect(payload.redirect) };
}

export function googleIdentity(payload: Record<string, unknown>, nonce: string) {
  if (payload.nonce !== nonce || typeof payload.sub !== "string" || !payload.sub || payload.email_verified !== true || typeof payload.email !== "string") throw new Error("Invalid Google identity");
  const email = payload.email.trim().toLowerCase();
  return { id: payload.sub, email, firstName: typeof payload.given_name === "string" && payload.given_name.trim() ? payload.given_name.trim() : email.split("@")[0], lastName: typeof payload.family_name === "string" ? payload.family_name.trim() : "", authoritative: email.endsWith("@gmail.com") || (typeof payload.hd === "string" && !!payload.hd) };
}
