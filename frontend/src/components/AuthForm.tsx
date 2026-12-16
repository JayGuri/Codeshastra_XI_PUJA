"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError, errorMessage, type User } from "@/lib/api";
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
