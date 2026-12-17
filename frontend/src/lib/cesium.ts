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
 * Bing aerial imagery with labels and OSM 3D buildings. Without one: EOX's Sentinel-2 cloudless 2016 satellite
 * mosaic (CC BY 4.0) over the Natural Earth II imagery bundled with CesiumJS (shown if EOX can't be reached), with
 * Esri's keyless light-grey street canvas fading in at city level, so routes read like a printed map.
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
  });
  const { scene, camera } = viewer;
  scene.backgroundColor = C.Color.TRANSPARENT;
  if (scene.sun) scene.sun.show = false;
  if (scene.moon) scene.moon.show = false;
  if (scene.skyAtmosphere) scene.skyAtmosphere.show = false; // its dark rim shows on a light page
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
        url: "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg",
        maximumLevel: 14,
        credit: new C.Credit(
          '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless 2016</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016), CC BY 4.0',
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
