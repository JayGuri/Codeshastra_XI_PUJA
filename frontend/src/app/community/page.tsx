"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  ErrorState,
  Input,
  LoadingBlock,
  PageHeader,
  PhotoBand,
  Select,
  Skeleton,
} from "@/components/ui";
import { api, type Listing, type ListingPage } from "@/lib/api";
import { dateRange, money, plural } from "@/lib/format";
import { useMe } from "@/lib/hooks";

const FILTERS = [
  "q",
  "group_type",
  "budget_tier",
  "month",
  "min_price",
  "max_price",
] as const;
type Filters = Record<(typeof FILTERS)[number], string>;
const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat("en-IN", { month: "long" }).format(
    new Date(2026, i, 1),
  ),
);
const GROUP: Record<string, string> = {
  solo: "Solo",
  couple: "Couple",
  family: "Family",
  friends: "Friends",
};
const TIER: Record<string, string> = {
  budget: "Budget",
  comfort: "Comfort",
  luxury: "Luxury",
};

export default function CommunityPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<LoadingBlock />}>
        <Community />
      </Suspense>
    </div>
  );
}

function Community() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const me = useMe();
  const applied = Object.fromEntries(
    FILTERS.map((k) => [k, params.get(k) ?? ""]),
  ) as Filters;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const query = new URLSearchParams(
    Object.entries(applied).filter(([, v]) => v),
  );
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();

  const listings = useQuery({
    queryKey: ["community", qs],
    queryFn: () => api<ListingPage>(`/community${qs ? `?${qs}` : ""}`),
    placeholderData: keepPreviousData,
  });

  const go = (next: URLSearchParams) =>
    router.push(`${path}${next.size ? `?${next}` : ""}`, { scroll: false });
  const pages = listings.data
    ? Math.max(1, Math.ceil(listings.data.total / listings.data.page_size))
    : 1;
  const filtered = FILTERS.some((k) => applied[k]);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Group trips"
        actions={
          me.data ? (
            <ButtonLink href="/trips" variant="secondary">
              Publish one of my trips
            </ButtonLink>
          ) : null
        }
      >
        Plans other travellers have published with seats to fill. Read the full
        itinerary, then join or copy it to your own trips.
      </PageHeader>

      <div className="grid gap-8 lg:grid-cols-[17rem_1fr]">
        <FilterForm
          key={qs}
          initial={applied}
          onApply={(f) =>
            go(
              new URLSearchParams(
                Object.entries(f).filter(([, v]) => v.trim()),
              ),
            )
          }
        />

        <section
          aria-labelledby="results"
          className="flex min-w-0 flex-col gap-4"
        >
          <h2 id="results" className="sr-only">
            Results
          </h2>
          {listings.data && (
            <p aria-live="polite" className="text-ink-soft">
              {plural(listings.data.total, "trip")}
              {filtered ? " match your filters" : " open to join"}
            </p>
          )}
          {listings.isPending && (
            <div role="status" className="grid gap-4 md:grid-cols-2">
              <span className="sr-only">Loading trips…</span>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-52" />
              ))}
            </div>
          )}
          {listings.isError && (
            <ErrorState
              error={listings.error}
              onRetry={() => listings.refetch()}
              title="Group trips didn't load"
            />
          )}
          {listings.data?.items.length === 0 && (
            <EmptyState
              title={filtered ? "No trips match" : "No group trips yet"}
              action={
                filtered ? (
                  <Button
                    variant="secondary"
                    onClick={() => go(new URLSearchParams())}
                  >
                    Clear filters
                  </Button>
                ) : (
                  <ButtonLink href="/plan">Plan a trip to publish</ButtonLink>
                )
              }
            >
              {filtered
                ? "Try a wider price range or another month."
                : "Plan a trip, then publish it from the trip page to find travel companions."}
            </EmptyState>
          )}
          {!!listings.data?.items.length && (
            <ul
              className={`grid gap-4 md:grid-cols-2 ${listings.isPlaceholderData ? "opacity-60" : ""}`}
            >
              {listings.data.items.map((l) => (
                <li key={l.id}>
                  <ListingCard l={l} />
                </li>
              ))}
            </ul>
          )}
          {listings.data && pages > 1 && (
            <nav
              aria-label="Pagination"
              className="flex items-center justify-between gap-3 border-t border-rule pt-4"
            >
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => {
                  const n = new URLSearchParams(query);
                  if (page - 1 > 1) n.set("page", String(page - 1));
                  else n.delete("page");
                  go(n);
                }}
              >
                Previous
              </Button>
              <span className="tabular text-sm text-ink-soft">
                Page {page} of {pages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= pages}
                onClick={() => {
                  const n = new URLSearchParams(query);
                  n.set("page", String(page + 1));
                  go(n);
                }}
              >
                Next
              </Button>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}

