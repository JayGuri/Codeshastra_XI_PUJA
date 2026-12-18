"use client";

import type { Place } from "@/lib/api";
import { distanceKm } from "@/lib/geo";
import { usePlace } from "@/lib/hooks";
import { Globe, type GlobePoint } from "./Globe";
import { cx } from "./ui";

/** The original app's globe workflow: type where you're going and the globe flies there and draws the route. */
export function RoutePreview({ origin, destination, className }: { origin: string; destination: string; className?: string }) {
  const o = usePlace(origin);
  const d = usePlace(destination);
  const point = (p?: Place): GlobePoint | null => (p ? { lng: p.lng, lat: p.lat, title: p.name, detail: p.country ?? undefined } : null);
  const from = point(o.data);
  const to = point(d.data);
  const missing = [o.isError && origin.trim(), d.isError && destination.trim()].filter(Boolean);
  const finding = [o.isFetching && origin.trim(), d.isFetching && destination.trim()].filter(Boolean);
  let caption = "Fill in where you're travelling from and to, and your route appears on the globe.";
  if (from && to) caption = `${from.title} to ${to.title}: about ${Math.round(distanceKm([from.lng, from.lat], [to.lng, to.lat])).toLocaleString("en-IN")} km as the crow flies.`;
  else if (from || to) caption = `${(from ?? to)!.title} is on the globe. Add the other end of the trip to see the route.`;
  if (finding.length) caption = `Finding ${finding.join(" and ")} on the map…`;
  return (
    <aside className={cx("flex flex-col gap-3", className)}>
      <Globe scene={{ origin: from, destination: to, stops: [], routes: [], pins: [] }} label="Route preview" spin defer altitude={12_000_000} className="h-80 min-h-0 flex-1 sm:h-[26rem]" />
      <p className="text-sm text-ink-faint" aria-live="polite">
        {caption}
        {missing.length > 0 && ` We couldn't find ${missing.map((m) => `"${m}"`).join(" or ")} on the map; check the spelling. The planner looks it up again when it builds your trip.`}
      </p>
    </aside>
  );
}
