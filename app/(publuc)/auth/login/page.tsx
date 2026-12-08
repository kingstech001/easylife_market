"use client";
import { Spinner } from "@/components/ui/spinner";
import { GoogleAuthButton } from "@/components/google-auth-button";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  ShieldCheck,
  ShoppingBag,
  Store,
} from "lucide-react";
import { toast } from "sonner";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";

const loginSchema = z.object({
  email: z.string().email("Please enter a valid email address."),
  password: z.string().min(6, "Password must be at least 6 characters."),
});

type LoginFormValues = z.infer<typeof loginSchema>;

const inputClass =
  "h-12 rounded-xl border-border bg-background px-4 text-base shadow-sm transition-all placeholder:text-muted-foreground/60 hover:border-foreground/20 focus-visible:border-[#0E5A43] focus-visible:ring-4 focus-visible:ring-[#0E5A43]/15 focus-visible:ring-offset-0 sm:text-sm";

const highlights = [
  {
    icon: ShoppingBag,
    title: "Shop with confidence",
    text: "Track orders and keep your saved items in one place.",
  },
  {
    icon: Store,
    title: "Run your store",
    text: "Manage products and sales from a single dashboard.",
  },
  {
    icon: ShieldCheck,
    title: "Secure sign-in",
    text: "Your account and details stay private.",
  },
];

function getSafeRedirectPath() {
  if (typeof window === "undefined") return null;

  const redirect = new URLSearchParams(window.location.search).get("redirect");
  if (!redirect || !redirect.startsWith("/") || redirect.startsWith("//")) {
    return null;
  }

  return redirect;
}

