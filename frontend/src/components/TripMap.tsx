"use client";

import type { Itinerary } from "@/lib/api";
import { Globe, type GlobeScene } from "./Globe";
import { stopNumbers } from "./ItineraryView";
import { Select } from "./ui";

export type Pin = { id: string; name: string; lat: number; lng: number };

/** What the globe draws for a day filter. Pure, so it can be tested without WebGL. */
export function mapData(it: Itinerary | null, day: number | "all", pins: Pin[] = []): GlobeScene & { count: number } {
  const stops: GlobeScene["stops"] = [];
  const routes: GlobeScene["routes"] = [];
  for (const d of it?.days ?? []) {
    if (day !== "all" && d.day !== day) continue;
    const nums = stopNumbers(d);
    const line: [number, number][] = [];
    for (const item of d.items) {
      const n = nums.get(item.id);
      if (!n || !item.location) continue;
      line.push([item.location.lng, item.location.lat]);
      stops.push({ lng: item.location.lng, lat: item.location.lat, n: String(n), title: item.title, detail: `Day ${d.day}, stop ${n}` });
    }
    if (line.length > 1) routes.push(line);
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

/** The trip on a 3D globe: route arc, numbered stops for verified places and optional journal pins. Everything here is also in the plan list. */
export function TripMap({
  itinerary,
  pins = [],
  day = "all",
  onDayChange,
  className = "h-[420px]",
}: {
  itinerary: Itinerary | null;
  pins?: Pin[];
  day?: number | "all";
  onDayChange?: (d: number | "all") => void;
  className?: string;
}) {
  const { count, ...scene } = mapData(itinerary, day, pins);
  const days = itinerary?.days ?? [];
  return (
    <div className="flex h-full flex-col gap-3">
      {onDayChange && days.length > 0 && (
        <Select
          label="Show on globe"
          value={String(day)}
          onChange={(e) => onDayChange(e.target.value === "all" ? "all" : Number(e.target.value))}
          className="max-w-xs"
        >
          <option value="all">All days</option>
          {days.map((d) => (
            <option key={d.day} value={d.day}>
              Day {d.day}: {d.theme}
            </option>
          ))}
        </Select>
      )}
      <Globe scene={scene} label="Trip globe" className={className} />
      <p className="text-sm text-ink-faint">
        {count > 0
          ? `${count} verified ${count === 1 ? "place" : "places"} shown${pins.length ? `, plus ${pins.length} journal ${pins.length === 1 ? "pin" : "pins"}` : ""}. Select a marker for its name. Places we couldn't verify are listed in the plan only.`
          : pins.length
            ? `${pins.length} journal ${pins.length === 1 ? "pin" : "pins"} shown.`
            : "No verified places to show for this selection."}
      </p>
    </div>
  );
}
