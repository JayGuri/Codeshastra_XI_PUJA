"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { useToast } from "./Toast";
import { ButtonLink, cx } from "./ui";

const NAV = [
  { href: "/plan", label: "Plan a trip" },
  { href: "/trips", label: "My trips", auth: true },
  { href: "/community", label: "Community" },
  { href: "/about", label: "About" },
];

export function Wordmark() {
  return (
    <Link href="/" className="group flex items-center gap-2.5 rounded-sm text-ink" aria-label="Safarnama, home">
      <Mark className="size-9 transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:rotate-[-8deg] group-hover:scale-105" />
      <span className="font-display text-[1.35rem] leading-none tracking-tight">
        Safar<span className="text-gleam">nama</span>
      </span>
    </Link>
  );
}

/** The brand mark: an orbit, a flight arc from a coral origin to a gold destination star. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="mark-arc" x1="8" y1="52" x2="56" y2="12" gradientUnits="userSpaceOnUse">
          <stop stopColor="#c2532f" />
          <stop offset="1" stopColor="#e9a23b" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="34" r="22" stroke="#1f6f6b" strokeOpacity=".5" strokeWidth="2.5" />
      <path d="M14 44C22 22 40 14 50 18" stroke="url(#mark-arc)" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="14" cy="44" r="4" fill="#c2532f" />
      <path d="M50 10l2.2 5.8L58 18l-5.8 2.2L50 26l-2.2-5.8L42 18l5.8-2.2z" fill="#e9a23b" />
    </svg>
  );
}

export function Header() {
  const path = usePathname();
  const me = useMe();
  const [menuOpen, setMenuOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(path);
  const scrolled = useScrolled();
  // Close the mobile menu when the route changes.
  if (openedAt !== path) {
    setOpenedAt(path);
    setMenuOpen(false);
  }
  const links = NAV.filter((n) => !n.auth || me.data);
  const active = (href: string) => path === href || path.startsWith(`${href}/`);

  return (
    <header className="no-print sticky top-0 z-40 px-3 pt-3 sm:px-5">
      <div
        className={cx(
          "mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-full border pr-2 pl-4 transition-[background-color,box-shadow,border-color] duration-300 sm:h-16 sm:pl-5",
          scrolled || menuOpen
            ? "border-ink/[0.08] bg-paper/85 shadow-[0_10px_30px_-12px_rgb(31_42_44/0.25)] backdrop-blur-xl backdrop-saturate-150"
            : "border-transparent bg-transparent",
        )}
      >
        <Wordmark />
        <SlidingNav links={links} active={active} />
        <div className="flex items-center gap-2">
          {me.data ? (
            <AccountMenu name={me.data.name} email={me.data.email} />
          ) : me.data === null ? (
            <>
              <Link href="/signin" className="hidden rounded-full px-3 py-2 text-[0.95rem] font-medium text-ink-soft transition-colors hover:text-ink sm:block">
                Sign in
              </Link>
              <ButtonLink href="/signup" size="sm" className="rounded-full!">
                Sign up
              </ButtonLink>
            </>
          ) : null}
          {!active("/plan") && (
            <ButtonLink href="/plan" size="sm" variant="accent" className="rounded-full! max-lg:hidden!">
              Plan a trip
            </ButtonLink>
          )}
          <button
            type="button"
            className="grid size-10 place-items-center rounded-full border border-ink/15 bg-card transition-colors hover:border-ink/40 md:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M3 6h14" className={cx("origin-center transition-transform duration-300", menuOpen && "translate-y-[4px] rotate-45")} />
              <path d="M3 14h14" className={cx("origin-center transition-transform duration-300", menuOpen && "-translate-y-[4px] -rotate-45")} />
            </svg>
          </button>
        </div>
      </div>
      <nav
        id="mobile-nav"
        aria-label="Main"
        hidden={!menuOpen}
        className="mx-auto mt-2 max-w-6xl animate-fade-in rounded-[1.5rem] border border-ink/[0.08] bg-paper/95 p-2 shadow-[0_20px_40px_-20px_rgb(31_42_44/0.35)] backdrop-blur-xl md:hidden"
      >
        <ul className="flex flex-col">
          {links.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={active(n.href) ? "page" : undefined}
                className="flex h-12 items-center justify-between rounded-xl px-4 text-[1.05rem] font-medium transition-colors hover:bg-ink/[0.05] aria-[current=page]:bg-ink aria-[current=page]:text-paper"
              >
                {n.label}
                <span aria-hidden="true" className="text-ink-faint">→</span>
              </Link>
            </li>
          ))}
        </ul>
        {me.data === null && (
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-rule px-2 pt-3 pb-1">
            <ButtonLink href="/signin" variant="secondary" className="rounded-full!">
              Sign in
            </ButtonLink>
            <ButtonLink href="/signup" className="rounded-full!">
              Sign up
            </ButtonLink>
          </div>
        )}
      </nav>
    </header>
  );
}

function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return scrolled;
}

/** Desktop links with a pill that slides to the hovered link and rests on the current page. */
function SlidingNav({ links, active }: { links: typeof NAV; active: (href: string) => boolean }) {
  const listRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const target = hovered ?? links.find((n) => active(n.href))?.href ?? null;

  useEffect(() => {
    const el = target ? listRef.current?.querySelector<HTMLElement>(`[data-href="${target}"]`) : null;
    setPill(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
  }, [target, links.length]);

  return (
    <nav aria-label="Main" className="hidden md:block">
      <div ref={listRef} onMouseLeave={() => setHovered(null)} className="relative flex items-center gap-0.5 rounded-full border border-ink/[0.07] bg-card/70 p-1">
        <span
          aria-hidden="true"
          className={cx(
            "absolute top-1 bottom-1 rounded-full bg-ink transition-[left,width,opacity] duration-300 ease-[var(--ease-out-expo)]",
            pill ? "opacity-100" : "opacity-0",
          )}
          style={pill ?? undefined}
        />
        {links.map((n) => {
          const on = target === n.href;
          return (
            <Link
              key={n.href}
              href={n.href}
              data-href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              onMouseEnter={() => setHovered(n.href)}
              onFocus={() => setHovered(n.href)}
              onBlur={() => setHovered(null)}
              className={cx(
                "relative z-10 rounded-full px-4 py-1.5 text-[0.93rem] font-medium transition-colors duration-200",
                on ? "text-paper" : "text-ink-soft hover:text-ink",
                // From lg the header has its own "Plan a trip" button (except on /plan itself).
                n.href === "/plan" && !active("/plan") && "lg:hidden",
              )}
            >
              {n.label}
            </Link>
          );
        })}
      </div>
    </nav>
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
              <Link href="/trips" onClick={() => setOpen(false)} className="flex h-10 items-center rounded-md px-3 hover:bg-ink/[0.06]">
                My trips
              </Link>
            </li>
            <li>
              <Link href="/account" onClick={() => setOpen(false)} className="flex h-10 items-center rounded-md px-3 hover:bg-ink/[0.06]">
                Account
              </Link>
            </li>
            <li>
              <button
                type="button"
                onClick={signOut}
                disabled={busy}
                className="flex h-10 w-full items-center rounded-md px-3 text-left hover:bg-ink/[0.06] disabled:opacity-60"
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
