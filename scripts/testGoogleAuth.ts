import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { SignJWT } from "jose";
import { createGoogleFlow, readGoogleFlow, safeGoogleRedirect, googleIdentity } from "../lib/auth/google";

async function main() {
  const secret = new TextEncoder().encode("test-secret-for-google-flow-32-bytes");
  const config = { clientId: "test-client", clientSecret: "test-secret", secret, callback: "http://localhost:3000/api/auth/google/callback", origin: "http://localhost:3000" };
  const { cookie, url } = await createGoogleFlow(config, { mode: "signup", role: "seller", redirect: "/checkout" });
  const flow = await readGoogleFlow(cookie, url.searchParams.get("state"), secret);
  assert.equal(flow.role, "seller");
  assert.equal(flow.mode, "signup");
  assert.equal(flow.redirect, "/checkout");
  assert.equal(url.searchParams.get("code_challenge"), createHash("sha256").update(flow.verifier).digest("base64url"));
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("nonce"), flow.nonce);
  assert.equal(url.searchParams.get("scope"), "openid email profile");
  await assert.rejects(readGoogleFlow(cookie, "wrong-state", secret));
  await assert.rejects(readGoogleFlow(cookie, null, secret));
  await assert.rejects(readGoogleFlow(cookie, url.searchParams.get("state"), new TextEncoder().encode("wrong-secret")));
  const expired = await new SignJWT({ state: "s", nonce: "n", verifier: "v", role: "buyer", mode: "login" })
    .setProtectedHeader({ alg: "HS256" }).setAudience("google-auth-flow").setExpirationTime(1).sign(secret);
  await assert.rejects(readGoogleFlow(expired, "s", secret));
  const admin = await new SignJWT({ state: "s", nonce: "n", verifier: "v", role: "admin", mode: "signup" })
    .setProtectedHeader({ alg: "HS256" }).setAudience("google-auth-flow").setExpirationTime("10m").sign(secret);
  await assert.rejects(readGoogleFlow(admin, "s", secret));
  for (const value of ["https://evil.test", "//evil.test", "/\\evil.test", "/\n/evil.test", null]) assert.equal(safeGoogleRedirect(value), null);
  assert.equal(safeGoogleRedirect("/checkout?step=payment"), "/checkout?step=payment");
  const identity = { sub: "google-account-id", email: "BUYER@gmail.com", email_verified: true, nonce: "n", given_name: "Buyer", family_name: "Test" };
  assert.equal(googleIdentity(identity, "n").email, "buyer@gmail.com");
  assert.equal(googleIdentity(identity, "n").authoritative, true);
  assert.equal(googleIdentity({ ...identity, email: "user@example.com" }, "n").authoritative, false);
  assert.equal(googleIdentity({ ...identity, email: "user@example.com", hd: "example.com" }, "n").authoritative, true);
  assert.throws(() => googleIdentity(identity, "wrong-nonce"));
  assert.throws(() => googleIdentity({ ...identity, email_verified: false }, "n"));
  assert.throws(() => googleIdentity({ ...identity, sub: "" }, "n"));
  console.log("Google auth checks passed: signed flow, state, PKCE, nonce, expiry, role restrictions, redirect safety and verified Google identity.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
