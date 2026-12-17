import type * as CesiumNS from "cesium";

export type Cesium = typeof CesiumNS;
type CesiumWindow = Window & { Cesium?: Cesium; CESIUM_BASE_URL?: string };

const BASE = "/cesium/";
let loading: Promise<Cesium> | null = null;

/** Loads the self-hosted CesiumJS build (copied to public/cesium by scripts/copy-cesium.mjs) once per page. */
export function loadCesium(): Promise<Cesium> {
  const w = window as CesiumWindow;
  if (w.Cesium) return Promise.resolve(w.Cesium);
  loading ??= new Promise<Cesium>((resolve, reject) => {
    w.CESIUM_BASE_URL = BASE;
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `${BASE}Widgets/widgets.css`;
    const script = document.createElement("script");
    script.src = `${BASE}Cesium.js`;
    script.async = true;
    script.onload = () => (w.Cesium ? resolve(w.Cesium) : reject(new Error("CesiumJS did not initialise")));
    script.onerror = () => {
      loading = null; // allow a retry on the next mount
      script.remove();
      reject(new Error("CesiumJS failed to load"));
    };
    document.head.append(css, script);
  });
  return loading;
}

export function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A Viewer with every widget switched off. With a Cesium ion token (NEXT_PUBLIC_CESIUM_ION_TOKEN): world terrain,
 * Bing aerial imagery with labels and OSM 3D buildings. Without one: Esri's keyless World Imagery (sharp down to
 * street level) over the Natural Earth II imagery bundled with CesiumJS (shown if Esri can't be reached), with
 * Esri's light-grey street canvas fading in at city level, so routes read like a printed map. Imagery is softened
 * a touch (saturation, gamma) so the globe sits with the cream page instead of shouting over it. The canvas
 * renders at the screen's real pixel density with 4× MSAA, so edges, routes and labels stay crisp.
 */
export function createGlobe(C: Cesium, container: HTMLElement, interactive: boolean, altitude = 20_000_000) {
  const token = process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN;
  if (token) C.Ion.defaultAccessToken = token;
  const viewer = new C.Viewer(container, {
    baseLayer: C.ImageryLayer.fromProviderAsync(
      token ? C.IonImageryProvider.fromAssetId(3) : C.TileMapServiceImageryProvider.fromUrl(C.buildModuleUrl("Assets/Textures/NaturalEarthII")),
    ),
    ...(token ? { terrain: C.Terrain.fromWorldTerrain() } : {}),
    animation: false,
    baseLayerPicker: false,
    fullscreenButton: false,
    geocoder: false,
    homeButton: false,
    infoBox: false,
    sceneModePicker: false,
    selectionIndicator: false,
    timeline: false,
    navigationHelpButton: false,
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
    skyBox: false, // no starfield: the globe floats on the page's paper
    contextOptions: { webgl: { alpha: true } },
    msaaSamples: 4,
    useBrowserRecommendedResolution: false,
  });
  // Real pixel density (capped at 2× so phones with 3× screens don't overheat).
  viewer.resolutionScale = Math.min(window.devicePixelRatio || 1, 2);
  const { scene, camera } = viewer;
  scene.backgroundColor = C.Color.TRANSPARENT;
  if (scene.sun) scene.sun.show = false;
  if (scene.moon) scene.moon.show = false;
  if (scene.skyAtmosphere) scene.skyAtmosphere.show = false; // its dark rim shows on a light page
  scene.postProcessStages.fxaa.enabled = true;
  scene.globe.showGroundAtmosphere = true;
  scene.globe.atmosphereLightIntensity = 12; // brighter, daylit look that matches the paper
  camera.setView({ destination: C.Cartesian3.fromDegrees(78, 20, altitude) });
  viewer.cesiumWidget.screenSpaceEventHandler.removeInputAction(C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  const controls = scene.screenSpaceCameraController;
  controls.minimumZoomDistance = 300;
  if (!interactive) controls.enableInputs = false;
  // Plain wheel scrolls the page; Ctrl + wheel (and trackpad pinch, which browsers send as Ctrl + wheel) zooms.
  else controls.zoomEventTypes = [C.CameraEventType.RIGHT_DRAG, C.CameraEventType.PINCH, { eventType: C.CameraEventType.WHEEL, modifier: C.KeyboardEventModifier.CTRL }];

  let detach = () => {};
  if (token) {
    C.createOsmBuildingsAsync()
      .then((tiles) => !viewer.isDestroyed() && viewer.scene.primitives.add(tiles))
      .catch(() => {}); // buildings are decoration; the globe works without them
  } else {
    viewer.imageryLayers.addImageryProvider(
      new C.UrlTemplateImageryProvider({
        url: "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        maximumLevel: 19,
        credit: new C.Credit(
          "Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
          false, // listed under "Data attribution" so it doesn't cover the globe
        ),
      }),
    );
    const streets = viewer.imageryLayers.addImageryProvider(
      new C.UrlTemplateImageryProvider({
        url: "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        maximumLevel: 16,
        credit: new C.Credit("Esri, HERE, Garmin, © OpenStreetMap contributors", true),
      }),
    );
    // Soften every layer a little so the globe matches the cream page.
    for (let i = 0; i < viewer.imageryLayers.length; i++) {
      const layer = viewer.imageryLayers.get(i);
      layer.saturation = 0.8;
      layer.gamma = 1.08;
      layer.brightness = 1.04;
    }
    const fade = () => {
      streets.alpha = Math.min(0.95, Math.max(0, (90_000 - camera.positionCartographic.height) / 50_000));
      streets.show = streets.alpha > 0;
    };
    camera.percentageChanged = 0.05;
    fade();
    detach = camera.changed.addEventListener(fade);
  }
  return {
    viewer,
    dispose: () => {
      detach();
      if (!viewer.isDestroyed()) viewer.destroy();
    },
  };
}
