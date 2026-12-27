import {
  Cartesian3,
  BoundingSphere,
  HeadingPitchRange,
  Matrix4,
  Color,
  Ellipsoid,
  Globe,
  Math as CesiumMath,
  Viewer,
  SingleTileImageryProvider,
  Rectangle
} from 'cesium';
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

// Temporary surface visualization: deterministic, seamless spherical noise.
// No displacement or ocean geometry. CORE world identity seeds the field.
function makeSurface(worldData) {
  const world = worldData?.world ?? {};
  const key = String(world.seed ?? world.world_seed ?? world.id ?? 'core');
  let seed = 2166136261;
  for (const c of key) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  function hash(x, y, z) {
    let h = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function noise(x,y,z) {
    const ix=Math.floor(x), iy=Math.floor(y), iz=Math.floor(z);
    const smooth=t=>t*t*(3-2*t), mix=(a,b,t)=>a+(b-a)*t;
    const u=smooth(x-ix), v=smooth(y-iy), w=smooth(z-iz);
    const plane=k=>mix(mix(hash(ix,iy,k),hash(ix+1,iy,k),u),
      mix(hash(ix,iy+1,k),hash(ix+1,iy+1,k),u),v);
    return mix(plane(iz),plane(iz+1),w);
  }
  const canvas=document.createElement('canvas');
  const width=2048, height=1024;
  canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext('2d'), img=ctx.createImageData(width,height);
  for(let y=0;y<height;y++) {
    const lat=Math.PI*(0.5-(y+0.5)/height), cl=Math.cos(lat), sy=Math.sin(lat);
    for(let x=0;x<width;x++) {
      const lon=2*Math.PI*((x+0.5)/width-0.5);
      const sx=cl*Math.cos(lon), sz=cl*Math.sin(lon);
      let n=0, amp=0.55, f=2.2;
      for(let o=0;o<7;o++) { n+=amp*noise(sx*f+13,sy*f+7,sz*f+19); amp*=0.5; f*=2; }
      const polar=Math.abs(sy);
      let rgb;
      if(polar>0.94) rgb=[192,205,205];
      else if(n<0.49) rgb=[36,78,104];
      else if(n<0.51) rgb=[110,126,104];
      else if(n<0.61) rgb=polar>0.7?[91,112,92]:[76,115,72];
      else rgb=[139,128,99];
      const i=(y*width+x)*4;
      img.data.set([...rgb,255],i);
    }
  }
  ctx.putImageData(img,0,0);
  return canvas.toDataURL('image/png');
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
  viewer.scene.screenSpaceCameraController.minimumZoomDistance = Math.max(100, radiusMeters * 0.00005);
  viewer.scene.screenSpaceCameraController.maximumZoomDistance = radiusMeters * 80;

  // Fit the sphere to the narrower viewport dimension, with a margin.
  const frustum = viewer.camera.frustum;
  const verticalFov = frustum.fovy;
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * frustum.aspectRatio);
  const halfFov = Math.min(verticalFov, horizontalFov) / 2;
  const distance = 1.18 * radiusMeters / Math.sin(halfFov);
  viewer.camera.viewBoundingSphere(
    new BoundingSphere(Cartesian3.ZERO, radiusMeters),
    new HeadingPitchRange(0, CesiumMath.toRadians(-25), distance)
  );
  viewer.camera.lookAtTransform(Matrix4.IDENTITY);

  let disposed = false;
  const state = {
    engine: 'CesiumJS',
    status: 'initialized',
    radiusKm,
    worldId: worldData?.world?.id ?? null
  };

  SingleTileImageryProvider.fromUrl(makeSurface(worldData), { rectangle: Rectangle.MAX_VALUE })
    .then(provider => {
      if (disposed || viewer.isDestroyed()) return;
      viewer.imageryLayers.addImageryProvider(provider);
      state.status = 'surface-ready';
    }).catch(error => { if (!disposed) { state.status = 'surface-error'; console.error('CORE surface imagery:', error); } });

  return {
    viewer,
    getStatus: () => ({ ...state }),
    destroy() {
      disposed = true;
      if (!viewer.isDestroyed()) viewer.destroy();
      host.classList.remove('cesium-render-host');
    }
  };
}
