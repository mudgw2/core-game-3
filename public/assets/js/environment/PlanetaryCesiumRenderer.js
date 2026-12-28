import {
  Cartesian3,
  CameraEventType,
  CustomHeightmapTerrainProvider,
  Matrix4,
  Color,
  Ellipsoid,
  Globe,
  Viewer
} from 'cesium';
import { CoreSurfaceImageryProvider } from './CoreSurfaceImageryProvider.js';
import cesiumWidgetsCss from 'cesium/Build/Cesium/Widgets/widgets.css?inline';

if (!document.getElementById('core-cesium-widget-styles')) {
  const style = document.createElement('style');
  style.id = 'core-cesium-widget-styles';
  style.textContent = cesiumWidgetsCss;
  document.head.append(style);
}

const DEFAULT_RADIUS_KM = 4000;

function readRadiusKm(worldData) {
  const world = worldData?.world ?? {};
  const candidates = [
    world.physical?.radius_km,
    world.radius_km,
    worldData?.geography?.planet?.radius_km,
    worldData?.terrain?.world?.radius_km
  ];

  for (const value of candidates) {
    const radius = Number(value);
    if (Number.isFinite(radius) && radius > 0) return radius;
  }

  return DEFAULT_RADIUS_KM;
}

export function createPlanetaryCesiumRenderer(host, worldData) {
  if (!host) throw new Error('Cesium renderer host element was not found.');

  host.replaceChildren();
  host.classList.add('cesium-render-host');

  const radiusKm = readRadiusKm(worldData);
  const radiusMeters = radiusKm * 1000;
  const ellipsoid = new Ellipsoid(radiusMeters, radiusMeters, radiusMeters);

  const viewer = new Viewer(host, {
    animation: false,
    baseLayer: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    infoBox: false,
    navigationHelpButton: false,
    sceneModePicker: false,
    selectionIndicator: false,
    timeline: false,
    fullscreenButton: false,
    scene3DOnly: true,
    globe: new Globe(ellipsoid),
    skyAtmosphere: false,
    skyBox: false,
    shouldAnimate: false
  });

  viewer.scene.backgroundColor = Color.fromCssColorString('#050b10');
  viewer.scene.globe.baseColor = Color.fromCssColorString('#273b42');
  viewer.scene.globe.enableLighting = false;
  viewer.scene.globe.showGroundAtmosphere = false;
  // Allow close inspection on this custom-radius globe. Terrain collision
  // can otherwise force the camera outward before the zoom limit is reached.
  viewer.scene.screenSpaceCameraController.enableCollisionDetection = false;
  viewer.scene.screenSpaceCameraController.minimumZoomDistance = 10;
  const cameraController = viewer.scene.screenSpaceCameraController;
  cameraController.maximumZoomDistance = radiusMeters * 80;

  // Define a complete, non-overlapping desktop control scheme instead of
  // inheriting Cesium's defaults (which assign right-drag to zoom).
  cameraController.enableRotate = true;
  cameraController.enableTranslate = true;
  cameraController.enableZoom = true;
  cameraController.enableTilt = true;
  // Keep tilt at or above the local horizon so middle-drag cannot rotate
  // the camera underneath the ellipsoid and lose the planet from view.
  cameraController.maximumTiltAngle = Math.PI / 2;
  cameraController.enableLook = false;
  cameraController.rotateEventTypes = CameraEventType.LEFT_DRAG;
  cameraController.translateEventTypes = CameraEventType.RIGHT_DRAG;
  cameraController.zoomEventTypes = CameraEventType.WHEEL;
  cameraController.tiltEventTypes = CameraEventType.MIDDLE_DRAG;
  cameraController.lookEventTypes = [];
  cameraController.inertiaTranslate = 0.0;
  cameraController.inertiaSpin = 0.0;
  cameraController.inertiaZoom = 0.0;

  // Place the camera on the ellipsoid's equator and aim inward along the local
  // geodetic down axis. This gives Cesium a valid surface-local frame for its
  // globe controller; the planet center itself is not a valid local-frame
  // origin for camera navigation.
  viewer.camera.lookAtTransform(Matrix4.IDENTITY);
  const frustum = viewer.camera.frustum;
  const verticalFov = frustum.fovy;
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * frustum.aspectRatio);
  const halfFov = Math.min(verticalFov, horizontalFov) / 2;
  const distance = 1.18 * radiusMeters / Math.sin(halfFov);
  viewer.camera.setView({
    destination: Cartesian3.fromDegrees(-90, 0, distance, ellipsoid),
    orientation: {
      heading: 0,
      pitch: -Math.PI / 2,
      roll: 0
    }
  });
  viewer.resize();
  viewer.scene.requestRender();

  const state = {
    engine: 'CesiumJS',
    status: 'initialized',
    radiusKm,
    worldId: worldData?.world?.id ?? null
  };

  const surface = new CoreSurfaceImageryProvider(worldData, ellipsoid);
  viewer.terrainProvider = new CustomHeightmapTerrainProvider({
    width: 65,
    height: 65,
    tilingScheme: surface.tilingScheme,
    callback(x, y, level) {
      if (level > 20) return undefined;
      const rect = surface.tilingScheme.tileXYToRectangle(x, y, level);
      const heights = new Float32Array(65 * 65);
      for (let j = 0; j < 65; j++) {
        const lat = rect.north - (rect.north - rect.south) * j / 64;
        for (let i = 0; i < 65; i++) {
          const lon = rect.west + (rect.east - rect.west) * i / 64;
          heights[j * 65 + i] = surface.heightMeters(lon, lat, radiusMeters);
        }
      }
      return heights;
    }
  });
  viewer.imageryLayers.addImageryProvider(surface);
  state.status = 'tiled-terrain-preview';

  return {
    viewer,
    getStatus: () => ({ ...state }),
    destroy() {
      if (!viewer.isDestroyed()) viewer.destroy();
      host.classList.remove('cesium-render-host');
    }
  };
}
