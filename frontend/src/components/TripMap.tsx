"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Feature, FeatureCollection } from "geojson";
import type { GeoJSONSource, MapMouseEvent, Map as MapLibre } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { Itinerary } from "@/lib/api";
import { bounds, greatCircle } from "@/lib/geo";
import { stopNumbers } from "./ItineraryView";
import { Select } from "./ui";

const STYLE = "https://tiles.openfreemap.org/styles/positron";
type LngLat = [number, number];
export type Pin = { id: string; name: string; lat: number; lng: number };

const fc = (features: Feature[]): FeatureCollection => ({ type: "FeatureCollection", features });
const point = (c: LngLat, props: Record<string, unknown>): Feature => ({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: props });
const line = (cs: LngLat[], props: Record<string, unknown> = {}): Feature => ({ type: "Feature", geometry: { type: "LineString", coordinates: cs }, properties: props });

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** What the map draws for a given day filter. Pure, so it can be tested without WebGL. */
export function mapData(it: Itinerary | null, day: number | "all", pins: Pin[] = []) {
  const stops: Feature[] = [];
  const routes: Feature[] = [];
  const coords: LngLat[] = [];
  for (const d of it?.days ?? []) {
    if (day !== "all" && d.day !== day) continue;
    const nums = stopNumbers(d);
    const dayCoords: LngLat[] = [];
    for (const item of d.items) {
      const n = nums.get(item.id);
      if (!n || !item.location) continue;
      const c: LngLat = [item.location.lng, item.location.lat];
      dayCoords.push(c);
      stops.push(point(c, { n: String(n), title: item.title, day: d.day }));
    }
    if (dayCoords.length > 1) routes.push(line(dayCoords));
    coords.push(...dayCoords);
  }
  const pinFeatures = pins.map((p) => point([p.lng, p.lat], { title: p.name }));
  coords.push(...pins.map((p): LngLat => [p.lng, p.lat]));
  const o: LngLat | null = it ? [it.origin.lng, it.origin.lat] : null;
  const dest: LngLat | null = it ? [it.destination.lng, it.destination.lat] : null;
  const arc = o && dest && (o[0] !== dest[0] || o[1] !== dest[1]) ? [line(greatCircle(o, dest))] : [];
  const ends = it ? [point(o!, { title: it.origin.name }), point(dest!, { title: it.destination.name })] : [];
  if (!coords.length && dest) coords.push(dest);
  return { stops: fc(stops), routes: fc(routes), pins: fc(pinFeatures), arc: fc(arc), ends: fc(ends), fit: bounds(coords), count: stops.length };
}

