"use client";

import type { BoundingSphere, Cartesian2, Cartesian3, Entity, Viewer } from "cesium";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createGlobe, hasWebGL, loadCesium, reducedMotion, type Cesium } from "@/lib/cesium";
import { greatCircle } from "@/lib/geo";
import { cx } from "./ui";

export type GlobePoint = { lng: number; lat: number; title: string; detail?: string; image?: string | null };
export type GlobeStop = GlobePoint & { id: string; n: string; color: string };
export type GlobeRoute = { color: string; path: [number, number][] };
export type GlobeScene = {
  origin: GlobePoint | null;
  destination: GlobePoint | null;
  stops: GlobeStop[];
  routes: GlobeRoute[];
  pins: GlobePoint[];
};
export const EMPTY_SCENE: GlobeScene = { origin: null, destination: null, stops: [], routes: [], pins: [] };

const ARC = "#e07a4f";
const SKY = "#5ec8ff";

type Status = "loading" | "ready" | "nowebgl" | "error";
type Hit = { point: GlobePoint; stopId?: string };
type Picked = { key: string; point: GlobePoint };

/**
 * A CesiumJS globe in travel-journal style: a great-circle arc from origin to destination, raised like a flight
 * path, day routes drawn like a printed map, numbered beacons for stops (in each day's colour) and journal pins. The camera flies from
 * orbit to the route, then down to the stops. `focus` highlights a stop and flies to it; `onSelect` reports clicks.
 * Decorative when `label` is omitted; `spin` turns the globe slowly while there is nothing to show.
 */
/** Resolves on the visitor's first scroll, pointer move, tap or key press. */
function firstInteraction(): Promise<void> {
  return new Promise((resolve) => {
    const events = ["pointermove", "pointerdown", "touchstart", "wheel", "scroll", "keydown"] as const;
    const go = () => {
      for (const e of events) window.removeEventListener(e, go);
      resolve();
    };
    for (const e of events) window.addEventListener(e, go, { passive: true });
  });
}

