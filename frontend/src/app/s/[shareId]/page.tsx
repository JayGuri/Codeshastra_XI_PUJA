"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ItineraryView } from "@/components/ItineraryView";
import { TripMap } from "@/components/TripMap";
import { Button, ButtonLink, EmptyState, ErrorState, LoadingBlock } from "@/components/ui";
import { api, ApiError, type SharedTrip } from "@/lib/api";
import { longDate } from "@/lib/format";

export default function SharedTripPage() {
  const { shareId } = useParams<{ shareId: string }>();
  const [day, setDay] = useState<number | "all">("all");
  const shared = useQuery({ queryKey: ["shared", shareId], queryFn: () => api<SharedTrip>(`/shared/${encodeURIComponent(shareId)}`) });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {shared.isPending && <LoadingBlock label="Loading shared plan" />}
      {shared.isError &&
        (shared.error instanceof ApiError && shared.error.status === 404 ? (
          <EmptyState title="This link doesn't work" action={<ButtonLink href="/">Go to PUJA Travels</ButtonLink>}>
            The owner may have stopped sharing this plan, or the link is incomplete.
          </EmptyState>
        ) : (
          <ErrorState error={shared.error} onRetry={() => shared.refetch()} title="The plan didn't load" />
        ))}
      {shared.data && (
        <div className="flex flex-col gap-6">
          <title>{`${shared.data.title} · PUJA Travels`}</title>
          <div className="flex flex-col gap-3 border-b border-rule pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-1.5">
              <p className="text-sm text-ink-soft">
                Shared by {shared.data.owner_name}, updated {longDate(shared.data.updated_at)}. Read-only.
              </p>
              <h1 className="text-4xl sm:text-5xl">{shared.data.title}</h1>
            </div>
            <div className="no-print flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => window.print()}>
                Print
              </Button>
              <ButtonLink size="sm" href="/plan">
                Plan your own trip
              </ButtonLink>
            </div>
          </div>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_26rem] xl:grid-cols-[minmax(0,1fr)_30rem]">
            <div className="no-print lg:order-2">
              <div id="shared-map" className="scroll-mt-20 lg:sticky lg:top-24">
                <TripMap itinerary={shared.data.itinerary} day={day} onDayChange={setDay} className="h-[360px] lg:h-[60dvh]" />
              </div>
            </div>
            <div className="lg:order-1">
              <ItineraryView it={shared.data.itinerary} onShowDay={(d) => (setDay(d), document.getElementById("shared-map")?.scrollIntoView({ block: "nearest" }))} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
