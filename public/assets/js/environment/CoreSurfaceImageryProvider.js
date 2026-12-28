import { GeographicTilingScheme, Rectangle, Event } from 'cesium';

/**
 * Cesium adapter for CORE's authoritative spherical fractal terrain definition.
 * All samples are evaluated in 3D spherical coordinates, so tile edges and
 * changes in tile level evaluate the same deterministic world-space field.
 */
export class CoreSurfaceImageryProvider {
  constructor(data, ellipsoid) {
    const terrain = data.terrain ?? {};
    const parameters = terrain.generator?.parameters ?? {};
    if (!terrain.world?.terrain_seed || !parameters.algorithm) {
      throw new Error('CORE spherical terrain definition is missing.');
    }

    this.parameters = parameters;
    this.modifications = Array.isArray(terrain.modifications) ? terrain.modifications : [];
    this.radiusKm = Number(terrain.world.radius_km);
    this.tilingScheme = new GeographicTilingScheme({ ellipsoid });
    this.rectangle = Rectangle.MAX_VALUE;
    this.tileWidth = 256;
    this.tileHeight = 256;
    this.minimumLevel = 0;
    this.maximumLevel = 20;
    this.hasAlphaChannel = false;
    this.errorEvent = new Event();
    this.credit = undefined;
    this.proxy = undefined;

    // FNV-1a seed derived from CORE's SHA-256 terrain seed.
    this.seed = 2166136261;
    for (const character of String(terrain.world.terrain_seed)) {
      this.seed = Math.imul(this.seed ^ character.charCodeAt(0), 16777619) >>> 0;
    }
  }

  noise(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fade = t => t * t * (3 - 2 * t);
    const u = fade(x - ix), v = fade(y - iy), w = fade(z - iz);
    const hash = (a, b, c) => {
      let h = this.seed ^ Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 2147483647.5 - 1;
    };
    const mix = (a, b, t) => a + (b - a) * t;
    const plane = k => mix(
      mix(hash(ix, iy, k), hash(ix + 1, iy, k), u),
      mix(hash(ix, iy + 1, k), hash(ix + 1, iy + 1, k), u), v
    );
    return mix(plane(iz), plane(iz + 1), w);
  }

  spherePoint(lon, lat) {
    const cosLat = Math.cos(lat);
    return [cosLat * Math.cos(lon), Math.sin(lat), cosLat * Math.sin(lon)];
  }

  fractal(point, frequency, octaves = 4, persistence = 0.5) {
    let sum = 0, amplitude = 1, total = 0, scale = frequency;
    for (let octave = 0; octave < octaves; octave++) {
      sum += this.noise(point[0] * scale + 17, point[1] * scale + 31, point[2] * scale + 47) * amplitude;
      total += amplitude;
      scale *= 2;
      amplitude *= persistence;
    }
    return total ? sum / total : 0;
  }

