"use client";

import type { BoundingSphere, Cartesian2, Cartesian3, Viewer } from "cesium";
import { useEffect, useRef, useState } from "react";
import { createGlobe, hasWebGL, loadCesium, reducedMotion, type Cesium } from "@/lib/cesium";
import { greatCircle } from "@/lib/geo";
import { cx } from "./ui";

export type GlobePoint = { lng: number; lat: number; title: string; detail?: string };
export type GlobeScene = {
  origin: GlobePoint | null;
  destination: GlobePoint | null;
  stops: (GlobePoint & { n: string })[];
  routes: [number, number][][];
  pins: GlobePoint[];
};
export const EMPTY_SCENE: GlobeScene = { origin: null, destination: null, stops: [], routes: [], pins: [] };

const INK = "#14213d";
const MARIGOLD = "#e8a317";
const VERMILION = "#c23b22";
const LEAF = "#2c6a4c";
const GLOW = "#ffb21f";
const SPACE = "#05070d";

type Status = "loading" | "ready" | "nowebgl" | "error";
type Picked = { key: string; point: GlobePoint };

/**
 * A CesiumJS globe: a glowing great-circle arc from origin to destination, raised like a flight path, numbered stops
 * and journal pins. The camera flies from orbit to the route, then down to the stops, as the original app did.
 * Decorative when `label` is omitted; `spin` turns the globe slowly while there is nothing to show.
 */
export function Globe({
  scene = EMPTY_SCENE,
  label,
  className,
  interactive = true,
  spin = false,
  altitude,
}: {
  scene?: GlobeScene;
  label?: string;
  className?: string;
  interactive?: boolean;
  spin?: boolean;
  /** Starting camera height in metres. */
  altitude?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const globe = useRef<{ C: Cesium; viewer: Viewer } | null>(null);
  const info = useRef(new Map<string, GlobePoint>());
  const lastRoute = useRef("");
  const [status, setStatus] = useState<Status>("loading");
  const [picked, setPicked] = useState<Picked | null>(null);
  const key = JSON.stringify(scene);
  const keyRef = useRef(key);
  keyRef.current = key;

  useEffect(() => {
    let cancelled = false;
    let dispose = () => {};
    Promise.resolve()
      .then(() => (hasWebGL() ? loadCesium() : Promise.reject(new Error("nowebgl"))))
      .then((C) => {
        if (cancelled || !box.current) return;
        const made = createGlobe(C, box.current, interactive, altitude);
        const { viewer } = made;
        globe.current = { C, viewer };
        let handler: { destroy(): void } | null = null;
        if (interactive) {
          const h = new C.ScreenSpaceEventHandler(viewer.scene.canvas);
          const hit = (at: Cartesian2) => {
            const id = (viewer.scene.pick(at) as { id?: { id?: string } } | undefined)?.id?.id;
            return id ? info.current.get(id) : undefined;
          };
          h.setInputAction((e: { position: Cartesian2 }) => {
            const p = hit(e.position);
            setPicked(p ? { key: keyRef.current, point: p } : null);
          }, C.ScreenSpaceEventType.LEFT_CLICK);
          h.setInputAction((e: { endPosition: Cartesian2 }) => {
            viewer.canvas.style.cursor = hit(e.endPosition) ? "pointer" : "";
          }, C.ScreenSpaceEventType.MOUSE_MOVE);
          handler = h;
        }
        dispose = () => {
          handler?.destroy();
          made.dispose();
        };
        setStatus("ready");
      })
      .catch((e: Error) => !cancelled && setStatus(e.message === "nowebgl" ? "nowebgl" : "error"));
    return () => {
      cancelled = true;
      dispose();
      globe.current = null;
      lastRoute.current = "";
    };
  }, [interactive, altitude]);

  useEffect(() => {
    const g = globe.current;
    if (status !== "ready" || !g) return;
    return draw(g.C, g.viewer, JSON.parse(key) as GlobeScene, info.current, lastRoute);
  }, [status, key]);

  const empty = !scene.origin && !scene.destination && !scene.stops.length && !scene.pins.length;
  useEffect(() => {
    const g = globe.current;
    const el = box.current;
    if (status !== "ready" || !g || !el || !spin || !empty || reducedMotion()) return;
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);
    let last = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      if (visible && !g.viewer.isDestroyed()) {
        g.viewer.camera.rotate(g.C.Cartesian3.UNIT_Z, -((now - last) / 1000) * 0.04);
        g.viewer.scene.requestRender();
      }
      last = now;
      raf = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [status, spin, empty]);

  if (status === "nowebgl" || status === "error") {
    if (!label) return <div aria-hidden="true" className={cx("globe-fallback", className)} />;
    return (
      <div className={cx("graticule grid place-items-center rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center", className)}>
        <p className="max-w-sm text-ink-soft">
          {status === "nowebgl"
            ? "Your browser can't show the 3D globe (WebGL is turned off or not supported)."
            : "The globe couldn't load. Check your connection and reload the page."}{" "}
          Every place on it is also listed in the plan.
        </p>
      </div>
    );
  }

  const shown = picked && picked.key === key ? picked.point : null;
  return (
    <div className={cx("relative isolate overflow-hidden", label && "rounded-[var(--radius-card)] border border-ink/20", className)} style={{ background: SPACE }}>
      <div ref={box} className="globe absolute inset-0" {...(label ? { role: "region", "aria-label": label } : { "aria-hidden": true })} />
      {status === "loading" && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-paper/70" aria-live="polite">
          {label ? "Loading globe…" : ""}
        </p>
      )}
      {shown && (
        <div className="absolute left-3 top-3 flex max-w-[16rem] items-start gap-3 rounded-[var(--radius-control)] bg-card p-3 text-sm text-ink shadow-lift motion-safe:animate-fade-in">
          <div>
            <p className="font-semibold">{shown.title}</p>
            {shown.detail && <p className="text-ink-soft">{shown.detail}</p>}
          </div>
          <button type="button" onClick={() => setPicked(null)} aria-label="Close" className="-m-1 rounded p-1 leading-none text-ink-soft hover:bg-ink/5 hover:text-ink">
            ×
          </button>
        </div>
      )}
      {label && status === "ready" && (
        <p className="pointer-events-none absolute right-3 top-3 hidden rounded-full bg-black/45 px-2.5 py-1 text-xs text-white/85 sm:block">
          Drag to turn · Ctrl + scroll to zoom
        </p>
      )}
    </div>
  );
}

