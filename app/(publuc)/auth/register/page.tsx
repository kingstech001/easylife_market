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
  MailCheck,
  ShoppingBag,
  Store,
  Heart,
} from "lucide-react";
import { toast } from "sonner";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { signupSchema } from "@/lib/auth/signup-schema";

const registerSchema = signupSchema;

type RegisterFormValues = z.infer<typeof registerSchema>;

const inputClass =
  "h-12 rounded-xl border-border bg-background px-4 text-base shadow-sm transition-all placeholder:text-muted-foreground/60 hover:border-foreground/20 focus-visible:border-[#0E5A43] focus-visible:ring-4 focus-visible:ring-[#0E5A43]/15 focus-visible:ring-offset-0 sm:text-sm";

const highlights = [
  {
    icon: Store,
    title: "Open a store",
    text: "List your products and start selling.",
  },
  {
    icon: Heart,
    title: "Discover trusted stores",
    text: "Browse sellers and save your favourites.",
  },
  {
    icon: MailCheck,
    title: "Verified accounts",
    text: "Secure email verification on sign-up.",
  },
];

const roleOptions = [
  {
    value: "buyer" as const,
    label: "Shop",
    hint: "Buy from stores",
    icon: ShoppingBag,
  },
  {
    value: "seller" as const,
    label: "Sell",
    hint: "Open a store",
    icon: Store,
  },
];

export default function RegisterPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);

  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: "",
      email: "",
      password: "",
      role: "seller",
      acceptTerms: false,
    },
  });

  async function onSubmit(data: RegisterFormValues) {
    setIsLoading(true);

    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      const response = await res.json();

      if (!res.ok) {
        toast.error(response.message || "Something went wrong.");
        return;
      }

      toast.success("Registration successful", {
        description: "Please check your email for verification code.",
      });

      router.push(`/auth/verify-email?email=${encodeURIComponent(data.email)}`);
    } catch {
      toast.error("An error occurred while registering.", {
        description: "Please try again later.",
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* ── Brand panel (desktop, stays in view while the form scrolls) ──── */}
      <aside className="relative hidden overflow-hidden bg-[#0A4634] text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-between lg:self-start lg:p-12 xl:p-16">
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
            Join EasyLife.
          </h2>
          <p className="mt-4 text-base leading-7 text-white/70">
            Create an account to shop from trusted stores, or open your own
            and start selling.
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
        {/* Soft top glow (mobile) */}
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

        <div className="relative mx-auto flex w-full max-w-[28rem] flex-1 flex-col justify-center px-5 py-8 sm:px-0 sm:py-10">
          <div className="mb-8">
            <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-[2rem]">
              Create your account
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base">
              It only takes a minute. We&apos;ll email you a code to verify it.
            </p>
          </div>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="space-y-5"
              noValidate
            >
              {/* Role (first, because it shapes the whole experience) */}
              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem className="space-y-2">
                    <FormLabel className="text-sm font-medium">
                      I want to
                    </FormLabel>
                    <FormControl>
                      <RadioGroup
                        onValueChange={field.onChange}
                        value={field.value}
                        className="grid grid-cols-2 gap-3"
                        disabled={isLoading}
                      >
                        {roleOptions.map(({ value, label, hint, icon: Icon }) => (
                          <label
                            key={value}
                            htmlFor={value}
                            className={cn(
                              "relative flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition-all focus-within:ring-4 focus-within:ring-[#0E5A43]/15",
                              field.value === value
                                ? "border-[#0E5A43] bg-[#0E5A43]/[0.06] shadow-sm"
                                : "border-border bg-background hover:border-foreground/20 hover:bg-muted/50",
                              isLoading && "cursor-not-allowed opacity-60",
                            )}
                          >
                            <span
                              className={cn(
                                "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors",
                                field.value === value
                                  ? "bg-[#0E5A43] text-white"
                                  : "bg-muted text-muted-foreground",
                              )}
                            >
                              <Icon className="h-[18px] w-[18px]" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span
                                className={cn(
                                  "block text-sm font-semibold",
                                  field.value === value &&
                                    "text-[#0E5A43] dark:text-emerald-400",
                                )}
                              >
                                {label}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {hint}
                              </span>
                            </span>
                            <RadioGroupItem
                              value={value}
                              id={value}
                              className="shrink-0 data-[state=checked]:border-[#0E5A43] data-[state=checked]:text-[#0E5A43]"
                            />
                          </label>
                        ))}
                      </RadioGroup>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="fullName"
                render={({ field }) => (
                  <FormItem className="space-y-2">
                    <FormLabel className="text-sm font-medium">
                      Full name
                    </FormLabel>
                    <FormControl>
                      <Input
                        autoComplete="name"
                        placeholder="Your full name"
                        disabled={isLoading}
                        className={inputClass}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Email */}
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

              {/* Password */}
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem className="space-y-2">
                    <FormLabel className="text-sm font-medium">
                      Password
                    </FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input
                          type={showPassword ? "text" : "password"}
                          placeholder="Create a password"
                          autoComplete="new-password"
                          disabled={isLoading}
                          className={`${inputClass} pr-12`}
                          {...field}
                          onFocus={() => setPasswordFocused(true)}
                          onBlur={() => {
                            field.onBlur();
                            setPasswordFocused(false);
                          }}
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

                    {passwordFocused && (
                      <FormDescription className="text-xs">
                        Use 8+ characters with uppercase, lowercase, a number
                        and a symbol.
                      </FormDescription>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Terms */}
              <FormField
                control={form.control}
                name="acceptTerms"
                render={({ field }) => (
                  <FormItem className="space-y-2">
                    <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3.5">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          disabled={isLoading}
                          className="mt-0.5 data-[state=checked]:border-[#0E5A43] data-[state=checked]:bg-[#0E5A43]"
                        />
                      </FormControl>
                      <FormLabel className="cursor-pointer text-sm font-normal leading-5 text-muted-foreground">
                        I agree to the{" "}
                        <Link
                          href="/terms"
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-foreground underline underline-offset-2 hover:text-[#0E5A43]"
                        >
                          Terms and Conditions
                        </Link>{" "}
                        and{" "}
                        <Link
                          href="/privacy"
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-foreground underline underline-offset-2 hover:text-[#0E5A43]"
                        >
                          Privacy Policy
                        </Link>
                        .
                      </FormLabel>
                    </div>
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
                    Creating account...
                  </>
                ) : (
                  "Create account"
                )}
              </button>

              <div className="relative" role="separator" aria-label="or">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center">
                  <span className="bg-background px-3 text-xs text-muted-foreground">
                    or
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <GoogleAuthButton
                  signup
                  role={form.watch("role")}
                  acceptTerms={form.watch("acceptTerms")}
                />
                <p className="text-center text-xs leading-5 text-muted-foreground">
                  Google uses your selected account type and terms above. No
                  password needed.
                </p>
              </div>
            </form>
          </Form>

          <div className="mt-8 rounded-2xl border border-border bg-muted/40 p-4 text-center">
            <p className="text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link
                href="/auth/login"
                className="font-semibold text-[#0E5A43] hover:underline dark:text-emerald-400"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}