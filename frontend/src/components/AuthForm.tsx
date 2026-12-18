"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError, errorMessage, type User } from "@/lib/api";
import { useMeta } from "@/lib/hooks";
import { Alert, Button, Input } from "./ui";

type Mode = "signin" | "signup";
type Fields = { name: string; email: string; password: string };

/** Post-login destination: same-origin paths only (rejects //host, /\\host, absolute URLs, control chars). */
export function safeNext(next: string | null, origin = typeof window === "undefined" ? "http://localhost" : window.location.origin): string {
  if (!next || !next.startsWith("/") || /[\\\u0000-\u001f\u007f]/.test(next)) return "/trips";
  try {
    const url = new URL(next, origin);
    if (url.origin !== origin || url.pathname.startsWith("//")) return "/trips";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/trips";
  }
}

export function validateAuth(mode: Mode, f: Fields): Partial<Fields> {
  const e: Partial<Fields> = {};
  if (mode === "signup") {
    if (!f.name.trim()) e.name = "Enter your name.";
    else if (f.name.trim().length > 60) e.name = "Keep your name under 60 characters.";
  }
  if (!f.email.trim()) e.email = "Enter your email address.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = "Enter a valid email address, like name@example.com.";
  if (!f.password) e.password = "Enter your password.";
  else if (mode === "signup" && f.password.length < 8) e.password = "Use at least 8 characters.";
  else if (f.password.length > 128) e.password = "Use at most 128 characters.";
  return e;
}

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [f, setF] = useState<Fields>({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<Partial<Fields>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const next = safeNext(params.get("next"));
  const google = useMeta().data?.google_auth;
  const googleError = params.get("error");

  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setF({ ...f, [k]: e.target.value });
    if (errors[k]) setErrors({ ...errors, [k]: undefined });
  };

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const found = validateAuth(mode, f);
    setErrors(found);
    const first = (Object.keys(found) as (keyof Fields)[])[0];
    if (first) {
      e.currentTarget.querySelector<HTMLInputElement>(`[name=${first}]`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const body = mode === "signup" ? { name: f.name.trim(), email: f.email.trim(), password: f.password } : { email: f.email.trim(), password: f.password };
      const user = await api<User>(mode === "signup" ? "/auth/register" : "/auth/login", { method: "POST", body });
      qc.setQueryData(["me"], user);
      router.replace(next);
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && Object.keys(err.fields).length) {
        setErrors({ name: err.fields.name, email: err.fields.email, password: err.fields.password });
      }
      setFormError(errorMessage(err));
    }
  }

  const other = mode === "signup" ? "/signin" : "/signup";
  const otherHref = params.get("next") ? `${other}?next=${encodeURIComponent(next)}` : other;

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      {googleError === "google" && !formError && <Alert title="Google sign-in didn't finish">Try again, or use your email and password below.</Alert>}
      {googleError === "google-password" && !formError && (
        <Alert title="This email already has a password">Sign in with your email and password below.</Alert>
      )}
      {google && (
        <>
          {/* A full page load, not fetch: Google's consent screen needs the browser. */}
          <a
            href={`/api/auth/google/start?next=${encodeURIComponent(next)}`}
            className="flex h-12 items-center justify-center gap-3 rounded-full border border-ink/20 bg-card font-semibold text-ink transition-[border-color,transform] duration-200 hover:-translate-y-px hover:border-ink/50 active:translate-y-0"
          >
            <GoogleIcon className="size-5" />
            Continue with Google
          </a>
          <div className="flex items-center gap-3 text-sm text-ink-faint" aria-hidden="true">
            <span className="h-px flex-1 bg-rule" />
            or with email
            <span className="h-px flex-1 bg-rule" />
          </div>
        </>
      )}
      {formError && <Alert title={mode === "signup" ? "We couldn't create your account" : "We couldn't sign you in"}>{formError}</Alert>}
      {mode === "signup" && (
        <Input label="Name" name="name" autoComplete="name" value={f.name} onChange={set("name")} error={errors.name} maxLength={60} required />
      )}
      <Input label="Email" name="email" type="email" autoComplete="email" inputMode="email" spellCheck={false} value={f.email} onChange={set("email")} error={errors.email} required />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete={mode === "signup" ? "new-password" : "current-password"}
        value={f.password}
        onChange={set("password")}
        error={errors.password}
        hint={mode === "signup" ? "At least 8 characters." : undefined}
        required
      />
      <Button type="submit" loading={busy} className="mt-1 w-full">
        {mode === "signup" ? "Create account" : "Sign in"}
      </Button>
      <p className="text-center text-ink-soft">
        {mode === "signup" ? "Already have an account? " : "New here? "}
        <Link href={otherHref} className="font-semibold text-ink underline underline-offset-4">
          {mode === "signup" ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z" />
    </svg>
  );
}

export function AuthPage({ mode }: { mode: Mode }) {
  return (
    <div className="graticule min-h-[calc(100dvh-4rem)] px-4 py-12">
      <div className="mx-auto flex max-w-md flex-col gap-6 rounded-[var(--radius-card)] border border-rule bg-card p-6 shadow-[var(--shadow-lift)] sm:p-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl">{mode === "signup" ? "Create your account" : "Welcome back"}</h1>
          <p className="text-ink-soft">
            {mode === "signup" ? "An account keeps your trips, versions and journal in one place." : "Sign in to see your trips."}
          </p>
        </div>
        <AuthForm mode={mode} />
      </div>
    </div>
  );
}