  field(lon, lat) {
    const p = this.parameters;
    const point = this.spherePoint(lon, lat);
    const warpStrength = Number(p.domain_warp_strength ?? 0.22);
    const warp = [
      this.noise(point[0] * 3 + 101, point[1] * 3 + 103, point[2] * 3 + 107),
      this.noise(point[0] * 3 + 109, point[1] * 3 + 113, point[2] * 3 + 127),
      this.noise(point[0] * 3 + 131, point[1] * 3 + 137, point[2] * 3 + 139)
    ];
    const warped = point.map((value, index) => value + warp[index] * warpStrength);

    const continental = this.fractal(warped, Number(p.continental_frequency ?? 2.4), 4, 0.52);
    const regional = this.fractal(warped, Number(p.regional_frequency ?? 16), 4, 0.5);
    const mountainFrequency = Number(p.mountain_frequency ?? 7.5);
    const mountainSource = this.fractal(warped, mountainFrequency, 4, 0.48);
    const ridges = 1 - Math.abs(mountainSource);
    const detail = this.fractal(warped, Number(p.detail_frequency ?? 48), 7, 0.48);

    // Add geographically continuous local relief. The base frequency scales
    // with planetary radius so the same generator produces comparable
    // kilometer-scale terrain on small and large worlds.
    const localFrequency = Math.max(256, Math.min(2048, this.radiusKm * 0.25));
    const localDetail = this.fractal(warped, localFrequency, 4, 0.52);
    const localRidge = 1 - Math.abs(localDetail);

    const hydro = Math.max(0, Math.min(1, Number(p.hydrographics_fraction ?? 0.5)));
    const seaThreshold = (hydro - 0.5) * 1.35;
    const landSignal = continental * 0.72 + regional * 0.20 + detail * 0.08;
    const land = p.surface_water_allowed === false || landSignal > seaThreshold;

    const mountainThreshold = Number(p.mountain_threshold ?? 0.62);
    const hillThreshold = Number(p.hill_threshold ?? 0.14);
    let elevation;
    if (!land) {
      elevation = -Math.max(0.02, (seaThreshold - landSignal) * Number(p.ocean_depth_scale_km ?? 4));
    } else {
      const continentalLift = Math.max(0, landSignal - seaThreshold);
      const regionalRelief = Math.max(0, regional - hillThreshold);
      const mountainRelief = Math.max(0, ridges - (1 - mountainThreshold)) * Math.max(0, mountainSource);
      const relief = continentalLift * 0.32 + regionalRelief * 0.30 + mountainRelief * 0.55 + Math.abs(detail) * 0.035;
      const macroElevation = relief * Number(p.elevation_scale_km ?? 12) * Number(p.relief_exaggeration ?? 2.5) * 0.20;
      const localReliefKm = Math.max(0.05, Number(p.elevation_scale_km ?? 12) * 0.025);
      const localElevation = (localDetail * 0.55 + localRidge * 0.18) * localReliefKm;
      elevation = Math.max(0.015, macroElevation + localElevation);
    }

    for (const feature of this.modifications) {
      const featureLat = Number(feature.latitude) * Math.PI / 180;
      const featureLon = Number(feature.longitude) * Math.PI / 180;
      const deltaLon = Math.atan2(Math.sin(lon - featureLon), Math.cos(lon - featureLon));
      const a = Math.sin((lat - featureLat) / 2) ** 2
        + Math.cos(lat) * Math.cos(featureLat) * Math.sin(deltaLon / 2) ** 2;
      const distanceKm = 2 * this.radiusKm * Math.asin(Math.min(1, Math.sqrt(a)));
      const radiusKm = Math.max(0.01, Number(feature.radius_km ?? 1));
      if (distanceKm > radiusKm * 3) continue;
      const influence = Math.exp(-((distanceKm / radiusKm) ** 2) * 2.5);
      const height = Number(feature.height_km ?? 0);
      const depth = Number(feature.depth_km ?? 0);
      if (feature.type === 'meteor_crater') {
        const rim = Math.exp(-(((distanceKm - radiusKm * 0.78) / (radiusKm * 0.16)) ** 2));
        elevation += rim * height - influence * depth;
      } else {
        elevation += influence * height;
      }
    }

    return { land, elevationKm: elevation, continental, regional, detail, localDetail };
  }

  heightMeters(lon, lat) {
    return this.field(lon, lat).elevationKm * 1000;
  }

  sample(lon, lat) {
    const { land, elevationKm, regional, localDetail } = this.field(lon, lat);
    if (!land) return [35, 77, 104];
    let base;
    if (elevationKm > 3.0) base = [139, 132, 121];
    else if (elevationKm > 1.2) base = [132, 119, 88];
    else if (elevationKm > 0.35) base = [112, 119, 76];
    else if (regional > 0.18) base = [91, 119, 72];
    else base = [76, 113, 74];

    // Subtle deterministic surface variation keeps close-range imagery from
    // becoming a single flat color while remaining continuous across tiles.
    const shade = 1 + localDetail * 0.16;
    return base.map(channel => Math.max(0, Math.min(255, Math.round(channel * shade))));
  }

  requestImage(x, y, level) {
    const rect = this.tilingScheme.tileXYToRectangle(x, y, level);
    const canvas = document.createElement('canvas');
    canvas.width = this.tileWidth;
    canvas.height = this.tileHeight;
    const context = canvas.getContext('2d');
    const image = context.createImageData(canvas.width, canvas.height);
    const width = rect.east - rect.west;
    const height = rect.north - rect.south;

    for (let row = 0; row < canvas.height; row++) {
      const lat = rect.north - (row + 0.5) / canvas.height * height;
      for (let column = 0; column < canvas.width; column++) {
        const lon = rect.west + (column + 0.5) / canvas.width * width;
        const color = this.sample(lon, lat);
        const offset = (row * canvas.width + column) * 4;
        image.data[offset] = color[0];
        image.data[offset + 1] = color[1];
        image.data[offset + 2] = color[2];
        image.data[offset + 3] = 255;
      }
    }

    context.putImageData(image, 0, 0);
    return Promise.resolve(canvas);
  }

  getTileCredits() { return undefined; }
  pickFeatures() { return undefined; }
}