export function Globe({
  scene = EMPTY_SCENE,
  label,
  className,
  interactive = true,
  spin = false,
  altitude,
  focus = null,
  onSelect,
  defer = false,
  poster,
}: {
  scene?: GlobeScene;
  label?: string;
  className?: string;
  interactive?: boolean;
  spin?: boolean;
  /** Starting camera height in metres. */
  altitude?: number;
  focus?: string | null;
  onSelect?: (stopId: string | null) => void;
  /** Load the 3D engine only after the visitor first scrolls, moves the pointer, taps or types.
   *  Cesium costs seconds of main-thread time on phones; a page that only decorates with it shouldn't pay that up front. */
  defer?: boolean;
  /** A still of the globe shown until the live one is ready (and instead of it when WebGL is missing). */
  poster?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const globe = useRef<{ C: Cesium; viewer: Viewer } | null>(null);
  const info = useRef(new Map<string, Hit>());
  const stopEntities = useRef(new Map<string, Entity>());
  const lastRoute = useRef<{ current: string; cam?: string }>({ current: "" });
  const focusRef = useRef(focus);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [status, setStatus] = useState<Status>("loading");
  const [picked, setPicked] = useState<Picked | null>(null);
  const key = JSON.stringify(scene);
  const keyRef = useRef(key);
  keyRef.current = key;

  useEffect(() => {
    let cancelled = false;
    let dispose = () => {};
    (defer ? firstInteraction() : Promise.resolve())
      .then(() => (cancelled ? Promise.reject(new Error("cancelled")) : undefined))
      .then(() => (hasWebGL() ? loadCesium() : Promise.reject(new Error("nowebgl"))))
      .then((C) => {
        if (cancelled || !box.current) return;
        const made = createGlobe(C, box.current, interactive, altitude);
        const { viewer } = made;
        // A decorative globe is aria-hidden, so its canvas mustn't be reachable with Tab either.
        if (!interactive) viewer.canvas.tabIndex = -1;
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
            setPicked(p ? { key: keyRef.current, point: p.point } : null);
            if (p?.stopId) onSelectRef.current?.(p.stopId);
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
      lastRoute.current = { current: "" };
    };
  }, [interactive, altitude, defer]);

  useEffect(() => {
    const g = globe.current;
    if (status !== "ready" || !g) return;
    return draw(g.C, g.viewer, JSON.parse(key) as GlobeScene, info.current, stopEntities.current, lastRoute.current, focusRef.current);
  }, [status, key]);

  // Highlight the focused stop and fly to it, without redrawing the scene.
  useEffect(() => {
    focusRef.current = focus;
    const g = globe.current;
    if (status !== "ready" || !g) return;
    highlight(g.C, stopEntities.current, focus);
    const stop = (JSON.parse(keyRef.current) as GlobeScene).stops.find((s) => s.id === focus);
    if (stop) {
      const { C, viewer } = g;
      viewer.camera.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(stop.lng, stop.lat), 350), {
        offset: new C.HeadingPitchRange(0, C.Math.toRadians(-38), 2600),
        duration: reducedMotion() ? 0 : 1.6,
      });
    }
    g.viewer.scene.requestRender();
  }, [status, focus]);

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

  const still = poster ? (
    <Image
      src={poster}
      alt=""
      fill
      priority
      sizes="(min-width: 1024px) 520px, 92vw"
      className={cx("pointer-events-none object-contain transition-opacity duration-700", status === "ready" ? "opacity-0" : "opacity-100")}
    />
  ) : null;

  if (status === "nowebgl" || status === "error") {
    if (!label && still) return <div aria-hidden="true" className={cx("relative", className)}>{still}</div>;
    if (!label) return <div aria-hidden="true" className={cx("globe-fallback", className)} />;
    return (
      <div className={cx("graticule grid place-items-center rounded-[var(--radius-card)] border border-dashed border-ink/15 p-6 text-center", className)}>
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
    <div
      className={cx("relative overflow-hidden", label && "rounded-[var(--radius-card)] border border-rule bg-[radial-gradient(circle_at_50%_42%,#fffdf9_0%,#f3ece1_55%,#e9dfcf_100%)] shadow-lift", className)}
    >
      {still}
      <div ref={box} className="globe absolute inset-0" {...(label ? { role: "region", "aria-label": label } : { "aria-hidden": true })} />
      {status === "loading" && !poster && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-live="polite">
          <div className="globe-loader" />
          {label && <span className="sr-only">Loading globe…</span>}
        </div>
      )}
      {shown && (
        <div className="glass absolute left-3 top-3 flex w-64 flex-col overflow-hidden rounded-2xl text-sm text-ink shadow-lift motion-safe:animate-fade-in">
          {shown.image && (
            // eslint-disable-next-line @next/next/no-img-element -- remote Wikipedia thumbnail, sized by the card
            <img src={shown.image} alt="" className="h-32 w-full object-cover" />
          )}
          <div className="flex items-start gap-3 p-3">
            <div className="flex-1">
              <p className="font-semibold leading-snug">{shown.title}</p>
              {shown.detail && <p className="text-ink-soft">{shown.detail}</p>}
            </div>
            <button
              type="button"
              onClick={() => setPicked(null)}
              aria-label="Close"
              className="-m-1 grid size-7 place-items-center rounded-full text-ink-soft hover:bg-ink/10 hover:text-ink"
            >
              ×
            </button>
          </div>
        </div>
      )}
      {label && status === "ready" && (
        <p className="glass pointer-events-none absolute right-3 bottom-3 hidden rounded-full px-3 py-1 text-xs text-ink-soft sm:block">
          Drag to turn · Ctrl + scroll to zoom
        </p>
      )}
    </div>
  );
}

const images = new Map<string, HTMLCanvasElement>();
const canvas = (key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) => {
  let c = images.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  images.set(key, c);
  return c;
};

