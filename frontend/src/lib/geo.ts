type LngLat = [number, number];
const rad = Math.PI / 180;

/**
 * Points along the great circle from a to b (slerp on the unit sphere), as [lng, lat].
 * Longitudes are unwrapped so the line never jumps across the antimeridian.
 */
export function greatCircle(a: LngLat, b: LngLat, steps = 64): LngLat[] {
  const toVec = ([lng, lat]: LngLat) => [
    Math.cos(lat * rad) * Math.cos(lng * rad),
    Math.cos(lat * rad) * Math.sin(lng * rad),
    Math.sin(lat * rad),
  ];
  const p = toVec(a);
  const q = toVec(b);
  const omega = Math.acos(Math.min(1, Math.max(-1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  if (omega < 1e-9) return [a, b];
  const out: LngLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const s1 = Math.sin((1 - t) * omega) / Math.sin(omega);
    const s2 = Math.sin(t * omega) / Math.sin(omega);
    const x = s1 * p[0] + s2 * q[0];
    const y = s1 * p[1] + s2 * q[1];
    const z = s1 * p[2] + s2 * q[2];
    let lng = Math.atan2(y, x) / rad;
    const lat = Math.atan2(z, Math.hypot(x, y)) / rad;
    if (out.length) {
      const prev = out[out.length - 1][0];
      while (lng - prev > 180) lng -= 360;
      while (lng - prev < -180) lng += 360;
    }
    out.push([lng, lat]);
  }
  return out;
}

/** Great-circle distance in kilometres (haversine). */
export function distanceKm([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** [[west, south], [east, north]] around the points, or null when there are none. */
export function bounds(points: LngLat[]): [LngLat, LngLat] | null {
  if (!points.length) return null;
  let [w, s] = points[0];
  let [e, n] = points[0];
  for (const [lng, lat] of points) {
    w = Math.min(w, lng);
    e = Math.max(e, lng);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  return [
    [w, s],
    [e, n],
  ];
}

/** One glowing colour per day, shared by the globe's routes and beacons and the itinerary's timeline. */
export const DAY_COLORS = ["#c2532f", "#1f6f6b", "#b5761a", "#6a4c93", "#2f7a4f", "#a8436b", "#3d6aa3"];
export const dayColor = (day: number) => DAY_COLORS[(day - 1) % DAY_COLORS.length];
