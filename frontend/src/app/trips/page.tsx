"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { RequireAuth } from "@/components/RequireAuth";
import { Badge, ButtonLink, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { api, type TripSummary } from "@/lib/api";
import { ago, dateRange, plural, tripDays } from "@/lib/format";

const STATUS = {
  generating: { tone: "marigold", label: "Being planned" },
  ready: { tone: "success", label: "Ready" },
  failed: { tone: "danger", label: "Failed" },
} as const;

export default function TripsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <title>My trips · PUJA Travels</title>
      <RequireAuth>{() => <Trips />}</RequireAuth>
    </div>
  );
}

function Trips() {
  const trips = useQuery({
    queryKey: ["trips"],
    queryFn: () => api<TripSummary[]>("/trips"),
    refetchInterval: (q) => (q.state.data?.some((t) => t.status === "generating") ? 4000 : false),
  });
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="My trips"
        actions={
          <ButtonLink href="/plan" variant="accent">
            Plan a trip
          </ButtonLink>
        }
      />
      {trips.isPending && (
        <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <span className="sr-only">Loading trips…</span>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      )}
      {trips.isError && <ErrorState error={trips.error} onRetry={() => trips.refetch()} title="Your trips didn't load" />}
      {trips.data?.length === 0 && (
        <EmptyState title="No trips yet" action={<ButtonLink href="/plan">Plan your first trip</ButtonLink>}>
          Tell us where you&apos;re going and we&apos;ll draft a day-by-day plan you can refine, share and take with you.
        </EmptyState>
      )}
      {!!trips.data?.length && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {trips.data.map((t) => (
            <li key={t.id}>
              <Link
                href={`/trips/${t.id}`}
                className="group flex h-full flex-col gap-3 rounded-[var(--radius-card)] border border-rule bg-card p-5 transition-colors duration-150 hover:border-ink"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-xl group-hover:underline group-hover:underline-offset-4">{t.title}</h2>
                  <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
                </div>
                <p className="text-ink-soft">
                  {t.origin} to {t.destination}
                </p>
                <p className="mt-auto flex flex-wrap justify-between gap-2 border-t border-dashed border-rule pt-3 text-sm text-ink-soft">
                  <span>
                    {dateRange(t.start_date, t.end_date)} ({plural(tripDays(t.start_date, t.end_date), "day")})
                  </span>
                  <span className="text-ink-faint">Updated {ago(t.updated_at)}</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