/**
 * Globe with the route from origin to destination (great-circle arc), numbered stops for verified
 * places and optional journal pins. Supplementary: everything here is also in the plan list.
 */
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
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "nowebgl" | "error">("loading");
  const data = mapData(itinerary, day, pins);

  useEffect(() => {
    let cancelled = false;
    let ro: ResizeObserver | undefined;
    import("maplibre-gl")
      .then((maplibregl) => {
        if (cancelled || !box.current) return;
        if (!hasWebGL()) return setState("nowebgl");
        const map = new maplibregl.Map({
          container: box.current,
          style: STYLE,
          center: [78.9, 21],
          zoom: 1.6,
          attributionControl: { compact: false },
          cooperativeGestures: true,
        });
        mapRef.current = map;
        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
        map.on("style.load", () => {
          map.setProjection({ type: "globe" });
          if (map.getLayer("background")) map.setPaintProperty("background", "background-color", "#f4efe3");
          if (map.getLayer("water")) map.setPaintProperty("water", "fill-color", "#cfdad8");
          const add = (id: string) => map.addSource(id, { type: "geojson", data: fc([]) });
          ["arc", "routes", "ends", "stops", "pins"].forEach(add);
          map.addLayer({ id: "arc", type: "line", source: "arc", paint: { "line-color": "#c23b22", "line-width": 2.5, "line-dasharray": [2, 1.5] }, layout: { "line-cap": "round" } });
          map.addLayer({ id: "routes", type: "line", source: "routes", paint: { "line-color": "#14213d", "line-width": 1.6, "line-opacity": 0.7, "line-dasharray": [1, 2] } });
          map.addLayer({ id: "ends", type: "circle", source: "ends", paint: { "circle-radius": 5, "circle-color": "#14213d", "circle-stroke-color": "#f4efe3", "circle-stroke-width": 2 } });
          map.addLayer({
            id: "ends-label",
            type: "symbol",
            source: "ends",
            layout: { "text-field": ["get", "title"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-offset": [0, 1.1], "text-anchor": "top" },
            paint: { "text-color": "#14213d", "text-halo-color": "#f4efe3", "text-halo-width": 1.5 },
          });
          map.addLayer({ id: "pins", type: "circle", source: "pins", paint: { "circle-radius": 7, "circle-color": "#c23b22", "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
          map.addLayer({ id: "stops", type: "circle", source: "stops", paint: { "circle-radius": 11, "circle-color": "#e8a317", "circle-stroke-color": "#14213d", "circle-stroke-width": 1.5 } });
          map.addLayer({
            id: "stops-n",
            type: "symbol",
            source: "stops",
            layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true },
            paint: { "text-color": "#14213d" },
          });
          for (const layer of ["stops", "pins"]) {
            map.on("click", layer, (e: MapMouseEvent & { features?: Feature[] }) => {
              const f = e.features?.[0];
              if (!f) return;
              const p = f.properties as { title: string; n?: string; day?: number };
              const text = document.createElement("div");
              text.className = "text-sm text-ink";
              const strong = document.createElement("strong");
              strong.textContent = p.title;
              text.append(strong);
              if (p.n) text.append(document.createTextNode(` (day ${p.day}, stop ${p.n})`));
              new maplibregl.Popup({ closeButton: true, maxWidth: "240px" }).setLngLat(e.lngLat).setDOMContent(text).addTo(map);
            });
            map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
            map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
          }
          setState("ready");
        });
        ro = new ResizeObserver(() => map.resize());
        ro.observe(box.current);
      })
      .catch(() => setState("error"));
    return () => {
      cancelled = true;
      ro?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  const key = JSON.stringify([data.fit, data.count, itinerary?.title, pins.length, day]);
  useEffect(() => {
    const map = mapRef.current;
    if (state !== "ready" || !map) return;
    for (const id of ["arc", "routes", "ends", "stops", "pins"] as const) (map.getSource(id) as GeoJSONSource | undefined)?.setData(data[id]);
    if (data.fit) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const [[w, s], [e, n]] = data.fit;
      const tiny = e - w < 0.01 && n - s < 0.01;
      if (tiny) map.easeTo({ center: [w, s], zoom: 11, duration: reduce ? 0 : 900 });
      else map.fitBounds(data.fit, { padding: 48, maxZoom: 13, duration: reduce ? 0 : 900 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures everything the data depends on.
  }, [state, key]);

  const days = itinerary?.days ?? [];
  return (
    <div className="flex h-full flex-col gap-3">
      {onDayChange && days.length > 0 && (
        <Select
          label="Show on map"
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
      {state === "nowebgl" || state === "error" ? (
        <div className={`graticule grid place-items-center rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center ${className}`}>
          <p className="max-w-sm text-ink-soft">
            {state === "nowebgl"
              ? "Your browser can't show the 3D map (WebGL is turned off or not supported)."
              : "The map couldn't load. Check your connection and reload the page."}{" "}
            Every place on the map is also listed in the plan.
          </p>
        </div>
      ) : (
        <div className={`relative overflow-hidden rounded-[var(--radius-card)] border border-rule bg-paper-deep ${className}`}>
          <div ref={box} className="absolute inset-0" role="region" aria-label="Trip map" />
          {state === "loading" && <p className="absolute inset-0 grid place-items-center text-ink-soft">Loading map…</p>}
        </div>
      )}
      <p className="text-sm text-ink-faint">
        {data.count > 0
          ? `${data.count} verified ${data.count === 1 ? "place" : "places"} shown${pins.length ? `, plus ${pins.length} journal ${pins.length === 1 ? "pin" : "pins"}` : ""}. Places we couldn't verify are listed in the plan only.`
          : pins.length
            ? `${pins.length} journal ${pins.length === 1 ? "pin" : "pins"} shown.`
            : "No verified places to show for this selection."}
      </p>
    </div>
  );
}