/** A numbered beacon for a stop: a soft halo in the day's colour around a dark disc with a bright ring. Drawn at 2x. */
function stopImage(n: string, color: string) {
  return canvas(`stop:${n}:${color}`, 112, 112, (g) => {
    const halo = g.createRadialGradient(56, 56, 14, 56, 56, 54);
    halo.addColorStop(0, `${color}55`);
    halo.addColorStop(0.45, `${color}18`);
    halo.addColorStop(1, `${color}00`);
    g.fillStyle = halo;
    g.fillRect(0, 0, 112, 112);
    g.beginPath();
    g.arc(56, 56, 25, 0, Math.PI * 2);
    g.fillStyle = "#fffdf9";
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = color;
    g.stroke();
    g.fillStyle = "#1f2a2c";
    g.font = "700 26px Inter, system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(n, 56, 58);
  });
}

/** A glossy teardrop pin with a glow, for the trip's origin and destination. */
function pinImage(top: string, bottom: string) {
  const r = 30;
  const pad = PIN_PAD;
  const w = r * 2 + pad * 2;
  const h = r * 2.7 + pad * 2;
  return canvas(`pin:${top}:${bottom}`, w, h, (g) => {
    const cx = w / 2;
    const cy = pad + r;
    const tip = pad + r * 2.7;
    g.beginPath();
    g.moveTo(cx, tip);
    g.bezierCurveTo(cx - r * 0.3, cy + r * 1.2, cx - r, cy + r * 0.6, cx - r, cy);
    g.arc(cx, cy, r, Math.PI, 0);
    g.bezierCurveTo(cx + r, cy + r * 0.6, cx + r * 0.3, cy + r * 1.2, cx, tip);
    g.closePath();
    const fill = g.createLinearGradient(0, pad, 0, tip);
    fill.addColorStop(0, top);
    fill.addColorStop(1, bottom);
    g.shadowColor = bottom;
    g.shadowBlur = 8;
    g.fillStyle = fill;
    g.fill();
    g.shadowBlur = 0;
    g.lineWidth = 3;
    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
    g.fillStyle = "#fffdf9";
    g.fill();
    g.beginPath();
    g.arc(cx, cy, r * 0.18, 0, Math.PI * 2);
    g.fillStyle = "#1f2a2c";
    g.fill();
  });
}

const PIN_PAD = 18;

function highlight(C: Cesium, stops: Map<string, Entity>, focus: string | null) {
  for (const [id, e] of stops) {
    const on = id === focus;
    if (e.billboard) e.billboard.scale = new C.ConstantProperty(on ? 0.8 : 0.5);
    if (e.label) e.label.show = new C.ConstantProperty(on);
  }
}