export default function LoginPage() {
  const router = useRouter();
  const { login, checkSellerStore, checkSellerProducts } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: LoginFormValues) {
    setIsLoading(true);
    try {
      const res = await login(values.email, values.password);
      const data = await res.json();

      if (!res.ok) {
        toast.error("Login failed", {
          description: data.message || "Invalid email or password.",
        });
        return;
      }

      toast.success("Login successful", {
        description: `Welcome back, ${data.user.firstName || data.user.email}!`,
      });

      if (data.user.role === "admin") {
        router.push("/dashboard/admin");
      } else if (data.user.role === "seller") {
        const hasStore = await checkSellerStore();
        if (!hasStore) {
          router.push("/create-store");
        } else {
          const hasProducts = await checkSellerProducts();
          router.push(hasProducts ? "/dashboard/seller" : "/store-builder");
        }
      } else if (data.user.role === "buyer") {
        router.push(getSafeRedirectPath() || "/stores");
      } else {
        router.push("/");
      }

      router.refresh();
    } catch {
      toast.error("Something went wrong", {
        description: "Please try again later.",
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* ── Brand panel (desktop) ───────────────────────────────────────── */}
      <aside className="relative hidden overflow-hidden bg-[#0A4634] text-white lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        {/* Layered background */}
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute inset-0 bg-[linear-gradient(160deg,#0E5A43_0%,#083B2D_100%)]" />
          <div
            className="absolute inset-0 opacity-[0.12]"
            style={{
              backgroundImage: "url('/icon.png')",
              backgroundRepeat: "repeat",
              backgroundSize: "360px 360px",
              backgroundPosition: "center",
            }}
          />
          <div
            className="absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
              backgroundSize: "48px 48px",
              maskImage:
                "radial-gradient(ellipse at center, black 30%, transparent 75%)",
              WebkitMaskImage:
                "radial-gradient(ellipse at center, black 30%, transparent 75%)",
            }}
          />
          <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#f6cf66]/20 blur-3xl" />
          <div className="absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-emerald-300/10 blur-3xl" />
        </div>

        <Link
          href="/"
          aria-label="EasyLife home"
          className="relative inline-flex w-fit items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <Image
            src="/logo.png"
            alt="EasyLife"
            width={52}
            height={52}
            priority
            className="drop-shadow-lg"
          />
        </Link>

        <div className="relative max-w-md">
          <h2 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight xl:text-5xl">
            Welcome back.
          </h2>
          <p className="mt-4 text-base leading-7 text-white/70">
            Sign in to pick up where you left off, whether you&apos;re
            shopping or running your store.
          </p>

          <ul className="mt-10 space-y-3">
            {highlights.map(({ icon: Icon, title, text }) => (
              <li
                key={title}
                className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f6cf66]/15 text-[#f6cf66] ring-1 ring-inset ring-[#f6cf66]/25">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-medium text-white">{title}</p>
                  <p className="mt-0.5 text-sm leading-5 text-white/60">
                    {text}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/45">
          © {new Date().getFullYear()} EasyLife. All rights reserved.
        </p>
      </aside>

      {/* ── Form ────────────────────────────────────────────────────────── */}
      <main className="relative flex min-h-dvh flex-col">
        {/* Soft top glow (mobile + desktop) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,_rgba(14,90,67,0.10),_transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(14,90,67,0.30),_transparent_70%)] lg:hidden" />

        <header className="relative flex items-center justify-between px-5 pt-5 sm:px-10 lg:px-16 lg:pt-8">
          <Link
            href="/"
            aria-label="EasyLife home"
            className="inline-flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E5A43]/40 lg:hidden"
          >
            <Image
              src="/logo.png"
              alt="EasyLife"
              width={40}
              height={40}
              priority
            />
          </Link>
          <Link
            href="/"
            className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background/80 px-3.5 text-sm text-muted-foreground backdrop-blur transition-colors hover:border-foreground/20 hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        </header>

        <div className="relative mx-auto flex w-full max-w-[26rem] flex-1 flex-col justify-center px-5 py-8 sm:px-0 sm:py-10">
          <div className="mb-8">
            <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-[2rem]">
              Sign in
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base">
              Enter your email and password to continue.
            </p>
          </div>

          <GoogleAuthButton />

          <div className="relative my-6" role="separator" aria-label="or">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-background px-3 text-xs text-muted-foreground">
                or sign in with email
              </span>
            </div>
          </div>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="space-y-5"
              noValidate
            >
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem className="space-y-2">
                    <FormLabel className="text-sm font-medium">Email</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        inputMode="email"
                        placeholder="you@example.com"
                        autoComplete="email"
                        autoCapitalize="none"
                        spellCheck={false}
                        disabled={isLoading}
                        className={inputClass}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem className="space-y-2">
                    <div className="flex items-center justify-between">
                      <FormLabel className="text-sm font-medium">
                        Password
                      </FormLabel>
                      <Link
                        href="/auth/forgot-password"
                        tabIndex={isLoading ? -1 : 0}
                        className="rounded text-sm font-medium text-[#0E5A43] transition-colors hover:text-[#083B2D] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E5A43]/40 dark:text-emerald-400 dark:hover:text-emerald-300"
                      >
                        Forgot password?
                      </Link>
                    </div>
                    <FormControl>
                      <div className="relative">
                        <Input
                          type={showPassword ? "text" : "password"}
                          placeholder="Enter your password"
                          autoComplete="current-password"
                          disabled={isLoading}
                          className={`${inputClass} pr-12`}
                          {...field}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          disabled={isLoading}
                          aria-label={
                            showPassword ? "Hide password" : "Show password"
                          }
                          aria-pressed={showPassword}
                          className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E5A43]/40"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <button
                type="submit"
                disabled={isLoading}
                className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-[#0E5A43] text-sm font-semibold text-white shadow-lg shadow-[#0E5A43]/25 transition-all hover:bg-[#0A4634] hover:shadow-xl hover:shadow-[#0E5A43]/30 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0E5A43]/30 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70 disabled:shadow-none"
              >
                {isLoading ? (
                  <>
                    <Spinner className="mr-2 h-4 w-4" />
                    Signing in...
                  </>
                ) : (
                  "Sign in"
                )}
              </button>
            </form>
          </Form>

          <div className="mt-8 rounded-2xl border border-border bg-muted/40 p-4 text-center">
            <p className="text-sm text-muted-foreground">
              New to EasyLife?{" "}
              <Link
                href="/auth/register"
                className="font-semibold text-[#0E5A43] hover:underline dark:text-emerald-400"
              >
                Create an account
              </Link>
            </p>
            <p className="mt-1 text-xs text-muted-foreground/80">
              Want to sell? You can open a store right after signing up.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}