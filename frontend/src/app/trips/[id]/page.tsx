"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ItineraryView } from "@/components/ItineraryView";
import { ProgressView } from "@/components/ProgressView";
import { RequireAuth } from "@/components/RequireAuth";
import { RoutePreview } from "@/components/RoutePreview";
import { panelProps, Tabs } from "@/components/Tabs";
import { TripMap } from "@/components/TripMap";
import { DeleteTripDialog, PublishDialog, RefineChat, RenameDialog, ShareDialog, VersionsDialog } from "@/components/TripTools";
import { Alert, Badge, Button, ButtonLink, cx, EmptyState, ErrorState, LoadingBlock } from "@/components/ui";
import { api, ApiError, errorMessage, type TripOut } from "@/lib/api";
import { dateRange } from "@/lib/format";
import { isResourceId } from "@/lib/resource-id";

export default function TripPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {isResourceId(id) ? (
        <RequireAuth>{() => <TripLoader id={id} />}</RequireAuth>
      ) : (
        <EmptyState title="Invalid trip link" action={<ButtonLink href="/trips">Your trips</ButtonLink>}>
          This trip URL isn&apos;t valid.
        </EmptyState>
      )}
    </div>
  );
}

function TripLoader({ id }: { id: string }) {
  const trip = useQuery({
    queryKey: ["trip", id],
    queryFn: () => api<TripOut>(`/trips/${encodeURIComponent(id)}`),
    refetchInterval: (q) => (q.state.data?.status === "generating" ? 1500 : false),
    refetchIntervalInBackground: true,
  });

  if (trip.isPending) return <LoadingBlock label="Loading trip" />;
  if (trip.isError) {
    if (trip.error instanceof ApiError && trip.error.status === 404)
      return (
        <EmptyState title="Trip not found" action={<ButtonLink href="/trips">Go to my trips</ButtonLink>}>
          It may have been deleted, or it belongs to another account.
        </EmptyState>
      );
    return <ErrorState error={trip.error} onRetry={() => trip.refetch()} title="The trip didn't load" />;
  }
  const t = trip.data;
  return (
    <>
      <title>{`${t.title} · Safarnama`}</title>
      {t.status === "generating" && <Generating trip={t} />}
      {t.status === "failed" && <Failed trip={t} />}
      {t.status === "ready" && t.itinerary && <Workspace trip={t} />}
    </>
  );
}

function TripHeading({ trip, children }: { trip: TripOut; children?: React.ReactNode }) {
  const cover = trip.itinerary?.cover;
  return (
    <div className="relative isolate flex min-h-56 flex-col gap-4 overflow-hidden rounded-[var(--radius-card)] border border-white/[0.08] p-6 lg:flex-row lg:items-end lg:justify-between">
      {cover ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- remote Wikipedia photo of the destination */}
          <img src={cover.url} alt="" className="absolute inset-0 -z-20 size-full scale-105 object-cover" />
          <a
            href={cover.page_url}
            target="_blank"
            rel="noopener noreferrer"
            className="no-print absolute top-3 right-3 rounded-full bg-black/50 px-2 py-0.5 text-[10px] text-white/80 backdrop-blur hover:text-white"
          >
            Photo: Wikipedia<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </>
      ) : (
        <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[radial-gradient(ellipse_at_20%_0%,#ffb54733,transparent_60%),radial-gradient(ellipse_at_90%_100%,#5ec8ff26,transparent_55%)]" />
      )}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-paper via-paper/75 to-paper/10" />
      <div className="flex flex-col gap-1.5">
        <Link href="/trips" className="no-print text-sm font-semibold text-ink-soft hover:text-ink">
          ← My trips
        </Link>
        <h1 className="text-4xl sm:text-5xl">{trip.title}</h1>
        <p className="text-ink-soft">
          {trip.origin} to {trip.destination}, {dateRange(trip.start_date, trip.end_date)}
        </p>
      </div>
      {children}
    </div>
  );
}

function Generating({ trip }: { trip: TripOut }) {
  return (
    <div className="flex flex-col gap-8">
      <TripHeading trip={trip} />
      <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section aria-labelledby="progress-title" className="flex flex-col gap-4">
          <h2 id="progress-title" className="text-3xl">
            Making your plan
          </h2>
          <ProgressView progress={trip.progress} />
        </section>
        <div className="flex flex-col gap-4">
          <RoutePreview origin={trip.origin} destination={trip.destination} className="h-[28rem]" />
          <p className="text-ink-soft">This usually takes a minute or two. You can leave this page: the plan keeps going and will be in My trips when it&apos;s ready.</p>
        </div>
      </div>
    </div>
  );
}

