"use client";

import { useQuery } from "@tanstack/react-query";
import type { Itinerary } from "@/lib/api";
import { dayColor } from "@/lib/geo";
import { Globe, type GlobeRoute, type GlobeScene } from "./Globe";
import { CATEGORY, stopNumbers } from "./ItineraryView";
import { cx } from "./ui";

export type Pin = { id: string; name: string; lat: number; lng: number };

/** What the globe draws for a day filter. Pure, so it can be tested without WebGL. */
export function mapData(it: Itinerary | null, day: number | "all", pins: Pin[] = []): GlobeScene & { count: number } {
  const stops: GlobeScene["stops"] = [];
  const routes: GlobeScene["routes"] = [];
  for (const d of it?.days ?? []) {
    if (day !== "all" && d.day !== day) continue;
    const nums = stopNumbers(d);
    const color = dayColor(d.day);
    const line: [number, number][] = [];
    for (const item of d.items) {
      const n = nums.get(item.id);
      if (!n || !item.location) continue;
      line.push([item.location.lng, item.location.lat]);
      stops.push({
        id: item.id,
        lng: item.location.lng,
        lat: item.location.lat,
        n: String(n),
        color,
        title: item.title,
        detail: `Day ${d.day} · ${item.start_time}${item.category ? ` · ${CATEGORY[item.category] ?? item.category}` : ""}`,
        image: item.image?.url ?? null,
      });
    }
    if (line.length > 1) routes.push({ color, path: line });
  }
  const end = (p: { lng: number; lat: number; name: string }) => ({ lng: p.lng, lat: p.lat, title: p.name });
  return {
    origin: it ? end(it.origin) : null,
    destination: it ? end(it.destination) : null,
    stops,
    routes,
    pins: pins.map((p) => ({ lng: p.lng, lat: p.lat, title: p.name, detail: "Journal entry" })),
    count: stops.length,
  };
}

/**
 * Day routes along real streets from the public OSRM router (OpenStreetMap data). Any day it can't route keeps
 * its straight line between stops, so the globe never waits on it.
 */
function useRoads(routes: GlobeRoute[]): GlobeRoute[] {
  const q = useQuery({
    queryKey: ["roads", routes],
    enabled: routes.length > 0,
    staleTime: Infinity,
    retry: false,
    queryFn: ({ signal }) =>
      Promise.all(
        routes.map(async (r) => {
          try {
            const coords = r.path.map(([lng, lat]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(";");
            const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`, { signal });
            if (!res.ok) return r;
            const line = (await res.json()).routes?.[0]?.geometry?.coordinates as [number, number][] | undefined;
            return line && line.length > 1 ? { ...r, path: line } : r;
          } catch {
            return r;
          }
        }),
      ),
  });
  return q.data ?? routes;
}

/** The trip on a 3D globe: route arc, numbered stops for verified places and optional journal pins. Everything here is also in the plan list. */
export function TripMap({
  itinerary,
  pins = [],
  day = "all",
  onDayChange,
  focus,
  onSelect,
  className = "h-[420px]",
}: {
  itinerary: Itinerary | null;
  pins?: Pin[];
  day?: number | "all";
  onDayChange?: (d: number | "all") => void;
  focus?: string | null;
  onSelect?: (id: string | null) => void;
  className?: string;
}) {
  const { count, ...scene } = mapData(itinerary, day, pins);
  const routes = useRoads(scene.routes);
  const days = itinerary?.days ?? [];
  return (
    <div className="flex h-full flex-col gap-3">
      {onDayChange && days.length > 0 && (
        <div role="radiogroup" aria-label="Show on globe" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {(["all", ...days.map((d) => d.day)] as const).map((v) => {
            const on = day === v;
            const color = v === "all" ? "#ffb547" : dayColor(v);
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={on}
                title={v === "all" ? "Whole trip" : days.find((d) => d.day === v)?.theme}
                onClick={() => onDayChange(v)}
                className={cx(
                  "flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-all duration-200",
                  on ? "border-white/30 bg-white/12 text-ink shadow-lift" : "border-white/10 bg-white/[0.03] text-ink-soft hover:border-white/20 hover:text-ink",
                )}
              >
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full"
                  style={{
                    background: v === "all" ? "conic-gradient(#ffb547, #5ec8ff, #ff7ab6, #8cff7a, #ffb547)" : color,
                    boxShadow: on ? `0 0 10px ${color}` : undefined,
                  }}
                />
                {v === "all" ? "All days" : `Day ${v}`}
              </button>
            );
          })}
        </div>
      )}
      <Globe scene={{ ...scene, routes }} label="Trip globe" className={className} focus={focus} onSelect={onSelect} />
      <p className="text-sm text-ink-faint">
        {count > 0
          ? `${count} verified ${count === 1 ? "place" : "places"}${pins.length ? ` and ${pins.length} journal ${pins.length === 1 ? "pin" : "pins"}` : ""} on the globe. Select a beacon to find it in the plan; places we couldn't verify are listed in the plan only.`
          : pins.length
            ? `${pins.length} journal ${pins.length === 1 ? "pin" : "pins"} shown.`
            : "No verified places to show for this selection."}
      </p>
    </div>
  );
}
