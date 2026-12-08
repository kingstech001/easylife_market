import { NextRequest, NextResponse } from "next/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import { googleConfig, readGoogleFlow, googleIdentity, GOOGLE_FLOW_COOKIE, flowCookieOptions } from "@/lib/auth/google";
import { connectToDB } from "@/lib/db";
import User from "@/models/User";
import Store from "@/models/Store";
import Product from "@/models/Product";

const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
export async function GET(request: NextRequest) {
  let origin = request.nextUrl.origin;
  let error = "failed";
  let stage = "configuration";
  function finish(response: NextResponse) {
    response.cookies.set(GOOGLE_FLOW_COOKIE, "", { ...flowCookieOptions, maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  try {
    const config = googleConfig(origin);
    origin = config.origin;
    stage = "flow_validation";
    const flow = await readGoogleFlow(request.cookies.get(GOOGLE_FLOW_COOKIE)?.value || "", request.nextUrl.searchParams.get("state"), config.secret);
    if (request.nextUrl.searchParams.has("error")) { error = "cancelled"; throw new Error("Google cancelled"); }
    const code = request.nextUrl.searchParams.get("code");
    if (!code) throw new Error("Missing code");
    stage = "token_exchange";
    const tokens = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, cache: "no-store", signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, code, code_verifier: flow.verifier, grant_type: "authorization_code", redirect_uri: config.callback }),
    });
    const tokenData = await tokens.json();
    if (!tokens.ok) {
      error = tokenData.error === "invalid_client" ? "configuration" : tokenData.error === "invalid_grant" ? "session_expired" : "token_exchange";
      throw new Error("Token exchange failed");
    }
    stage = "identity_verification";
    const { payload } = await jwtVerify(tokenData.id_token, keys, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: config.clientId, algorithms: ["RS256"] });
    const identity = googleIdentity(payload, flow.nonce);
    stage = "database_connection";
    await connectToDB();
    stage = "account_lookup";
    let user = await User.findOne({ googleId: identity.id });
    if (!user) {
      const existing = await User.findOne({ email: identity.email });
      if (existing) {
        // Google is authoritative for Gmail and verified Workspace mailboxes only.
        if (!identity.authoritative || existing.role === "admin" || (existing.googleId && existing.googleId !== identity.id)) {
          error = "password_required"; throw new Error("Use password sign-in");
        }
        stage = "account_link";
        user = await User.findOneAndUpdate({ _id: existing._id, $or: [{ googleId: { $exists: false } }, { googleId: null }, { googleId: identity.id }] }, {
          $set: { googleId: identity.id, isVerified: true }, $unset: { verificationToken: 1, verificationTokenExpires: 1 },
        }, { new: true });
        if (!user) throw new Error("Account changed");
      } else {
        if (flow.mode !== "signup") { error = "signup_required"; throw new Error("Choose signup role and terms first"); }
        // An unguessable password keeps the existing password model compatible.
        // Google users can choose a password later through the password reset flow.
        stage = "account_creation";
        user = await User.create({ firstName: identity.firstName, lastName: identity.lastName, email: identity.email, googleId: identity.id, role: flow.role, isVerified: true, password: randomBytes(48).toString("base64url") });
      }
    }
    if (user.role === "admin") { error = "password_required"; throw new Error("Use admin password sign-in"); }
    stage = "seller_onboarding";
    let destination = flow.redirect || "/stores";
    if (user.role === "seller") {
      const store = await Store.findOne({ sellerId: user._id }).select("_id").lean() as any;
      destination = !store ? "/create-store" : await Product.exists({ storeId: store._id }) ? "/dashboard/seller" : "/store-builder";
    }
    stage = "session_creation";
    const response = NextResponse.redirect(new URL(destination, origin));
    const accessToken = jwt.sign({ id: user._id.toString(), email: user.email, role: user.role, firstName: user.firstName, lastName: user.lastName }, process.env.JWT_SECRET!, { expiresIn: "1h" });
    const refreshToken = jwt.sign({ id: user._id.toString() }, process.env.REFRESH_TOKEN_SECRET!, { expiresIn: "7d" });
    const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
    response.cookies.set("token", accessToken, { ...options, maxAge: 3600 });
    response.cookies.set("refreshToken", refreshToken, { ...options, maxAge: 604800 });
    return finish(response);
  } catch {
    if (error === "failed") {
      error = ({ configuration: "configuration", flow_validation: "session_expired", token_exchange: "google_unreachable", identity_verification: "identity_verification", database_connection: "database_unavailable", account_lookup: "account_error", account_link: "account_error", account_creation: "account_error", seller_onboarding: "account_error", session_creation: "session_error" } as Record<string, string>)[stage] || "failed";
    }
    console.error("[Google Auth] Callback failed", { stage, reason: error });
    // Never log authorization codes, ID tokens or client secrets.
    const url = new URL(error === "signup_required" ? "/auth/register" : "/auth/login", origin);
    url.searchParams.set("google_error", error);
    return finish(NextResponse.redirect(url));
  }
}
