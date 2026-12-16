"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { useToast } from "./Toast";
import { ButtonLink, cx, Postmark } from "./ui";

const NAV = [
  { href: "/plan", label: "Plan a trip" },
  { href: "/trips", label: "My trips", auth: true },
  { href: "/community", label: "Community" },
  { href: "/about", label: "About" },
];

export function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-2 rounded-sm text-ink">
      <Postmark className="size-9 text-vermilion" />
      <span className="font-display text-xl leading-none">
        PUJA <span className="text-ink-soft">Travels</span>
      </span>
    </Link>
  );
}

export function Header() {
  const path = usePathname();
  const me = useMe();
  const [menuOpen, setMenuOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(path);
  // Close the mobile menu when the route changes.
  if (openedAt !== path) {
    setOpenedAt(path);
    setMenuOpen(false);
  }
  const links = NAV.filter((n) => !n.auth || me.data);
  const active = (href: string) => path === href || path.startsWith(`${href}/`);

  return (
    <header className="no-print sticky top-0 z-40 border-b border-rule bg-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {links.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              className={cx(
                "rounded-md px-3 py-2 text-[0.95rem] font-medium text-ink-soft hover:text-ink",
                active(n.href) && "text-ink underline decoration-vermilion decoration-2 underline-offset-[6px]",
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {me.data ? (
            <AccountMenu name={me.data.name} email={me.data.email} />
          ) : me.data === null ? (
            <>
              <Link href="/signin" className="hidden rounded-md px-3 py-2 font-medium text-ink-soft hover:text-ink sm:block">
                Sign in
              </Link>
              <ButtonLink href="/signup" size="sm">
                Sign up
              </ButtonLink>
            </>
          ) : null}
          <button
            type="button"
            className="grid size-10 place-items-center rounded-md border border-ink/20 md:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label="Menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true" stroke="currentColor" strokeWidth="1.8">
              {menuOpen ? <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /> : <path d="M3 6h14M3 10h14M3 14h14" strokeLinecap="round" />}
            </svg>
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav id="mobile-nav" aria-label="Main" className="border-t border-rule px-4 pb-4 md:hidden">
          <ul className="flex flex-col">
            {links.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active(n.href) ? "page" : undefined}
                  className="flex h-12 items-center border-b border-rule/70 font-medium aria-[current=page]:text-vermilion-deep"
                >
                  {n.label}
                </Link>
              </li>
            ))}
            {me.data === null && (
              <li>
                <Link href="/signin" className="flex h-12 items-center font-medium">
                  Sign in
                </Link>
              </li>
            )}
          </ul>
        </nav>
      )}
    </header>
  );
}

function AccountMenu({ name, email }: { name: string; email: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        ref.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function signOut() {
    setBusy(true);
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      // The session may already be gone; signing out locally is still right.
    }
    qc.clear();
    qc.setQueryData(["me"], null);
    setBusy(false);
    setOpen(false);
    toast("Signed out");
    router.push("/");
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls="account-menu"
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 items-center gap-2 rounded-full border border-ink/20 bg-card pr-3 pl-1 hover:border-ink"
      >
        <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-ink font-display text-paper">
          {name.trim()[0]?.toUpperCase() ?? "?"}
        </span>
        <span className="max-w-28 truncate text-sm font-semibold">{name}</span>
        <span className="sr-only">: account menu</span>
      </button>
      {open && (
        <div
          id="account-menu"
          className="absolute right-0 mt-2 w-64 animate-fade-in rounded-[var(--radius-card)] border border-rule bg-card p-2 shadow-[var(--shadow-lift)]"
        >
          <p className="truncate px-3 pt-1 pb-2 text-sm text-ink-faint">{email}</p>
          <ul className="flex flex-col border-t border-rule pt-1">
            <li>
              <Link href="/trips" onClick={() => setOpen(false)} className="flex h-10 items-center rounded-md px-3 hover:bg-paper-deep">
                My trips
              </Link>
            </li>
            <li>
              <Link href="/account" onClick={() => setOpen(false)} className="flex h-10 items-center rounded-md px-3 hover:bg-paper-deep">
                Account
              </Link>
            </li>
            <li>
              <button
                type="button"
                onClick={signOut}
                disabled={busy}
                className="flex h-10 w-full items-center rounded-md px-3 text-left hover:bg-paper-deep disabled:opacity-60"
              >
                {busy ? "Signing out…" : "Sign out"}
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
