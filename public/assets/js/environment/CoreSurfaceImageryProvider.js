import { GeographicTilingScheme, Rectangle, Event } from 'cesium';

/**
 * Shared spherical terrain field for orbital imagery, orbital elevation and
 * local surface exploration. The local hex atlas supplies authored regional
 * geography; deterministic planetary fields supply the global continuation.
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
    this.climate = data.climate?.parameters ?? {};
    this.atmosphere = this.climate.atmosphere_model ?? data.environment?.atmosphere_model ?? {};
    this.atmosphereStrength = Number(this.atmosphere.scattering_strength ?? 0);
    this.atmosphereTint = this.atmosphere.composition?.visual_tint_rgb ?? [0.62, 0.78, 1.0];
    this.cloudModel = this.climate.cloud_model ?? {};
    this.cloudCoverage = Number(this.cloudModel.coverage_fraction ?? 0);
    this.ordinaryVegetationAllowed = Boolean(this.climate.ordinary_vegetation_allowed ?? data.environment?.ordinary_vegetation_allowed);
    this.meanTemperature = Number(this.climate.mean_surface_temperature_c ?? 12);
    this.equatorPoleDrop = Number(this.climate.equator_to_pole_temperature_drop_c ?? 28);
    this.lapseRate = Number(this.climate.elevation_lapse_rate_c_per_km ?? 6.5);

    const map = data.geography?.map ?? {};
    this.hexScaleKm = Number(map.hex_scale_km ?? 50);
    this.hexColumns = Number(map.columns ?? 0);
    this.hexRows = Number(map.rows ?? 0);
    this.anchorLat = Number(map.geographic_anchor?.latitude ?? 0) * Math.PI / 180;
    this.anchorLon = Number(map.geographic_anchor?.longitude ?? 0) * Math.PI / 180;
    this.hexes = new Map();
    for (const hex of (Array.isArray(map.hexes) ? map.hexes : [])) {
      this.hexes.set(Number(hex.q) + ':' + Number(hex.r), hex);
    }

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
    const c = Math.cos(lat);
    return [c * Math.cos(lon), Math.sin(lat), c * Math.sin(lon)];
  }

  fractal(point, frequency, octaves = 4, persistence = 0.5, offset = 0) {
    let sum = 0, amplitude = 1, total = 0, scale = frequency;
    for (let octave = 0; octave < octaves; octave++) {
      sum += this.noise(point[0] * scale + 17 + offset, point[1] * scale + 31 + offset, point[2] * scale + 47 + offset) * amplitude;
      total += amplitude;
      scale *= 2;
      amplitude *= persistence;
    }
    return total ? sum / total : 0;
  }

  regionalHex(lon, lat) {
    if (!this.hexes.size || !(this.hexScaleKm > 0)) return null;
    const deltaLon = Math.atan2(Math.sin(lon - this.anchorLon), Math.cos(lon - this.anchorLon));
    const x = deltaLon * Math.cos(this.anchorLat) * this.radiusKm;
    const z = (lat - this.anchorLat) * this.radiusKm;
    const rf = z / (this.hexScaleKm * Math.sqrt(3) / 2) + (this.hexRows - 1) / 2;
    const qf = x / this.hexScaleKm - (rf - (this.hexRows - 1) / 2) / 2 + (this.hexColumns - 1) / 2;
    // Axial-to-cube rounding chooses one stable hex without expensive
    // nearest-neighbour scans over the complete authored atlas.
    let cx = qf, cz = rf, cy = -cx - cz;
    let rx = Math.round(cx), ry = Math.round(cy), rz = Math.round(cz);
    const dx = Math.abs(rx - cx), dy = Math.abs(ry - cy), dz = Math.abs(rz - cz);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    return this.hexes.get(rx + ':' + rz) ?? null;
  }

  field(lon, lat) {
    const p = this.parameters;
    const point = this.spherePoint(lon, lat);
    const warpStrength = Number(p.domain_warp_strength ?? 0.34);
    const warp = [
      this.noise(point[0] * 2.7 + 101, point[1] * 2.7 + 103, point[2] * 2.7 + 107),
      this.noise(point[0] * 2.7 + 109, point[1] * 2.7 + 113, point[2] * 2.7 + 127),
      this.noise(point[0] * 2.7 + 131, point[1] * 2.7 + 137, point[2] * 2.7 + 139)
    ];
    const warped = point.map((value, index) => value + warp[index] * warpStrength);
    const continentalFrequency = Number(p.continental_frequency ?? 3.2);
    const continental = this.fractal(warped, continentalFrequency, 6, 0.53)
      * 0.82 + this.fractal(warped, continentalFrequency * 2.1, 4, 0.5, 19) * 0.18;
    const regional = this.fractal(warped, Number(p.regional_frequency ?? 13), 6, 0.52, 37);
    const tectonic = this.fractal(warped, Number(p.tectonic_frequency ?? 5.4), 4, 0.56, 73);
    const mountainNoise = this.fractal(warped, Number(p.mountain_frequency ?? 21), 6, 0.5, 113);
    const ridges = 1 - Math.abs(mountainNoise);
    const erosion = this.fractal(warped, Number(p.erosion_frequency ?? 38), 5, 0.48, 157);
    const detail = this.fractal(warped, Number(p.detail_frequency ?? 64), 6, 0.47, 211);
    const moistureNoise = this.fractal(warped, 8.5, 5, 0.55, 269);

    const hydro = THREE_SAFE_CLAMP(Number(p.hydrographics_fraction ?? 0.5), 0, 1);
    const waterAllowed = p.surface_water_allowed !== false;
    const seaThreshold = (hydro - 0.5) * 1.15;
    const landSignal = continental * 0.84 + regional * 0.12 + detail * 0.04;
    let land = !waterAllowed || landSignal > seaThreshold;
    let terrainClass = 'lowland';
    let elevationKm;
    const elevationScale = Number(p.elevation_scale_km ?? 12);
    const oceanDepth = Number(p.ocean_depth_scale_km ?? 4);
    const mountainBelt = Math.pow(THREE_SAFE_CLAMP((ridges - 0.34) / 0.66, 0, 1), 2.1)
      * THREE_SAFE_CLAMP(0.48 + tectonic * 0.85, 0, 1);
    const uplift = Math.max(0, continental - seaThreshold) * 0.58
      + Math.max(0, regional - 0.02) * 0.28
      + Math.max(0, tectonic - 0.05) * 0.10;
    const hex = this.regionalHex(lon, lat);

    if (hex) {
      land = !hex.water;
      terrainClass = hex.terrain === 'mountains' ? 'mountain'
        : hex.terrain === 'hills' ? 'upland'
        : hex.terrain === 'water' ? 'ocean' : 'lowland';
      if (!land) {
        elevationKm = -0.12 - Math.max(0, -continental) * oceanDepth * 0.35;
      } else {
        const authored = Number(hex.elevation_index ?? 0.1);
        const base = hex.terrain === 'mountains' ? 0.8 + authored * 2.0
          : hex.terrain === 'hills' ? 0.18 + authored * 0.9 : 0.025 + authored * 0.28;
        elevationKm = base * elevationScale * 0.32
          + mountainBelt * elevationScale * (hex.terrain === 'mountains' ? 0.75 : 0.18)
          + Math.abs(erosion) * elevationScale * 0.035;
      }
    } else if (!land) {
      const basin = Math.max(0, seaThreshold - landSignal);
      const shelf = Math.max(0, 1 - basin * 5);
      elevationKm = -(0.08 + basin * oceanDepth * 1.75 + shelf * oceanDepth * Number(p.coastal_shelf_fraction ?? 0.16));
      terrainClass = 'ocean';
    } else {
      const continentalLift = Math.max(0, landSignal - seaThreshold);
      const ridgeRelief = mountainBelt * (0.55 + Math.max(0, tectonic) * 0.9);
      const foothills = Math.max(0, ridges - 0.47) * Math.max(0, regional + 0.22);
      const valleyCut = Math.max(0, 0.12 - Math.abs(erosion)) * 0.22;
      elevationKm = Math.max(0.008, (
        continentalLift * 0.52 + Math.max(0, regional - 0.02) * 0.42
        + ridgeRelief + foothills * 0.18 + Math.abs(detail) * 0.035 - valleyCut
      ) * elevationScale * Number(p.relief_exaggeration ?? 2.5) * 0.34);
      terrainClass = ridgeRelief > 0.18 ? 'mountain'
        : elevationKm > elevationScale * 0.15 ? 'upland' : 'lowland';
    }

    for (const feature of this.modifications) {
      const featureLat = Number(feature.latitude) * Math.PI / 180;
      const featureLon = Number(feature.longitude) * Math.PI / 180;
      const deltaLon = Math.atan2(Math.sin(lon - featureLon), Math.cos(lon - featureLon));
      const a = Math.sin((lat - featureLat) / 2) ** 2
        + Math.cos(lat) * Math.cos(featureLat) * Math.sin(deltaLon / 2) ** 2;
      const distanceKm = 2 * this.radiusKm * Math.asin(Math.min(1, Math.sqrt(a)));
      const featureRadius = Math.max(0.01, Number(feature.radius_km ?? 1));
      if (distanceKm > featureRadius * 3) continue;
      const influence = Math.exp(-((distanceKm / featureRadius) ** 2) * 2.5);
      const height = Number(feature.height_km ?? 0);
      const depth = Number(feature.depth_km ?? 0);
      if (feature.type === 'meteor_crater') {
        const rim = Math.exp(-(((distanceKm - featureRadius * 0.78) / (featureRadius * 0.16)) ** 2));
        elevationKm += rim * height - influence * depth;
      } else elevationKm += influence * height;
    }

    const temperature = this.meanTemperature
      - Math.abs(lat) * this.equatorPoleDrop
      - Math.max(0, elevationKm) * this.lapseRate;
    const moisture = THREE_SAFE_CLAMP(hydro * 0.46 + moistureNoise * 0.32
      + (1 - Math.abs(lat) / (Math.PI / 2)) * 0.12, 0, 1);
    return { land, elevationKm, continental, regional, tectonic, mountainBelt, erosion, detail, temperature, moisture, terrainClass, hex };
  }

  heightMeters(lon, lat) {
    return this.field(lon, lat).elevationKm * 1000;
  }

  renderSample(lon, lat) {
    const field = this.field(lon, lat);
    return { heightMeters: field.elevationKm * 1000, color: this.colorFromField(field) };
  }

  heightMeters(lon, lat) {
    return this.field(lon, lat).elevationKm * 1000;
  }

  colorFromField(f) {
    if (!f.land) {
      const depth = Math.min(1, Math.max(0, -f.elevationKm / 12));
      const shelf = Math.max(0, 1 - depth * 3);
      return [Math.round(13 + shelf * 20), Math.round(35 + shelf * 43), Math.round(65 + shelf * 60)];
    }
    const { temperature: temp, moisture, elevationKm: h } = f;
    let base;
    if (temp < -18 || h > 5.5) base = [207, 211, 207];
    else if (temp < -5 || h > 3.8) base = [151, 151, 143];
    else if (!this.ordinaryVegetationAllowed) base = moisture < 0.25 ? [151, 119, 83] : [132, 119, 99];
    else if (moisture < 0.16) base = [178, 151, 105];
    else if (moisture < 0.30) base = [164, 148, 105];
    else if (temp > 22 && moisture > 0.58) base = [48, 104, 57];
    else if (moisture > 0.64) base = [65, 112, 69];
    else if (moisture > 0.38) base = [104, 133, 77];
    else base = [151, 139, 103];
    const rockExposure = THREE_SAFE_CLAMP((h - 1.4) / 5.5 + f.mountainBelt * 0.45, 0, 0.78);
    const variation = 1 + f.detail * 0.11 + f.erosion * 0.07;
    const tint = this.atmosphereTint;
    return base.map((channel, index) => {
      const earth = channel * variation;
      const atmosphereBias = 0.94 + Number(tint[index] ?? 0.7) * 0.08;
      const rock = [132, 125, 113][index];
      return Math.max(0, Math.min(255, Math.round((earth * (1 - rockExposure) + rock * rockExposure) * atmosphereBias)));
    });
  }

  sample(lon, lat) {
    return this.colorFromField(this.field(lon, lat));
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

function THREE_SAFE_CLAMP(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
