import { NextRequest, NextResponse } from "next/server";
import { createGoogleFlow, googleConfig, safeGoogleRedirect, GOOGLE_FLOW_COOKIE, flowCookieOptions } from "@/lib/auth/google";

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("mode") === "signup" ? "signup" : "login";
  try {
    const config = googleConfig(request.nextUrl.origin);
    const role = request.nextUrl.searchParams.get("role") === "seller" ? "seller" : "buyer";
    if (mode === "signup" && request.nextUrl.searchParams.get("terms") !== "accepted") throw new Error("Terms required");
    const { cookie, url } = await createGoogleFlow(config, { mode, role, redirect: safeGoogleRedirect(request.nextUrl.searchParams.get("redirect")) });
    const response = NextResponse.redirect(url);
    response.cookies.set(GOOGLE_FLOW_COOKIE, cookie, flowCookieOptions);
    return response;
  } catch {
    const url = new URL(mode === "signup" ? "/auth/register" : "/auth/login", request.url);
    url.searchParams.set("google_error", "unavailable");
    return NextResponse.redirect(url);
  }
}