const images = new Map<string, HTMLCanvasElement>();

/** A numbered marigold disc for a stop, drawn once per number at 2x for sharp edges. */
function stopImage(n: string) {
  let c = images.get(n);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.beginPath();
  g.arc(32, 32, 27, 0, Math.PI * 2);
  g.fillStyle = MARIGOLD;
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = INK;
  g.font = "700 28px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(n, 32, 34);
  images.set(n, c);
  return c;
}

/** Draws a scene and moves the camera to it. Returns a cleanup that stops any animation in flight. */
function draw(C: Cesium, viewer: Viewer, s: GlobeScene, info: Map<string, GlobePoint>, lastRoute: { current: string }) {
  const reduce = reducedMotion();
  const pos = (p: { lng: number; lat: number }, h = 0) => C.Cartesian3.fromDegrees(p.lng, p.lat, h);
  const pins = new C.PinBuilder();
  const onTop = { heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY };
  viewer.camera.cancelFlight();
  viewer.entities.removeAll();
  info.clear();
  const add = (p: GlobePoint, options: object) => info.set(viewer.entities.add({ position: pos(p), name: p.title, ...options }).id, p);

  for (const line of s.routes) {
    viewer.entities.add({
      polyline: {
        positions: C.Cartesian3.fromDegreesArray(line.flat()),
        width: 3,
        clampToGround: true,
        material: new C.PolylineDashMaterialProperty({ color: C.Color.WHITE.withAlpha(0.95), gapColor: C.Color.fromCssColorString(INK).withAlpha(0.55), dashLength: 14 }),
      },
    });
  }

  let raf = 0;
  let arc: Cartesian3[] | null = null;
  const { origin: o, destination: d } = s;
  if (o && d && (o.lng !== d.lng || o.lat !== d.lat)) {
    const span = C.Cartesian3.distance(pos(o), pos(d));
    const peak = Math.min(span * 0.2, 1_500_000);
    const pts = greatCircle([o.lng, o.lat], [d.lng, d.lat], 96);
    const full = pts.map(([lng, lat], i) => C.Cartesian3.fromDegrees(lng, lat, Math.sin((Math.PI * i) / (pts.length - 1)) * peak));
    arc = full;
    const routeKey = JSON.stringify([o.lng, o.lat, d.lng, d.lat]);
    const animate = !reduce && routeKey !== lastRoute.current;
    const start = performance.now();
    const ms = 2400;
    const progress = () => (animate ? Math.min(1, (performance.now() - start) / ms) : 1);
    viewer.entities.add({
      polyline: {
        positions: animate ? new C.CallbackProperty(() => full.slice(0, Math.max(2, Math.ceil(progress() * full.length))), false) : full,
        width: 16,
        arcType: C.ArcType.NONE,
        material: new C.PolylineGlowMaterialProperty({ glowPower: 0.3, taperPower: 1, color: C.Color.fromCssColorString(GLOW) }),
      },
    });
    if (animate) {
      raf = requestAnimationFrame(function tick() {
        viewer.scene.requestRender();
        if (progress() < 1) raf = requestAnimationFrame(tick);
      });
    }
  }

  const label = (text: string) => ({
    text,
    font: "600 15px system-ui, sans-serif",
    fillColor: C.Color.WHITE,
    outlineColor: C.Color.fromCssColorString(SPACE),
    outlineWidth: 4,
    style: C.LabelStyle.FILL_AND_OUTLINE,
    verticalOrigin: C.VerticalOrigin.BOTTOM,
    pixelOffset: new C.Cartesian2(0, -58),
    ...onTop,
  });
  const pin = (color: string, size: number) => ({ image: pins.fromColor(C.Color.fromCssColorString(color), size).toDataURL(), verticalOrigin: C.VerticalOrigin.BOTTOM, ...onTop });
  if (o) add({ detail: "Start", ...o }, { billboard: pin(LEAF, 44), label: label(o.title) });
  if (d && !(o && o.lng === d.lng && o.lat === d.lat)) add({ detail: "Destination", ...d }, { billboard: pin(VERMILION, 52), label: label(d.title) });
  for (const p of s.pins) add(p, { billboard: pin(INK, 38) });
  for (const p of s.stops) add(p, { billboard: { image: stopImage(p.n), scale: 0.5, ...onTop } });

  // Camera: a new route gets the full flight (orbit → route → stops); anything else flies straight to what changed.
  const sphere = (points: Cartesian3[], minRadius: number): BoundingSphere => {
    const b = C.BoundingSphere.fromPoints(points);
    b.radius = Math.max(b.radius, minRadius);
    return b;
  };
  const fly = (b: BoundingSphere, pitch: number, seconds: number, complete?: () => void) =>
    viewer.camera.flyToBoundingSphere(b, { offset: new C.HeadingPitchRange(0, C.Math.toRadians(pitch), 0), duration: reduce ? 0 : seconds, complete });
  const near = [...s.stops, ...s.pins].map((p) => pos(p));
  const lone = d ?? o;
  const local = near.length ? sphere(near, 1_500) : !arc && lone ? sphere([pos(lone)], 25_000) : null;
  const routeKey = arc ? JSON.stringify([o!.lng, o!.lat, d!.lng, d!.lat]) : "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (arc && routeKey !== lastRoute.current) {
    fly(sphere(arc, 50_000), -55, 2.6, () => {
      if (local) timer = setTimeout(() => fly(local, -45, 2.8), reduce ? 0 : 600);
    });
  } else if (local) fly(local, near.length ? -45 : -70, 1.8);
  else if (arc) fly(sphere(arc, 50_000), -55, 1.8);
  lastRoute.current = routeKey;
  viewer.scene.requestRender();

  return () => {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
  };
}