function FilterForm({
  initial,
  onApply,
}: {
  initial: Filters;
  onApply: (f: Filters) => void;
}) {
  const [f, setF] = useState(initial);
  const [error, setError] = useState("");
  // Phones see search plus a toggle; the other filters stay open on large screens.
  const active = FILTERS.filter((k) => k !== "q" && initial[k]?.trim()).length;
  const [more, setMore] = useState(active > 0);
  const set =
    (k: keyof Filters) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setF({ ...f, [k]: e.target.value });
  function submit(e: FormEvent) {
    e.preventDefault();
    const lo = f.min_price ? Number(f.min_price) : 0;
    const hi = f.max_price ? Number(f.max_price) : Infinity;
    if (!Number.isFinite(lo) || lo < 0 || Number.isNaN(hi) || hi < 0)
      return setError("Prices must be 0 or more.");
    if (lo > hi)
      return setError("The minimum price is higher than the maximum.");
    setError("");
    onApply(f);
  }
  return (
    <form
      role="search"
      aria-label="Filter group trips"
      onSubmit={submit}
      noValidate
      className="flex h-fit flex-col gap-4 rounded-[var(--radius-card)] border border-rule bg-card p-4 lg:sticky lg:top-24"
    >
      <Input
        label="Search"
        type="search"
        name="q"
        value={f.q}
        onChange={set("q")}
        placeholder="Destination or title"
        maxLength={80}
      />
      <button
        type="button"
        aria-expanded={more}
        aria-controls="more-filters"
        onClick={() => setMore((m) => !m)}
        className="-mt-1 flex items-center justify-between text-sm font-semibold text-ink-soft hover:text-ink lg:hidden"
      >
        {more ? "Fewer filters" : `More filters${active ? ` (${active} on)` : ""}`}
        <span aria-hidden="true" className={more ? "rotate-180 transition-transform" : "transition-transform"}>
          ▾
        </span>
      </button>
      <div id="more-filters" className={more ? "flex flex-col gap-4" : "hidden flex-col gap-4 lg:flex"}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
        <Select label="Group" value={f.group_type} onChange={set("group_type")}>
          <option value="">Any</option>
          {Object.entries(GROUP).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select
          label="Style"
          value={f.budget_tier}
          onChange={set("budget_tier")}
        >
          <option value="">Any</option>
          {Object.entries(TIER).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </div>
      <Select label="Starting in" value={f.month} onChange={set("month")}>
        <option value="">Any month</option>
        {MONTHS.map((m, i) => (
          <option key={m} value={i + 1}>
            {m}
          </option>
        ))}
      </Select>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-semibold">
          Price per person
        </legend>
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Min"
            inputMode="decimal"
            value={f.min_price}
            onChange={set("min_price")}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "price-error" : undefined}
          />
          <Input
            label="Max"
            inputMode="decimal"
            value={f.max_price}
            onChange={set("max_price")}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "price-error" : undefined}
          />
        </div>
        {error && (
          <p id="price-error" role="alert" className="text-sm text-crimson">
            {error}
          </p>
        )}
      </fieldset>
      </div>
      <div className="flex gap-2">
        <Button type="submit" className="flex-1">
          Apply filters
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            const empty = Object.fromEntries(
              FILTERS.map((k) => [k, ""]),
            ) as Filters;
            setF(empty);
            onApply(empty);
          }}
        >
          Clear
        </Button>
      </div>
    </form>
  );
}

function ListingCard({ l }: { l: Listing }) {
  const left = l.capacity - l.seats_taken;
  return (
    <Link
      href={`/community/${l.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-rule bg-card shadow-lift transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-ink/30"
    >
      <PhotoBand src={l.cover?.url} place={l.destination} className="h-40" />
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xl leading-snug group-hover:text-vermilion">
              {l.title}
            </h3>
            <p className="text-ink-soft">
              {l.destination}
              {l.country ? `, ${l.country}` : ""}
            </p>
          </div>
          {l.joined ? (
            <Badge tone="success">Joined</Badge>
          ) : l.is_organizer ? (
            <Badge tone="ink">Yours</Badge>
          ) : l.status === "full" ? (
            <Badge tone="danger">Full</Badge>
          ) : null}
        </div>
        <p className="text-sm text-ink-soft">
          {dateRange(l.start_date, l.end_date)} ({plural(l.days, "day")})
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Badge>{GROUP[l.group_type]}</Badge>
          <Badge>{TIER[l.budget_tier]}</Badge>
        </div>
        <div className="mt-auto flex items-end justify-between gap-3 border-t border-dashed border-rule pt-3">
          <p className="text-sm">
            <span className="font-semibold">
              {l.status === "full"
                ? "No seats left"
                : `${plural(left, "seat")} left`}
            </span>
            <span className="text-ink-faint"> of {l.capacity}</span>
            <span className="block text-ink-faint">by {l.organizer.name}</span>
          </p>
          <p className="tabular text-right font-display text-xl">
            {l.price_per_person > 0
              ? money(l.price_per_person, l.currency)
              : "Free"}
            <span className="block font-sans text-xs text-ink-faint">
              per person
            </span>
          </p>
        </div>
      </div>
    </Link>
  );
}
