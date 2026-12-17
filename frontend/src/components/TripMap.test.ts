import { describe, expect, it } from "vitest";
import type { Itinerary } from "@/lib/api";
import { mapData } from "./TripMap";

const item = (id: string, verified: boolean, lng?: number) => ({
  id,
  title: id,
  verified,
  location: lng === undefined ? null : { lat: 26.9, lng },
});
const trip = {
  origin: { name: "Mumbai", lat: 19.07, lng: 72.87 },
  destination: { name: "Jaipur", lat: 26.91, lng: 75.79 },
  days: [
    { day: 1, theme: "Forts", items: [item("a", true, 75.85), item("b", false), item("c", true, 75.82)] },
    { day: 2, theme: "Bazaars", items: [item("d", true, 75.8)] },
  ],
} as unknown as Itinerary;

describe("mapData", () => {
  it("numbers verified stops per day and skips unverified ones", () => {
    const all = mapData(trip, "all");
    expect(all.stops.map((s) => `${s.title}:${s.n}`)).toEqual(["a:1", "c:2", "d:1"]);
    expect(all.routes).toHaveLength(1); // day 2 has a single stop, so no line
    expect(all.origin?.title).toBe("Mumbai");
    expect(all.destination?.title).toBe("Jaipur");
  });

  it("filters by day and adds journal pins", () => {
    const d2 = mapData(trip, 2, [{ id: "p", name: "Chai stall", lat: 26.92, lng: 75.81 }]);
    expect(d2.count).toBe(1);
    expect(d2.pins).toEqual([{ lng: 75.81, lat: 26.92, title: "Chai stall", detail: "Journal entry" }]);
  });

  it("draws nothing without an itinerary", () => {
    expect(mapData(null, "all")).toMatchObject({ origin: null, destination: null, stops: [], count: 0 });
  });
});