/** Draws a scene and moves the camera to it. Returns a cleanup that stops any animation in flight. */
function draw(
  C: Cesium,
  viewer: Viewer,
  s: GlobeScene,
  info: Map<string, Hit>,
  stopEntities: Map<string, Entity>,
  lastRoute: { current: string; cam?: string },
  focus: string | null,
) {
  const reduce = reducedMotion();
  const pos = (p: { lng: number; lat: number }, h = 0) => C.Cartesian3.fromDegrees(p.lng, p.lat, h);
  const onTop = { heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY };
  // Only a change of places moves the camera; new route shapes (roads arriving) redraw in place.
  const camKey = JSON.stringify([s.origin, s.destination, s.stops.map((p) => [p.lng, p.lat]), s.pins.map((p) => [p.lng, p.lat])]);
  const moveCamera = camKey !== lastRoute.cam;
  lastRoute.cam = camKey;
  if (moveCamera) viewer.camera.cancelFlight();
  viewer.entities.removeAll();
  info.clear();
  stopEntities.clear();
  const add = (p: GlobePoint, options: object, stopId?: string) => {
    const e = viewer.entities.add({ position: pos(p), name: p.title, ...options });
    info.set(e.id, { point: p, stopId });
    return e;
  };

  // Day routes: a wide soft glow in the day's colour under a thin bright core.
  for (const r of s.routes) {
    const positions = C.Cartesian3.fromDegreesArray(r.path.flat());
    const color = C.Color.fromCssColorString(r.color);
    viewer.entities.add({
      polyline: { positions, width: 9, clampToGround: true, material: C.Color.WHITE.withAlpha(0.95) },
    });
    viewer.entities.add({ polyline: { positions, width: 5, clampToGround: true, material: color } });
  }

  let raf = 0;
  let arc: Cartesian3[] | null = null;
  const { origin: o, destination: d } = s;
  if (o && d && (o.lng !== d.lng || o.lat !== d.lat)) {
    const span = C.Cartesian3.distance(pos(o), pos(d));
    const peak = Math.min(span * 0.2, 1_500_000);
    const pts = greatCircle([o.lng, o.lat], [d.lng, d.lat], 128);
    const full = pts.map(([lng, lat], i) => C.Cartesian3.fromDegrees(lng, lat, Math.sin((Math.PI * i) / (pts.length - 1)) * peak));
    arc = full;
    const routeKey = JSON.stringify([o.lng, o.lat, d.lng, d.lat]);
    const animate = !reduce && routeKey !== lastRoute.current;
    const start = performance.now();
    const ms = 2600;
    const progress = () => {
      const t = animate ? Math.min(1, (performance.now() - start) / ms) : 1;
      return 1 - Math.pow(1 - t, 3);
    };
    viewer.entities.add({
      polyline: {
        positions: animate ? new C.CallbackProperty(() => full.slice(0, Math.max(2, Math.ceil(progress() * full.length))), false) : full,
        width: 22,
        arcType: C.ArcType.NONE,
        material: new C.PolylineGlowMaterialProperty({ glowPower: 0.25, taperPower: 1, color: C.Color.fromCssColorString(ARC) }),
      },
    });
    if (animate) {
      raf = requestAnimationFrame(function tick() {
        viewer.scene.requestRender();
        if (progress() < 1) raf = requestAnimationFrame(tick);
      });
    }
  }

  // Drawn at 2× and scaled down by half, so label text stays sharp on any screen.
  const pill = (text: string, offsetY: number, color = "#1f2a2c") => ({
    text: text.length > 28 ? `${text.slice(0, 27).trimEnd()}…` : text,
    font: "600 28px Inter, system-ui, sans-serif",
    scale: 0.5,
    fillColor: C.Color.fromCssColorString(color),
    showBackground: true,
    backgroundColor: C.Color.fromCssColorString("#fffdf9").withAlpha(0.94),
    backgroundPadding: new C.Cartesian2(20, 12),
    verticalOrigin: C.VerticalOrigin.BOTTOM,
    pixelOffset: new C.Cartesian2(0, offsetY),
    ...onTop,
  });
  const pin = (top: string, bottom: string) => ({
    image: pinImage(top, bottom),
    scale: 0.55,
    verticalOrigin: C.VerticalOrigin.BOTTOM,
    pixelOffset: new C.Cartesian2(0, PIN_PAD * 0.55),
    ...onTop,
  });
  const same = o && d && o.lng === d.lng && o.lat === d.lat;
  if (o) add({ detail: "Start", ...o }, { billboard: pin("#3a9a94", "#1f6f6b"), label: pill(o.title, -62) });
  if (d && !same) add({ detail: "Destination", ...d }, { billboard: pin("#e07a4f", "#c2532f"), label: pill(d.title, -62) });
  for (const p of s.pins) add(p, { billboard: { image: stopImage("✎", SKY), scale: 0.42, ...onTop } });
  for (const p of s.stops) {
    const e = add(
      p,
      {
        billboard: { image: stopImage(p.n, p.color), scale: 0.5, ...onTop },
        label: { ...pill(p.title, -34), show: false },
      },
      p.id,
    );
    stopEntities.set(p.id, e);
  }
  highlight(C, stopEntities, focus);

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
  if (!moveCamera) {
    // keep the camera where it is
  } else if (arc && routeKey !== lastRoute.current) {
    fly(sphere(arc, 50_000), -55, 2.8, () => {
      if (local) timer = setTimeout(() => fly(local, -45, 2.8), reduce ? 0 : 500);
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