function Failed({ trip }: { trip: TripOut }) {
  const qc = useQueryClient();
  const [del, setDel] = useState(false);
  const retry = useMutation({
    mutationFn: () => api<TripOut>(`/trips/${trip.id}/retry`, { method: "POST" }),
    onSuccess: (t) => qc.setQueryData(["trip", trip.id], t),
  });
  return (
    <div className="flex flex-col gap-8">
      <TripHeading trip={trip} />
      <Alert
        title="This plan couldn't be made"
        action={
          <div className="flex gap-2">
            <Button onClick={() => retry.mutate()} loading={retry.isPending}>
              Try again
            </Button>
            <Button variant="secondary" onClick={() => setDel(true)}>
              Delete
            </Button>
          </div>
        }
      >
        {trip.error ?? trip.progress.message}
      </Alert>
      {retry.isError && <Alert title="Retry didn't start">{errorMessage(retry.error)}</Alert>}
      <DeleteTripDialog trip={trip} open={del} onClose={() => setDel(false)} />
    </div>
  );
}

type Panel = "plan" | "map" | "chat";
type DialogName = "" | "rename" | "share" | "versions" | "publish" | "delete";

function Workspace({ trip }: { trip: TripOut }) {
  const it = trip.itinerary!;
  const [tab, setTab] = useState<Panel>("plan");
  const [day, setDay] = useState<number | "all">("all");
  const [dialog, setDialog] = useState<DialogName>("");
  const [focus, setFocus] = useState<string | null>(null);
  const close = () => setDialog("");

  return (
    <div className="flex flex-col gap-6">
      <TripHeading trip={trip}>
        <div className="no-print flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setDialog("share")}>
            {trip.share_id ? "Shared" : "Share"}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setDialog("versions")}>
            Versions{trip.version ? ` (v${trip.version})` : ""}
          </Button>
          <ButtonLink size="sm" variant="secondary" href={`/trips/${trip.id}/journal`}>
            Journal
          </ButtonLink>
          {trip.listing_id ? (
            <ButtonLink size="sm" variant="secondary" href={`/community/${trip.listing_id}`}>
              View listing
            </ButtonLink>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setDialog("publish")}>
              Publish
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => setDialog("rename")}>
            Rename
          </Button>
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            Print
          </Button>
          <Button size="sm" variant="ghost" className="text-crimson" onClick={() => setDialog("delete")}>
            Delete
          </Button>
        </div>
      </TripHeading>
      {trip.listing_id && (
        <p className="no-print -mt-2">
          <Badge tone="marigold">Published to the community</Badge>
        </p>
      )}

      <Tabs
        className="no-print sticky top-[4.5rem] z-30 lg:hidden"
        idPrefix="trip"
        label="Trip views"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "plan", label: "Plan" },
          { id: "map", label: "Map" },
          { id: "chat", label: "Chat" },
        ]}
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_26rem] xl:grid-cols-[minmax(0,1fr)_30rem]">
        <div {...panelProps("trip", "plan")} className={cx("print-show", tab !== "plan" && "hidden", "lg:block")}>
          <ItineraryView
            it={it}
            onShowDay={(d) => {
              setDay(d);
              setTab("map");
            }}
            focus={focus}
            onFocus={(id) => {
              setFocus(id);
              setTab("map");
            }}
          />
        </div>
        <div className="no-print flex flex-col gap-6 lg:sticky lg:top-24 lg:h-[calc(100dvh-7rem)]">
          <div {...panelProps("trip", "map")} className={cx(tab !== "map" && "hidden", "lg:block lg:h-[58%] lg:min-h-0")}>
            <TripMap
              itinerary={it}
              day={day}
              onDayChange={setDay}
              focus={focus}
              onSelect={(id) => {
                setFocus(id);
                document.getElementById(`stop-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
              className="h-[60dvh] min-h-[320px] lg:h-auto lg:min-h-0 lg:flex-1" />
          </div>
          <div {...panelProps("trip", "chat")} className={cx(tab !== "chat" && "hidden", "lg:block lg:min-h-0 lg:flex-1")}>
            <RefineChat trip={trip} />
          </div>
        </div>
      </div>

      <RenameDialog key={`rename-${dialog === "rename"}`} trip={trip} open={dialog === "rename"} onClose={close} />
      <ShareDialog trip={trip} open={dialog === "share"} onClose={close} />
      <VersionsDialog trip={trip} open={dialog === "versions"} onClose={close} />
      <PublishDialog trip={trip} open={dialog === "publish"} onClose={close} />
      <DeleteTripDialog trip={trip} open={dialog === "delete"} onClose={close} />
    </div>
  );
}
