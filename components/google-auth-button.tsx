"use client";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";

export function GoogleAuthButton({ signup = false, role = "buyer", acceptTerms = false }: { signup?: boolean; role?: "buyer" | "seller"; acceptTerms?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const error = new URLSearchParams(window.location.search).get("google_error");
    const messages: Record<string, string> = {
      unavailable: "Google sign-in is not configured yet. Please use email and password.",
      failed: "Google sign-in did not complete. Please try again.",
      configuration: "Google sign-in credentials were rejected or are missing. Check the client ID and secret, then restart the app.",
      cancelled: "Google sign-in was cancelled. You can try again.",
      session_expired: "Your Google sign-in session expired or could not be matched. Start again using the same browser and website address.",
      token_exchange: "Google could not complete sign-in. Start a new sign-in attempt.",
      google_unreachable: "The server could not connect to Google. Check your network and try again.",
      identity_verification: "The server could not verify your Google account. Try again or use email and password.",
      database_unavailable: "The account database is unavailable. Please try again shortly.",
      account_error: "Your Google account was verified, but we could not finish loading or saving your account. Please try again.",
      session_error: "Your account was found, but sign-in could not be completed. Please try again.",
      password_required: "Please use email and password to sign in to this existing account.",
      signup_required: "Choose Shop or Sell, accept the terms, then continue with Google to create your account.",
    };
    if (error) setMessage(messages[error] || messages.failed);
    const reset = () => setBusy(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  function start() {
    if (signup && !acceptTerms) { setMessage("Please accept the terms before continuing with Google."); return; }
    setBusy(true); setMessage("");
    const params = new URLSearchParams({ mode: signup ? "signup" : "login", role });
    if (signup) params.set("terms", "accepted");
    const redirect = new URLSearchParams(window.location.search).get("redirect");
    if (redirect) params.set("redirect", redirect);
    window.location.assign(`/api/auth/google?${params}`);
  }
  return <div className="space-y-3">
    <button type="button" disabled={busy} onClick={start} className="inline-flex h-11 w-full items-center justify-center gap-3 rounded-lg border bg-background text-sm font-medium transition-colors hover:bg-muted disabled:opacity-60">
      {busy ? <Spinner size="sm" /> : <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5"><path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.05.97-3.38.97-2.61 0-4.82-1.76-5.61-4.12H3.05v2.59A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.39 13.93a6 6 0 0 1 0-3.86V7.48H3.05a10 10 0 0 0 0 9.04l3.34-2.59Z"/><path fill="#EA4335" d="M12 5.95c1.47 0 2.79.51 3.82 1.51l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.95 5.48l3.34 2.59A5.98 5.98 0 0 1 12 5.95Z"/></svg>}
      Continue with Google
    </button>
    {message && <p role="alert" className="text-sm text-muted-foreground">{message}</p>}
  </div>;
}
