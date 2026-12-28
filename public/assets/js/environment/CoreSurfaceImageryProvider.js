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
      this.noise(point[0] * 2.7 + 101, point[1] * 2.7 + 103, point[2] * 2.7 + 107),
      this.noise(point[0] * 2.7 + 109, point[1] * 2.7 + 113, point[2] * 2.7 + 127),
      this.noise(point[0] * 2.7 + 131, point[1] * 2.7 + 137, point[2] * 2.7 + 139)
    ];
    const warped = point.map((value, index) => value + warp[index] * warpStrength);

    // Broad continental plates, then regional terrain systems. These fields
    // are spherical and deterministic, so the orbital globe and surface view
    // sample exactly the same geography.
    const continentalA = this.fractal(warped, Number(p.continental_frequency ?? 2.4), 5, 0.53);
    const continentalB = this.fractal(warped, Number(p.continental_frequency ?? 2.4) * 2.15, 3, 0.5);
    const continental = continentalA * 0.78 + continentalB * 0.22;
    const regional = this.fractal(warped, Number(p.regional_frequency ?? 16), 5, 0.52);
    const mountainSource = this.fractal(warped, Number(p.mountain_frequency ?? 7.5), 5, 0.5);
    const ridgeSignal = 1 - Math.abs(mountainSource);
    const detail = this.fractal(warped, Number(p.detail_frequency ?? 48), 6, 0.48);
    const fine = this.fractal(warped, Math.max(96, Number(p.detail_frequency ?? 48) * 2.5), 3, 0.5);

    const hydro = Math.max(0, Math.min(1, Number(p.hydrographics_fraction ?? 0.5)));
    const seaThreshold = (hydro - 0.5) * 1.15;
    const landSignal = continental * 0.84 + regional * 0.12 + detail * 0.04;
    const waterAllowed = p.surface_water_allowed !== false;
    const land = !waterAllowed || landSignal > seaThreshold;
    const elevationScale = Number(p.elevation_scale_km ?? 12);
    const oceanDepth = Number(p.ocean_depth_scale_km ?? 4);

    let elevation;
    let terrainClass;
    if (!land) {
      const basin = Math.max(0, seaThreshold - landSignal);
      const shelf = Math.max(0, 1 - basin * 7);
      elevation = -(0.08 + basin * oceanDepth * 1.8 + shelf * 0.10);
      terrainClass = 'ocean';
    } else {
      const continentalLift = Math.max(0, landSignal - seaThreshold);
      const upland = Math.max(0, regional - 0.04);
      const mountainMask = Math.max(0, ridgeSignal - 0.30) / 0.70;
      const mountainCore = Math.pow(mountainMask, 2.15) * Math.max(0, mountainSource * 1.25 + 0.15);
      const foothills = Math.max(0, ridgeSignal - 0.48) * Math.max(0, regional + 0.2);
      const broadRelief = continentalLift * 0.55 + upland * 0.42;
      const mountainRelief = mountainCore * 0.95 + foothills * 0.22;
      const erosion = Math.abs(detail) * 0.055 + Math.abs(fine) * 0.018;
      elevation = Math.max(0.012,
        (broadRelief + mountainRelief + erosion) *
        elevationScale * Number(p.relief_exaggeration ?? 2.5) * 0.36
      );
      // Carve broad valleys into the highlands while retaining continuous
      // height values at every coordinate.
      elevation -= Math.max(0, 0.18 - Math.abs(regional - 0.02)) * elevationScale * 0.08;
      elevation = Math.max(0.008, elevation);
      terrainClass = mountainRelief > 0.22 ? 'mountain'
        : elevation > elevationScale * 0.16 ? 'upland' : 'lowland';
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

    return { land, elevationKm: elevation, continental, regional, detail, fine, mountainSource, terrainClass };
  }
  heightMeters(lon, lat) {
    return this.field(lon, lat).elevationKm * 1000;
  }

  sample(lon, lat) {
    const field = this.field(lon, lat);
    const { land, elevationKm, regional, detail, fine, terrainClass } = field;
    if (!land) {
      const depth = Math.min(1, Math.max(0, -elevationKm / 12));
      const shelf = Math.max(0, 1 - depth * 3);
      return [
        Math.round(18 + shelf * 18),
        Math.round(43 + shelf * 42),
        Math.round(76 + shelf * 54)
      ];
    }

    let base;
    if (terrainClass === 'mountain' || elevationKm > 4.2) base = [126, 119, 108];
    else if (elevationKm > 2.2) base = [139, 130, 105];
    else if (elevationKm > 0.9) base = [119, 126, 82];
    else if (regional < -0.12) base = [151, 139, 99];
    else if (regional > 0.20) base = [82, 116, 65];
    else base = [103, 132, 76];

    // Stable moisture/rock variation; the renderer adds lighting and slope
    // shading without inventing a second, disconnected terrain texture.
    const variation = 1 + detail * 0.13 + fine * 0.045;
    return base.map(channel => Math.max(0, Math.min(255, Math.round(channel * variation))));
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
