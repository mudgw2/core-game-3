import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { GrassSystem } from './GrassSystem.js';
import { PlanetaryResourceGenerator } from './PlanetaryResourceGenerator.js';

/**
 * CORE terrain v3: deterministic, domain-warped fractal terrain.
 *
 * The server owns generation identity and UWP interpretation. This renderer
 * consumes the authoritative terrain_seed and the server's resolved parameter
 * set; it never substitutes a browser-generated seed or UWP profile.
 *
 * Frequency units are cycles per 10 km of local surface distance. Elevations
 * are metres. Chunk vertices are sampled in absolute world coordinates so
 * shared edges are identical.
 */
export class SphericalTerrainGenerator {
  constructor(scene, chunkCache = null) {
    this.scene = scene;
    this.chunkCache = chunkCache;
    this.cachePlanetId = null;
    this.cacheVariant = null;
    this.cacheGeneration = 0;
    this.cacheLoadsInFlight = new Set();
    this.cacheReadyChunks = new Map();
    this.maxConcurrentCacheReads = 4;
    this.mesh = null;
    this.environmentGroup = null;
    this.terrainGeometry = null;
    this.terrainMaterial = null;
    this.waterMaterial = null;
    this.waterMeshes = new Set();
    this.debugNoNearWaterMesh = false;
    this.debugNoLodWaterMesh = false;
    this.grass = null;
    this.resourceGenerator = new PlanetaryResourceGenerator();
    this.resourceProfile = null;
    this.referenceGroup = null;
    this.metrics = null;
    this.chunks = new Map();
    this.chunkWidth = 1200;
    this.chunkRadius = 3;
    this.segments = 108;
    this.seed = 0;
    this.seedText = '';
    this.parameters = null;
    this.sampleHeight = () => 0;
    this.groundHeightAt = () => 0;
    this.planetRadiusMetres = 4000000;
    this.lodGroups = [];
    this.lodCenterX = null;
    this.lodCenterZ = null;
    this.wireframe = false;
    this.lastStreamBuildMs = 0;
    this.lastStreamChunksCreated = 0;
    this.lastStreamChunksRemoved = 0;
    this.maxStreamBuildMs = 0;
    this.lastStreamTimestamp = 0;
    this.pendingStreamTasks = 0;
    this.pendingChunkKeys = [];
    this.pendingRemovalKeys = [];
    this.requiredChunkKeys = new Set();
    this.coverageChunks = new Map();
    this.pendingDistantCenter = null;
    this.pendingDistantRings = [];
    this.pendingDistantPreviousGroups = [];
  }

  hash(text) {
    let value = 2166136261;
    for (let i = 0; i < String(text).length; i++) {
      value = Math.imul(value ^ String(text).charCodeAt(i), 16777619);
    }
    return value >>> 0;
  }

  lattice(ix, iz, salt = 0) {
    let value = this.seed ^ Math.imul(ix, 0x1f123bb5) ^ Math.imul(iz, 0x5f356495) ^ salt;
    value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
    value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
    value ^= value >>> 16;
    return (value >>> 0) / 2147483647.5 - 1;
  }

  smooth(t) { return t * t * (3 - 2 * t); }

  noise(x, z, salt = 0) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = this.smooth(x - ix), fz = this.smooth(z - iz);
    const a = THREE.MathUtils.lerp(this.lattice(ix, iz, salt), this.lattice(ix + 1, iz, salt), fx);
    const b = THREE.MathUtils.lerp(this.lattice(ix, iz + 1, salt), this.lattice(ix + 1, iz + 1, salt), fx);
    return THREE.MathUtils.lerp(a, b, fz);
  }

  getTerrainPalette() {
    if (!this.terrainPalette) {
      this.terrainPalette = {
        deepSeabed: new THREE.Color(0x263a43),
        shallowSeabed: new THREE.Color(0xa9a58b),
        sand: new THREE.Color(0xc8b487),
        grass: new THREE.Color(0x718b50),
        lowland: new THREE.Color(0x687b45),
        upland: new THREE.Color(0x8b8760),
        rock: new THREE.Color(0xc0bcae)
      };
    }
    return this.terrainPalette;
  }

  getBiomePalette() {
    if (!this.biomePalette) {
      this.biomePalette = {
        barren: new THREE.Color(0xa6a49b),
        desert: new THREE.Color(0xd2a45f),
        scrubland: new THREE.Color(0x9a9b62),
        grassland: new THREE.Color(0x668b4c),
        woodland: new THREE.Color(0x315f3b),
        wetland: new THREE.Color(0x477b70),
        tundra: new THREE.Color(0x9eabb0),
        ice: new THREE.Color(0xc4e1e8),
        alpine: new THREE.Color(0xb4b1a7)
      };
    }
    return this.biomePalette;
  }

  sampleSurfaceTemperature(x, z, elevation = 0) {
    const climate = this.climateParameters ?? {};
    const meanTemperature = Number(climate.mean_surface_temperature_c ?? 12);
    const lapseRate = Number(climate.elevation_lapse_rate_c_per_km ?? 6.5);
    return meanTemperature + this.noise(x / 78000, z / 78000, 0x4a91) * 17
      - Math.max(0, elevation) / 1000 * lapseRate;
  }

  sampleMoistureComponents(x, z) {
    const moistureNoise = this.noise(x / 26000, z / 26000, 0x6d2b);
    const meanTemperature = Number(this.climateParameters?.mean_surface_temperature_c ?? 12);
    const heatDrying = THREE.MathUtils.clamp((meanTemperature - 20) / 100, 0, 0.45);
    const before = THREE.MathUtils.clamp(
      (0.5 + moistureNoise * 0.34) * (0.35 + this.parameters.hydro * 0.9), 0, 1
    );
    const after = THREE.MathUtils.clamp(
      (0.5 + moistureNoise * 0.34) * (0.35 + this.parameters.hydro * 0.9) * (1 - heatDrying), 0, 1
    );
    return { before, after, heatDrying };
  }

  sampleMoisture(x, z) {
    return this.sampleMoistureComponents(x, z).after;
  }

  sampleBiome(x, z, elevation) {
    if (elevation < 0) return 'ocean';
    if (elevation < 3) return 'coastal';
    const p = this.parameters;
    // Airless and very thin-atmosphere worlds cannot support ordinary surface
    // vegetation. Keep their geology visible instead of assigning green biomes.
    if (p.atmosphere <= 3) return 'barren';
    const moisture = this.sampleMoisture(x, z);
    const temperature = this.sampleSurfaceTemperature(x, z, elevation);
    if (elevation > p.hillHeightMetres + p.mountainHeightMetres * 0.48) return 'alpine';
    if (temperature <= -12) return 'ice';
    if (temperature <= 1) return 'tundra';
    if (moisture < 0.22) return 'desert';
    if (moisture < 0.40) return 'scrubland';
    if (moisture > 0.78) return 'wetland';
    if (p.atmosphere >= 4 && p.atmosphere <= 9 && moisture > 0.57) return 'woodland';
    return 'grassland';
  }

  sampleBiomeColor(target, worldX, worldZ, elevation) {
    const palette = this.getBiomePalette();
    const temperature = this.sampleSurfaceTemperature(worldX, worldZ, elevation);
    const moisture = this.sampleMoisture(worldX, worldZ);
    const atmosphere = this.parameters.atmosphere;
    const vegetationAllowed = atmosphere >= 4 && atmosphere <= 9 && this.parameters.hydro > 0;

    // Blend climate zones over broad bands. This avoids hard biome borders
    // while keeping every sample deterministic from the authoritative seed.
    if (vegetationAllowed) {
      target.copy(palette.desert);
      target.lerp(palette.scrubland, THREE.MathUtils.smoothstep(moisture, 0.16, 0.36));
      target.lerp(palette.grassland, THREE.MathUtils.smoothstep(moisture, 0.34, 0.56));
      target.lerp(palette.woodland, THREE.MathUtils.smoothstep(moisture, 0.54, 0.76));
      target.lerp(palette.wetland, THREE.MathUtils.smoothstep(moisture, 0.74, 0.94));
    } else {
      // Worlds without a supported ordinary-vegetation profile remain
      // mineral: moisture changes soil/salt tones, never generic green cover.
      const code = atmosphere;
      const mineralNoise = this.noise(worldX / 18000, worldZ / 18000, 0x71a9);
      const strataNoise = this.noise(worldX / 5200, worldZ / 5200, 0x29d3);
      // Mineral worlds get distinct seeded geological palettes rather than a
      // single grey-brown fallback. These are surface lithologies, not biomes.
      // Atmosphere classes now select visibly different surface lithologies.
      // UWP atmosphere is not a chemistry measurement, so these are explicit
      // rendering families rather than claims about actual mineral composition.
      const mineralFamilies = {
        0:  [0x858b91, 0x4e5965], // airless: exposed grey regolith
        1:  [0x9b8b72, 0x6e6658],
        2:  [0x987c68, 0x69544f], // very thin tainted: dusty oxidized rock
        3:  [0xa69a82, 0x727d80],
        4:  [0x987c68, 0x69544f],
        5:  [0xa99b79, 0x6d8585],
        6:  [0x8d9674, 0x586d57],
        7:  [0x9b906b, 0x66745d],
        8:  [0x8b887d, 0x596a70],
        9:  [0x887f61, 0x536b69], // dense tainted: muted ochre / blue-grey strata
        10: [0xb39a48, 0x786c37], // exotic: sulphur / amber mineral
        11: [0xa45b43, 0x633b36], // corrosive: iron oxide / dark red strata
        12: [0x78658f, 0x453d68], // insidious: violet / indigo mineral
        13: [0x8b9b9d, 0x4f686f],
        14: [0xa08b75, 0x6e6258],
        15: [0x918c9c, 0x5d596f]
      };
      const family = mineralFamilies[code] ?? mineralFamilies[15];
      const mineralBase = new THREE.Color(family[0]);
      const mineralAccent = new THREE.Color(family[1]);
      target.copy(mineralBase).lerp(mineralAccent, THREE.MathUtils.smoothstep(mineralNoise, -0.45, 0.65) * 0.72);
      target.lerp(palette.desert, THREE.MathUtils.smoothstep(moisture, 0.12, 0.42) * 0.24);
      target.offsetHSL(strataNoise * 0.025, 0, strataNoise * 0.045);
    }

    const coldBlend = THREE.MathUtils.smoothstep(-temperature, 0, 14);
    const iceBlend = THREE.MathUtils.smoothstep(-temperature, 12, 24);
    target.lerp(palette.tundra, coldBlend * (1 - iceBlend));
    target.lerp(palette.ice, iceBlend);
    return target;
  }

  setTerrainColor(elevation, target, palette = this.getTerrainPalette(), worldX = 0, worldZ = 0) {
    const depth = this.parameters.oceanDepthMetres;
    if (elevation < 0) {
      const depthBlend = THREE.MathUtils.smoothstep(-elevation, 0, depth);
      target.copy(palette.shallowSeabed).lerp(palette.deepSeabed, depthBlend);
      return;
    }

    const atmosphere = this.parameters.atmosphere;
    const temperature = this.sampleSurfaceTemperature(worldX, worldZ, elevation);
    const moisture = this.sampleMoisture(worldX, worldZ);
    const vegetationAllowed = atmosphere >= 4 && atmosphere <= 9 && this.parameters.hydro > 0;

    if (elevation < 3) {
      if (atmosphere <= 3) {
        target.copy(this.getBiomePalette().barren).lerp(palette.rock, 0.28);
      } else if (temperature < -4) {
        const iceBlend = THREE.MathUtils.smoothstep(-temperature, 4, 18);
        target.copy(palette.sand).lerp(this.getBiomePalette().ice, iceBlend * 0.88);
      } else {
        // Only worlds eligible for ordinary vegetation receive a green coast.
        const greenBlend = vegetationAllowed
          ? THREE.MathUtils.smoothstep(elevation, 0.8, 3) * THREE.MathUtils.smoothstep(moisture, 0.42, 0.68)
          : 0;
        target.copy(palette.sand).lerp(palette.grass, greenBlend);
      }
      return;
    }

    this.sampleBiomeColor(target, worldX, worldZ, elevation);
    const hillHeight = this.parameters.hillHeightMetres;
    const mountainHeight = this.parameters.mountainHeightMetres;
    if (elevation > hillHeight) {
      const exposedRock = THREE.MathUtils.smoothstep(
        elevation, hillHeight, hillHeight + mountainHeight * 0.58
      ) * 0.72;
      target.lerp(palette.rock, exposedRock);
    }
  }

  getResourceProfile() {
    return this.resourceProfile;
  }

  sampleResourceDistribution(resourceId, xMetres, zMetres) {
    return this.resourceGenerator?.sample(resourceId, xMetres, zMetres) ?? 0;
  }

  surfaceHeightAt(x, z) {
    const radius = this.planetRadiusMetres;
    const distanceSquared = x * x + z * z;
    // Local tangent-plane approximation to a sphere. It is negligible close
    // to the player and naturally lowers distant terrain toward the horizon.
    return this.sampleHeight(x, z) - distanceSquared / (2 * radius);
  }

  disposeDistantRings() {
    for (const group of this.lodGroups) {
      this.environmentGroup?.remove(group);
      group.traverse(object => object.geometry?.dispose());
    }
    this.lodGroups = [];
    this.lodCenterX = this.lodCenterZ = null;
  }

  createDistantRing(centerX, centerZ, innerExtent, outerExtent, segments, name) {
    const width = outerExtent * 2;
    const step = width / segments;
    const count = (segments + 1) * (segments + 1);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const indices = [];
    const palette = this.getTerrainPalette();
    const hazeColor = new THREE.Color(0xaec7d2);
    const color = new THREE.Color();
    const half = outerExtent;
    const grid = Array.from({ length: segments + 1 }, () => new Array(segments + 1));
    for (let row = 0; row <= segments; row++) {
      const localZ = -half + row * step;
      const worldZ = centerZ + localZ;
      for (let col = 0; col <= segments; col++) {
        const localX = -half + col * step;
        const worldX = centerX + localX;
        const index = row * (segments + 1) + col;
        const rawHeight = this.sampleHeight(worldX, worldZ);
        const curvature = (worldX * worldX + worldZ * worldZ) / (2 * this.planetRadiusMetres);
        positions[index * 3] = localX;
        positions[index * 3 + 1] = rawHeight - curvature;
        positions[index * 3 + 2] = localZ;
        this.setTerrainColor(rawHeight, color, palette, worldX, worldZ);
        color.lerp(hazeColor, THREE.MathUtils.smoothstep(Math.hypot(localX, localZ), 18000, 160000) * 0.82);
        colors[index * 3] = color.r;
        colors[index * 3 + 1] = color.g;
        colors[index * 3 + 2] = color.b;
        grid[row][col] = { x: localX, z: localZ, height: rawHeight };
      }
    }
    const group = new THREE.Group();
    group.name = name;
    // Keep the replacement set hidden until all rings are ready.
    group.visible = !this.pendingDistantCenter;
    group.position.set(centerX, 0, centerZ);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    for (let row = 0; row < segments; row++) {
      const localZ = -half + (row + 0.5) * step;
      for (let col = 0; col < segments; col++) {
        const localX = -half + (col + 0.5) * step;
        if (Math.abs(localX) < innerExtent && Math.abs(localZ) < innerExtent) continue;
        const a = row * (segments + 1) + col, b = a + 1, c = a + segments + 1, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.terrainMaterial);
    mesh.name = name + '_Terrain';
    mesh.receiveShadow = false;
    group.add(mesh);

    // Clip each distant-ring water triangle to the sampled sea-level contour.
    // Terrain grid resolution is unchanged; only submerged triangle portions
    // are emitted, with crossings solved against the procedural height field.
    const waterPositions = [], waterDepths = [], waterIndices = [];
    const intersection = (a, b) => {
      let low = a, high = b;
      for (let iteration = 0; iteration < 14; iteration++) {
        const x = (low.x + high.x) * 0.5, z = (low.z + high.z) * 0.5;
        const h = this.sampleHeight(centerX + x, centerZ + z);
        const mid = { x, z, height: h };
        if ((h < 0) === (low.height < 0)) low = mid;
        else high = mid;
      }
      const x = (low.x + high.x) * 0.5, z = (low.z + high.z) * 0.5;
      return { x, z, height: this.sampleHeight(centerX + x, centerZ + z) };
    };
    const clipTriangle = triangle => {
      const clipped = [];
      for (let i = 0; i < 3; i++) {
        const current = triangle[i], next = triangle[(i + 1) % 3];
        const currentWet = current.height < 0, nextWet = next.height < 0;
        if (currentWet) clipped.push(current);
        if (currentWet !== nextWet) clipped.push(intersection(current, next));
      }
      if (clipped.length < 3) return;
      const base = waterDepths.length;
      for (const v of clipped) {
        const wx = centerX + v.x, wz = centerZ + v.z;
        const curvature = (wx * wx + wz * wz) / (2 * this.planetRadiusMetres);
        waterPositions.push(v.x, -curvature + 0.12, v.z);
        waterDepths.push(Math.max(0, -v.height));
      }
      for (let i = 1; i < clipped.length - 1; i++) waterIndices.push(base, base + i, base + i + 1);
    };
    for (let row = 0; row < segments; row++) {
      const localZ = -half + (row + 0.5) * step;
      for (let col = 0; col < segments; col++) {
        const localX = -half + (col + 0.5) * step;
        if (Math.abs(localX) < innerExtent && Math.abs(localZ) < innerExtent) continue;
        const a = grid[row][col], b = grid[row][col + 1];
        const c = grid[row + 1][col], d = grid[row + 1][col + 1];
        clipTriangle([a, c, b]);
        clipTriangle([b, c, d]);
      }
    }
    const waterGeometry = new THREE.BufferGeometry();
    waterGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(waterPositions), 3));
    waterGeometry.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(waterDepths.length).fill(1), 1));
    waterGeometry.setAttribute('depth', new THREE.BufferAttribute(new Float32Array(waterDepths), 1));
    waterGeometry.setIndex(waterIndices);
    waterGeometry.computeVertexNormals();
    const waterMesh = new THREE.Mesh(waterGeometry, this.waterMaterial);
    waterMesh.name = name + '_Water';
    waterMesh.visible = !this.debugNoLodWaterMesh;
    waterMesh.renderOrder = 2;
    waterMesh.frustumCulled = false;
    group.add(waterMesh);
    this.environmentGroup.add(group);
    this.lodGroups.push(group);
    return { vertices: count, triangles: indices.length / 3, waterTriangles: waterIndices.length / 3, waterVertices: waterDepths.length, name };
  }
  updateDistantRings(centerX, centerZ) {
    if (centerX === this.lodCenterX && centerZ === this.lodCenterZ) return;
    this.disposeDistantRings();
    this.lodCenterX = centerX;
    this.lodCenterZ = centerZ;
    const rings = [
      { inner: 4200, outer: 6000, segments: 120, name: 'CORE_LOD_01_0_6KM' },
      { inner: 6000, outer: 12000, segments: 120, name: 'CORE_LOD_02_6_12KM' },
      { inner: 12000, outer: 24000, segments: 120, name: 'CORE_LOD_03_12_24KM' },
      { inner: 24000, outer: 48000, segments: 120, name: 'CORE_LOD_04_24_48KM' },
      { inner: 48000, outer: 96000, segments: 160, name: 'CORE_LOD_05_48_96KM' },
      { inner: 96000, outer: 160000, segments: 192, name: 'CORE_LOD_06_96_160KM' }
    ];
    let vertices = 0;
    let triangles = 0;
    for (const ring of rings) {
      const result = this.createDistantRing(centerX, centerZ, ring.inner, ring.outer, ring.segments, ring.name);
      vertices += result.vertices;
      triangles += result.triangles;
    }
    this.lodMetrics = { rings: rings.length, vertices, triangles, maximumDistanceMetres: 160000 };
  }

  disposeCurrent() {
    this.cacheGeneration++;
    this.cacheLoadsInFlight.clear();
    this.cacheReadyChunks.clear();
    this.grass?.dispose();
    this.grass = null;
    if (this.nearWaterSurface?.material) this.nearWaterSurface.material.dispose();
    this.nearWaterSurface = null;
    this.nearWaterNormalTexture?.dispose();
    this.nearWaterNormalTexture = null;
    if (this.environmentGroup) {
      this.scene.remove(this.environmentGroup);
      this.environmentGroup.traverse(object => object.geometry?.dispose());
    }
    this.terrainMaterial?.dispose();
    this.waterMaterial?.dispose();
    this.waterMeshes.clear();
    if (this.referenceGroup) {
      this.referenceGroup.traverse(object => {
        if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
        else if (object.material) object.material.dispose();
      });
    }
    this.chunks.clear();
    this.coverageChunks.clear();
    this.pendingChunkKeys = [];
    this.pendingRemovalKeys = [];
    this.requiredChunkKeys.clear();
    this.pendingDistantCenter = null;
    this.pendingDistantRings = [];
    this.lodGroups = [];
    this.lodCenterX = this.lodCenterZ = null;
    this.mesh = this.environmentGroup = this.terrainGeometry = this.terrainMaterial = this.waterMaterial = this.referenceGroup = null;
    this.centerChunkX = this.centerChunkZ = null;
  }

  serializeChunk(x,z){
    const c=this.chunks.get(x+','+z);if(!c)return null;
    const attr=a=>a?new a.array.constructor(a.array):null;
    const geom=g=>({position:attr(g.getAttribute('position')),color:attr(g.getAttribute('color')),alpha:attr(g.getAttribute('alpha')),depth:attr(g.getAttribute('depth')),normal:attr(g.getAttribute('normal')),index:g.index?new g.index.array.constructor(g.index.array):null});
    return {terrain:geom(c.geometry),water:geom(c.waterGeometry),m:{minElevation:c.minElevation,maxElevation:c.maxElevation,waterVertices:c.waterVertices,waterTriangles:c.waterTriangles,coastalChunk:c.coastalChunk,terrainSegments:c.terrainSegments,minRawHeight:c.minRawHeight,maxRawHeight:c.maxRawHeight}};
  }
  restoreChunk(x,z,p){
    if(!p?.terrain?.position||!p?.water?.position||!p.m)return false;
    const make=d=>{const g=new THREE.BufferGeometry();for(const n of ['position','color','alpha','depth','normal'])if(d[n])g.setAttribute(n,new THREE.BufferAttribute(d[n],['position','color','normal'].includes(n)?3:1));if(d.index)g.setIndex(new THREE.BufferAttribute(d.index,1));g.computeBoundingSphere();return g;};
    const geometry=make(p.terrain),waterGeometry=make(p.water);
    const mesh=new THREE.Mesh(geometry,this.terrainMaterial);mesh.name=x===0&&z===0?'CORE_Terrain':'CORE_Terrain_'+x+'_'+z;mesh.position.set(x*this.chunkWidth,0,z*this.chunkWidth);mesh.receiveShadow=mesh.castShadow=true;
    const waterMesh=new THREE.Mesh(waterGeometry,this.waterMaterial);waterMesh.name='CORE_Water_'+x+'_'+z;waterMesh.visible=!this.debugNoNearWaterMesh;waterMesh.position.set(x*this.chunkWidth,0,z*this.chunkWidth);waterMesh.renderOrder=2;waterMesh.frustumCulled=false;
    this.environmentGroup.add(waterMesh,mesh);this.waterMeshes.add(waterMesh);
    this.chunks.set(x+','+z,{mesh,geometry,waterMesh,waterGeometry,...p.m});
    if(x===this.centerChunkX&&z===this.centerChunkZ)this.grass?.setActiveChunk(x,z);if(!this.terrainGeometry)this.terrainGeometry=geometry;return true;
  }
  requestCachedChunk(x, z, generation) {
    const key = x + ',' + z;
    if (this.cacheLoadsInFlight.has(key) || this.cacheReadyChunks.has(key)) return;
    this.cacheLoadsInFlight.add(key);
    this.chunkCache.get(this.cachePlanetId, this.cacheVariant, x, z)
      .then(payload => {
        if (generation === this.cacheGeneration && this.requiredChunkKeys.has(key)) {
          this.cacheReadyChunks.set(key, payload ?? null);
        }
      })
      .catch(error => {
        console.warn('Terrain cache read failed; generating normally.', error);
        if (generation === this.cacheGeneration && this.requiredChunkKeys.has(key)) {
          this.cacheReadyChunks.set(key, null);
        }
      })
      .finally(() => this.cacheLoadsInFlight.delete(key));
  }

  saveChunkToCache(x, z) {
    if (!this.chunkCache?.enabled) return;
    const payload = this.serializeChunk(x, z);
    if (!payload) return;
    this.chunkCache.put(this.cachePlanetId, this.cacheVariant, x, z, payload)
      .catch(error => console.warn('Terrain cache write failed; continuing normally.', error));
  }

  createChunk(chunkX, chunkZ) {
    const segments = this.segments, width = this.chunkWidth, half = width / 2;
    let minRawHeight = Infinity, maxRawHeight = -Infinity;
    // Classify with the existing grid first, then refine the actual land mesh
    // only where the sampled terrain crosses sea level.
    for (let row = 0; row <= segments; row++) {
      const localZ = -half + row / segments * width;
      const worldZ = chunkZ * width + localZ;
      for (let col = 0; col <= segments; col++) {
        const localX = -half + col / segments * width;
        const rawHeight = this.sampleHeight(chunkX * width + localX, worldZ);
        minRawHeight = Math.min(minRawHeight, rawHeight);
        maxRawHeight = Math.max(maxRawHeight, rawHeight);
      }
    }
    const coastalChunk = minRawHeight < -0.25 && maxRawHeight > 0.25;
    // Every streamed chunk must use the same edge vertex spacing. Mixing
    // 108- and 324-segment chunks creates T-junctions along shared borders.
    // Keep the terrain grid uniform; shoreline clipping refines water only.
    const terrainSegments = segments;
    const positions = new Float32Array((terrainSegments + 1) * (terrainSegments + 1) * 3);
    const colors = new Float32Array(positions.length);
    const indices = [];
    let minElevation = Infinity, maxElevation = -Infinity;
    const palette = this.getTerrainPalette();
    const color = new THREE.Color();

    for (let row = 0; row <= terrainSegments; row++) {
      const localZ = -half + row / terrainSegments * width;
      const worldZ = chunkZ * width + localZ;
      for (let col = 0; col <= terrainSegments; col++) {
        const localX = -half + col / terrainSegments * width;
        const worldX = chunkX * width + localX;
        const index = row * (terrainSegments + 1) + col;
        const rawHeight = this.sampleHeight(worldX, worldZ);
        const curvature = (worldX * worldX + worldZ * worldZ) / (2 * this.planetRadiusMetres);
        const y = rawHeight - curvature;
        positions[index * 3] = localX;
        positions[index * 3 + 1] = y;
        positions[index * 3 + 2] = localZ;
        this.setTerrainColor(rawHeight, color, palette, worldX, worldZ);
        colors[index * 3] = color.r;
        colors[index * 3 + 1] = color.g;
        colors[index * 3 + 2] = color.b;
        minElevation = Math.min(minElevation, y);
        maxElevation = Math.max(maxElevation, y);
      }
    }

    for (let row = 0; row < terrainSegments; row++) {
      for (let col = 0; col < terrainSegments; col++) {
        const a = row * (terrainSegments + 1) + col, b = a + 1, c = a + terrainSegments + 1, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const terrain = new THREE.Mesh(geometry, this.terrainMaterial);
    // Match water sampling to the terrain grid. The previous 2x water grid
    // quadrupled shoreline-cell and triangle counts without improving visible
    // coverage at the normal camera distance. Shared chunk-edge spacing remains
    // deterministic because every chunk uses the same segment count.
    const waterSegments = segments;
    // Clip each water-grid triangle against the actual generated sea-level
    // contour. Edge crossings are located by bisection against sampleHeight,
    // rather than linearly interpolating a coarse signed-depth attribute.
    // This makes the visible shoreline follow the terrain height field instead
    // of the straight edges of the water grid.
    const waterSide = waterSegments + 1;
    const waterPositions = [];
    const waterDepths = [];
    const waterIndices = [];
    const sampleWaterVertex = (localX, localZ) => ({
      x: localX,
      z: localZ,
      height: this.sampleHeight(chunkX * width + localX, chunkZ * width + localZ)
    });
    const shorelineIntersection = (a, b) => {
      let low = a, high = b;
      for (let iteration = 0; iteration < 14; iteration++) {
        const midX = (low.x + high.x) * 0.5;
        const midZ = (low.z + high.z) * 0.5;
        const mid = sampleWaterVertex(midX, midZ);
        if ((mid.height < 0) === (low.height < 0)) low = mid;
        else high = mid;
      }
      const x = (low.x + high.x) * 0.5;
      const z = (low.z + high.z) * 0.5;
      return { x, z, height: this.sampleHeight(chunkX * width + x, chunkZ * width + z) };
    };
    // Marching-squares water fill: classify each grid cell by its four
    // corners, solve sea-level crossings on the cell edges, and triangulate
    // wet polygons without imposing a fixed diagonal across the cell.

    const grid = Array.from({ length: waterSide }, (_, row) =>
      Array.from({ length: waterSide }, (_, col) =>
        sampleWaterVertex(-half + col / waterSegments * width, -half + row / waterSegments * width)
      )
    );
    const addWaterPolygon = polygon => {
      if (polygon.length < 3) return;
      const base = waterPositions.length / 3;
      for (const vertex of polygon) {
        const worldX = chunkX * width + vertex.x;
        const worldZ = chunkZ * width + vertex.z;
        const curvature = (worldX * worldX + worldZ * worldZ) / (2 * this.planetRadiusMetres);
        waterPositions.push(vertex.x, -curvature + 0.12, vertex.z);
        waterDepths.push(Math.max(0, -vertex.height));
      }
      for (let i = 1; i < polygon.length - 1; i++) {
        waterIndices.push(base, base + i, base + i + 1);
      }
    };
    const cellEdgeIntersection = (a, b) => shorelineIntersection(a, b);
    const addMarchingSquaresCell = (a, b, d, e) => {
      // Clockwise corner order: top-left, top-right, bottom-right, bottom-left.
      const corners = [a, b, d, e];
      const wet = corners.map(vertex => vertex.height < 0);
      const wetCount = wet.filter(Boolean).length;
      if (wetCount === 0) return;
      if (wetCount === 4) {
        addWaterPolygon(corners);
        return;
      }
      const crossings = corners.map((corner, index) => {
        const next = (index + 1) % 4;
        return wet[index] !== wet[next] ? cellEdgeIntersection(corner, corners[next]) : null;
      });
      const center = sampleWaterVertex(
        (a.x + d.x) * 0.5,
        (a.z + d.z) * 0.5
      );
      // Walk each contiguous run of wet corners. Opposite-corner cases are
      // disambiguated by the sampled cell centre, producing two regions that
      // either remain separate or meet at the centre instead of a fixed
      // triangle diagonal.
      const starts = [];
      for (let i = 0; i < 4; i++) {
        if (wet[i] && !wet[(i + 3) % 4]) starts.push(i);
      }
      for (const first of starts) {
        const run = [];
        let index = first;
        while (wet[index] && run.length < 4) {
          run.push(corners[index]);
          index = (index + 1) % 4;
        }
        const last = (first + run.length - 1) % 4;
        const polygon = [...run];
        const exitCrossing = crossings[last];
        const entryCrossing = crossings[(first + 3) % 4];
        if (exitCrossing) polygon.push(exitCrossing);
        if (starts.length > 1 && center.height < 0) polygon.push(center);
        if (entryCrossing) polygon.push(entryCrossing);
        addWaterPolygon(polygon);
      }
    };
    for (let row = 0; row < waterSegments; row++) {
      for (let col = 0; col < waterSegments; col++) {
        const a = grid[row][col], b = grid[row][col + 1];
        const d = grid[row + 1][col + 1], e = grid[row + 1][col];
        addMarchingSquaresCell(a, b, d, e);
      }
    }
    const waterVertexCount = waterDepths.length;
    const waterGeometry = new THREE.BufferGeometry();
    waterGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(waterPositions), 3));
    waterGeometry.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(waterDepths.length).fill(1), 1));
    waterGeometry.setAttribute('depth', new THREE.BufferAttribute(new Float32Array(waterDepths), 1));
    waterGeometry.setIndex(waterIndices);
    waterGeometry.computeVertexNormals();
    const waterMesh = new THREE.Mesh(waterGeometry, this.waterMaterial);
    waterMesh.name = 'CORE_Water_' + chunkX + '_' + chunkZ;
    waterMesh.visible = false;
    waterMesh.position.set(chunkX * width, 0, chunkZ * width);
    waterMesh.renderOrder = 2;
    waterMesh.frustumCulled = false;
    this.environmentGroup.add(waterMesh);
    this.waterMeshes.add(waterMesh);
    terrain.name = chunkX === 0 && chunkZ === 0 ? 'CORE_Terrain' : 'CORE_Terrain_' + chunkX + '_' + chunkZ;
    terrain.position.set(chunkX * width, 0, chunkZ * width);
    terrain.receiveShadow = terrain.castShadow = true;
    this.environmentGroup.add(terrain);
    this.chunks.set(chunkX + ',' + chunkZ, {
      mesh: terrain, geometry, waterMesh, waterGeometry, minElevation, maxElevation,
      waterVertices: waterVertexCount, waterTriangles: waterIndices.length / 3, coastalChunk,
      terrainSegments, minRawHeight, maxRawHeight
    });
    if (chunkX === this.centerChunkX && chunkZ === this.centerChunkZ) {
      this.grass?.setActiveChunk(chunkX, chunkZ);
    }
    if (!this.terrainGeometry) this.terrainGeometry = geometry;
  }

  rebuildNearWaterSurface() {
    if (!this.environmentGroup) return;
    const chunks = [...this.chunks.entries()]
      .filter(([key, chunk]) => this.requiredChunkKeys.has(key) && chunk.waterGeometry?.attributes?.position?.count);
    const totalVertices = chunks.reduce((sum, [, chunk]) => sum + chunk.waterGeometry.attributes.position.count, 0);
    if (!totalVertices) {
      if (this.nearWaterSurface) {
        this.environmentGroup.remove(this.nearWaterSurface);
        this.nearWaterSurface.geometry.dispose();
        this.nearWaterSurface.material.dispose();
        this.nearWaterSurface = null;
      }
      return;
    }

    const positions = new Float32Array(totalVertices * 3);
    const indices = [];
    let vertexOffset = 0;
    for (const ([key, chunk]) of chunks) {
      const source = chunk.waterGeometry;
      const attribute = source.getAttribute('position');
      const [chunkX, chunkZ] = key.split(',').map(Number);
      const offset = vertexOffset * 3;
      for (let i = 0; i < attribute.count; i++) {
        const target = offset + i * 3;
        positions[target] = attribute.getX(i) + chunkX * this.chunkWidth;
        positions[target + 1] = attribute.getY(i);
        positions[target + 2] = attribute.getZ(i) + chunkZ * this.chunkWidth;
      }
      if (source.index) {
        for (const index of source.index.array) indices.push(index + vertexOffset);
      } else {
        for (let i = 0; i < attribute.count; i++) indices.push(vertexOffset + i);
      }
      vertexOffset += attribute.count;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    // A single Water instance owns one reflection render target for the entire
    // streamed near-water surface. Per-chunk Water instances would each render
    // their own reflection pass and multiply the frame cost by the chunk count.
    if (!this.nearWaterNormalTexture) {
      const size = 64;
      const pixels = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          pixels[i] = Math.round(128 + Math.sin(x * 0.42 + Math.sin(y * 0.17)) * 26);
          pixels[i + 1] = Math.round(128 + Math.cos(y * 0.39 + Math.cos(x * 0.13)) * 26);
          pixels[i + 2] = 255;
          pixels[i + 3] = 255;
        }
      }
      this.nearWaterNormalTexture = new THREE.DataTexture(
        pixels, size, size, THREE.RGBAFormat, THREE.UnsignedByteType
      );
      this.nearWaterNormalTexture.wrapS = this.nearWaterNormalTexture.wrapT = THREE.RepeatWrapping;
      this.nearWaterNormalTexture.needsUpdate = true;
    }

    const water = new Water(geometry, {
      textureWidth: 256,
      textureHeight: 256,
      waterNormals: this.nearWaterNormalTexture,
      alpha: 0.9,
      sunDirection: new THREE.Vector3(-0.42, 0.82, 0.38).normalize(),
      sunColor: 0xffffff,
      waterColor: 0x075071,
      distortionScale: 3.2,
      fog: false
    });
    water.name = 'CORE_ThreeJS_Water_Addon';
    water.renderOrder = 2;
    water.frustumCulled = false;
    water.visible = !this.debugNoNearWaterMesh;

    if (this.nearWaterSurface) {
      this.environmentGroup.remove(this.nearWaterSurface);
      this.nearWaterSurface.geometry.dispose();
      this.nearWaterSurface.material.dispose();
    }
    this.nearWaterSurface = water;
    this.environmentGroup.add(water);

    // The merged addon surface now owns the render geometry. Retain the
    // per-chunk water buffers only until this merge is complete; terrain and
    // cache metadata remain untouched.
    for (const [, chunk] of chunks) {
      chunk.waterGeometry.dispose();
      chunk.waterGeometry = null;
      if (chunk.waterMesh) chunk.waterMesh.visible = false;
    }
  }

  reportLoadingProgress() {
    const terrainTotal = (this.chunkRadius * 2 + 1) ** 2;
    const ringTotal = 6;
    const grassTotal = this.grass?.enabled ? 1 : 0;
    const total = terrainTotal + ringTotal + grassTotal;
    const grassProgress = this.grass?.enabled ? (this.grass.loadProgress ?? 0) : 1;
    const readyChunks = this.requiredChunkKeys
      ? [...this.requiredChunkKeys].filter(key => this.chunks.has(key)).length
      : 0;
    const completed = Math.min(terrainTotal, readyChunks)
      + Math.min(ringTotal, this.lodMetrics?.rings ?? 0)
      + (grassTotal ? grassProgress : 0);
    const percent = Math.min(100, Math.floor(completed / total * 100));
    const complete = readyChunks >= terrainTotal
      && (this.lodMetrics?.rings ?? 0) >= ringTotal
      && (!this.grass?.enabled || grassProgress >= 1);
    // The generator is also exercised in Node.js tests, where browser globals
    // are intentionally absent. Progress events are a browser-only concern.
    if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
    window.dispatchEvent(new CustomEvent('core-environment-progress', {
      detail: {
        percent: complete ? 100 : Math.min(99, percent),
        complete,
        chunks: this.chunks.size,
        totalChunks: terrainTotal,
        rings: this.lodMetrics?.rings ?? 0,
        totalRings: ringTotal,
        grass: grassProgress
      }
    }));
  }

  scheduleStreaming(centerX, centerZ) {
    this.centerChunkX = centerX;
    this.centerChunkZ = centerZ;
    this.requiredChunkKeys = new Set();
    const missing = [];
    for (let z = centerZ - this.chunkRadius; z <= centerZ + this.chunkRadius; z++) {
      for (let x = centerX - this.chunkRadius; x <= centerX + this.chunkRadius; x++) {
        const key = x + ',' + z;
        this.requiredChunkKeys.add(key);
        if (!this.chunks.has(key)) {
          const dx = x - centerX, dz = z - centerZ;
          missing.push({ key, distance: dx * dx + dz * dz });
        }
      }
    }
    // Build the closest chunks first so the immediate surroundings become
    // usable before the outer edge of the streaming window.
    missing.sort((a, b) => a.distance - b.distance);
    this.pendingChunkKeys = missing.map(item => item.key);
    // A cheap surface must exist even while cache reads or detailed builds wait.
    for (const { key } of missing) {
      if (!this.coverageChunks.has(key)) {
        const [x, z] = key.split(',').map(Number);
        this.createCoverageChunk(x, z);
      }
    }
    for (const [key] of this.coverageChunks) {
      if (!this.requiredChunkKeys.has(key)) this.removeCoverageChunk(key);
    }
    this.pendingRemovalKeys = [...this.chunks.keys()]
      .filter(key => !this.requiredChunkKeys.has(key))
      .sort((a, b) => {
        const [ax, az] = a.split(',').map(Number);
        const [bx, bz] = b.split(',').map(Number);
        return ((bx - centerX) ** 2 + (bz - centerZ) ** 2)
          - ((ax - centerX) ** 2 + (az - centerZ) ** 2);
      });
    // Outgoing terrain remains visible until replacement chunks are ready, but
    // its water is not needed for coverage. Hide it immediately to avoid
    // drawing a second water window during streaming. Re-enable meshes if a
    // previously outgoing chunk becomes required again before removal.
    for (const [key, chunk] of this.chunks) {
      if (chunk.waterMesh) chunk.waterMesh.visible = false;
    }
    // Keep the current low-detail horizon in place while nearby chunks stream.
    // Recenter it only after travelling well beyond its current coverage.
    const horizonX = centerX * this.chunkWidth;
    const horizonZ = centerZ * this.chunkWidth;
    const horizonDistance = this.lodCenterX === null
      ? Infinity
      : Math.hypot(horizonX - this.lodCenterX, horizonZ - this.lodCenterZ);
    if (!this.pendingDistantCenter && horizonDistance > 0) {
      this.pendingDistantCenter = { x: horizonX, z: horizonZ };
      this.pendingDistantRings = [];
    }
    this.shorelineDiagnosticPending = true;
  }

  createCoverageChunk(x, z) {
    const key = x + ',' + z;
    if (!this.environmentGroup || !this.terrainMaterial || this.coverageChunks.has(key)) return;
    const n = 12, width = this.chunkWidth;
    const geometry = new THREE.PlaneGeometry(width, width, n, n);
    geometry.rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color(), palette = this.getTerrainPalette();
    for (let i = 0; i < pos.count; i++) {
      const wx = x * width + pos.getX(i), wz = z * width + pos.getZ(i);
      const h = this.sampleHeight(wx, wz);
      const curvature = (wx * wx + wz * wz) / (2 * this.planetRadiusMetres);
      pos.setY(i, Math.max(0, h) - curvature - 2);
      if (h < 0) color.set(0x327c9b);
      else this.setTerrainColor(h, color, palette, wx, wz);
      colors.set([color.r, color.g, color.b], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.terrainMaterial);
    mesh.name = 'CORE_Coverage_' + key;
    mesh.position.set(x * width, 0, z * width);
    this.environmentGroup.add(mesh);
    this.coverageChunks.set(key, mesh);
  }

  removeCoverageChunk(key) {
    const mesh = this.coverageChunks.get(key);
    if (!mesh) return;
    this.environmentGroup?.remove(mesh);
    mesh.geometry.dispose();
    this.coverageChunks.delete(key);
  }

  removeChunk(key) {
    const chunk = this.chunks.get(key);
    if (!chunk) return false;
    this.environmentGroup.remove(chunk.mesh);
    this.environmentGroup.remove(chunk.waterMesh);
    const [chunkX, chunkZ] = key.split(',').map(Number);
    this.grass?.removeChunk(chunkX, chunkZ);
    this.waterMeshes.delete(chunk.waterMesh);
    chunk.geometry.dispose();
    chunk.waterGeometry?.dispose();
    this.chunks.delete(key);
    return true;
  }

  updateStreaming(worldX, worldZ) {
    if (!this.environmentGroup || !this.terrainMaterial) return false;
    const centerX = Math.floor(worldX / this.chunkWidth + 0.5);
    const centerZ = Math.floor(worldZ / this.chunkWidth + 0.5);
    if (centerX !== this.centerChunkX || centerZ !== this.centerChunkZ) {
      this.scheduleStreaming(centerX, centerZ);
    }
    // If movement continued during a horizon rebuild, catch up even when
    // the player has since stopped crossing chunk boundaries.
    if (!this.pendingDistantCenter &&
        (this.lodCenterX !== centerX * this.chunkWidth ||
         this.lodCenterZ !== centerZ * this.chunkWidth)) {
      this.pendingDistantCenter = { x: centerX * this.chunkWidth, z: centerZ * this.chunkWidth };
      this.pendingDistantRings = [];
    }
    // Grass is rendered only for the player's current terrain chunk.
    // If it is still streaming, createChunk() activates it when terrain is ready.
    this.grass?.setActiveChunk(centerX, centerZ);

    const streamStarted = performance.now();
    let createdChunks = 0;
    let removedChunks = 0;
    let changed = false;
    const generation = this.cacheGeneration;

    // Spend a bounded amount of each frame on nearby terrain. Cache reads
    // remain asynchronous; never wait for the whole window before progressing.
    const streamDeadline = streamStarted + 8;
    const cacheActive = this.chunkCache?.enabled && this.cachePlanetId && this.cacheVariant;
    if (cacheActive) {
      while (this.cacheLoadsInFlight.size + this.cacheReadyChunks.size < this.maxConcurrentCacheReads && this.pendingChunkKeys.length) {
        const key = this.pendingChunkKeys.shift();
        if (!this.requiredChunkKeys.has(key) || this.chunks.has(key)
            || this.cacheLoadsInFlight.has(key) || this.cacheReadyChunks.has(key)) continue;
        const [x, z] = key.split(',').map(Number);
        this.requestCachedChunk(x, z, generation);
      }
    }
    let workItems = 0;
    while (workItems < 4 && (workItems === 0 || performance.now() < streamDeadline)) {
      let key, payload = null;
      if (cacheActive && this.cacheReadyChunks.size) {
        [key, payload] = [...this.cacheReadyChunks.entries()].sort(([a], [b]) => {
          const [ax, az] = a.split(',').map(Number), [bx, bz] = b.split(',').map(Number);
          return (ax - centerX) ** 2 + (az - centerZ) ** 2 - (bx - centerX) ** 2 - (bz - centerZ) ** 2;
        })[0];
        this.cacheReadyChunks.delete(key);
      } else if (!cacheActive && this.pendingChunkKeys.length) {
        key = this.pendingChunkKeys.shift();
      } else break;
      if (!this.requiredChunkKeys.has(key) || this.chunks.has(key)) continue;
      const [x, z] = key.split(',').map(Number);
      if (!(payload && this.restoreChunk(x, z, payload))) {
        this.createChunk(x, z);
        this.saveChunkToCache(x, z);
        createdChunks++;
      }
      this.removeCoverageChunk(key);
      changed = true;
      workItems++;
    }

    // Retain outgoing detailed chunks (including their water) until the
    // incoming window has real meshes, not just temporary coverage.
    const requiredReady = [...this.requiredChunkKeys].every(key => this.chunks.has(key));
    if (!changed && requiredReady) {
      while (this.pendingRemovalKeys.length) {
        const key = this.pendingRemovalKeys.shift();
        if (!this.requiredChunkKeys.has(key) && this.removeChunk(key)) {
          removedChunks++;
          changed = true;
          break;
        }
      }
    }

    // Rebuild the distant horizon only after nearby chunk work has settled.
    // Each LOD ring is also generated on its own frame to avoid a large rebuild spike.
    if ((!changed || performance.now() < streamDeadline) && !this.pendingRemovalKeys.length) {
      if (this.pendingDistantCenter && !this.pendingDistantRings.length) {
        // Build replacement horizon rings alongside the old set. The old
        // horizon remains visible until every replacement ring is ready.
        this.pendingDistantPreviousGroups = this.lodGroups;
        this.lodGroups = [];
        this.lodMetrics = { rings: 0, vertices: 0, triangles: 0, maximumDistanceMetres: 0 };
        this.lodCenterX = this.pendingDistantCenter.x;
        this.lodCenterZ = this.pendingDistantCenter.z;
        this.pendingDistantRings = [
          { inner: 4200, outer: 6000, segments: 120, name: 'CORE_LOD_01_0_6KM' },
          { inner: 6000, outer: 12000, segments: 120, name: 'CORE_LOD_02_6_12KM' },
          { inner: 12000, outer: 24000, segments: 120, name: 'CORE_LOD_03_12_24KM' },
          { inner: 24000, outer: 48000, segments: 120, name: 'CORE_LOD_04_24_48KM' },
          { inner: 48000, outer: 96000, segments: 160, name: 'CORE_LOD_05_48_96KM' },
          { inner: 96000, outer: 160000, segments: 192, name: 'CORE_LOD_06_96_160KM' }
        ];
      }
      if (this.pendingDistantRings.length) {
        const ring = this.pendingDistantRings.shift();
        const result = this.createDistantRing(
          this.lodCenterX, this.lodCenterZ,
          ring.inner, ring.outer, ring.segments, ring.name
        );
        (this.lodMetrics.ringBreakdown ??= []).push(result);
        this.lodMetrics.rings++;
        this.lodMetrics.vertices += result.vertices;
        this.lodMetrics.triangles += result.triangles;
        this.lodMetrics.maximumDistanceMetres = ring.outer;
        changed = true;
      }
      if (!this.pendingDistantRings.length && this.pendingDistantCenter) {
        for (const group of this.pendingDistantPreviousGroups) {
          this.environmentGroup?.remove(group);
          group.traverse(object => object.geometry?.dispose());
        }
        for (const group of this.lodGroups) group.visible = true;
        this.pendingDistantPreviousGroups = [];
        this.pendingDistantCenter = null;
      }
    }

    // Apply diagnostic visibility centrally after streaming/cache restoration.
    // This catches meshes created by every chunk path, including legacy and cached paths.
    for (const waterMesh of this.waterMeshes) {
      if (waterMesh.parent === this.environmentGroup) waterMesh.visible = false;
    }
    if (this.nearWaterSurface) this.nearWaterSurface.visible = !this.debugNoNearWaterMesh;
    for (const group of this.lodGroups) {
      group.traverse(object => {
        if (object.isMesh && object.name.endsWith('_Water')) {
          object.visible = !this.debugNoLodWaterMesh;
        }
      });
    }

    this.terrainGeometry = this.chunks.values().next().value?.geometry ?? null;
    if (this.metrics) {
      const chunks = [...this.chunks.entries()].map(([key, chunk]) => ({ ...chunk, key }));
      this.metrics.streamVisibility = {
        required: this.requiredChunkKeys.size,
        requiredReady: [...this.requiredChunkKeys].filter(key => this.chunks.has(key)).length,
        retainedOutgoing: chunks.filter(c => !this.requiredChunkKeys.has(c.key)).length,
        coverage: this.coverageChunks.size,
        activeNearWaterMeshes: chunks.filter(c => c.waterMesh?.visible && c.waterMesh.parent === this.environmentGroup).length,
        horizonStaging: Boolean(this.pendingDistantCenter),
        activeHorizonGroups: (this.pendingDistantPreviousGroups.length ? this.pendingDistantPreviousGroups : this.lodGroups).filter(g => g.visible && g.parent === this.environmentGroup).length,
        stagedHorizonGroups: this.pendingDistantPreviousGroups.length ? this.lodGroups.length : 0
      };
      this.metrics.triangleBreakdown = {
        nearTerrain: chunks.reduce((n, c) => n + c.geometry.index.count / 3, 0),
        nearWater: chunks.reduce((n, c) => n + c.waterTriangles, 0),
        nearWaterVisible: this.nearWaterSurface?.visible
          ? (this.nearWaterSurface.geometry.index?.count ?? 0) / 3 : 0,
        nearWaterAddon: {
          attached: Boolean(this.nearWaterSurface?.parent === this.environmentGroup),
          visible: Boolean(this.nearWaterSurface?.visible),
          triangles: (this.nearWaterSurface?.geometry?.index?.count ?? 0) / 3
        },
        nearWaterMeshAudit: (() => {
          const count = mesh => {
            const g = mesh?.geometry;
            return g ? (g.index?.count ?? g.attributes.position?.count ?? 0) / 3 : 0;
          };
          const meshes = [...this.waterMeshes].filter(m => m.parent === this.environmentGroup);
          const required = new Set(chunks.filter(c => this.requiredChunkKeys.has(c.key)).map(c => c.waterMesh));
          const rows = meshes.map(m => ({
            name: m.name, triangles: count(m), required: required.has(m),
            visible: m.visible && m.material?.visible !== false
          }));
          return {
            attached: rows.length,
            required: rows.filter(r => r.required).length,
            extra: rows.filter(r => !r.required).length,
            attachedTriangles: rows.reduce((n, r) => n + r.triangles, 0),
            visibleTriangles: rows.filter(r => r.visible).reduce((n, r) => n + r.triangles, 0),
            cachedTriangles: chunks.reduce((n, c) => n + c.waterTriangles, 0),
            largest: rows.sort((a, b) => b.triangles - a.triangles).slice(0, 5)
          };
        })(),
        distantRings: this.lodMetrics?.ringBreakdown ?? []
      };
      this.metrics.loadedChunks = chunks.length;
      this.metrics.loadedWidthMetres = (this.chunkRadius * 2 + 1) * this.chunkWidth;
      this.metrics.vertices = chunks.reduce((total, chunk) => total
        + chunk.geometry.attributes.position.count + chunk.waterVertices, 0)
        + (this.lodMetrics?.vertices ?? 0);
      this.metrics.triangles = chunks.reduce((total, chunk) => total
        + chunk.geometry.index.count / 3 + chunk.waterTriangles, 0)
        + (this.lodMetrics?.triangles ?? 0)
        + (this.lodMetrics?.ringBreakdown ?? []).reduce((n, ring) => n + ring.waterTriangles, 0);
      this.metrics.coastalHighResolutionChunks = chunks.filter(chunk => chunk.coastalChunk).length;
      this.metrics.distantRings = this.lodMetrics?.rings ?? 0;
      this.metrics.horizonDistanceMetres = this.lodMetrics?.maximumDistanceMetres ?? 0;
      if (chunks.length) {
        this.metrics.minElevation = Math.min(...chunks.map(chunk => chunk.minElevation));
        this.metrics.maxElevation = Math.max(...chunks.map(chunk => chunk.maxElevation));
      }
    }

    if (changed) {
      this.lastStreamBuildMs = performance.now() - streamStarted;
      this.lastStreamChunksCreated = createdChunks;
      this.lastStreamChunksRemoved = removedChunks;
      this.maxStreamBuildMs = Math.max(this.maxStreamBuildMs, this.lastStreamBuildMs);
      this.lastStreamTimestamp = performance.now();
    }
    this.pendingStreamTasks = this.pendingChunkKeys.length
      + this.pendingRemovalKeys.length
      + this.pendingDistantRings.length
      + (this.pendingDistantCenter ? 1 : 0)
      + (this.cacheLoadsInFlight.size + this.cacheReadyChunks.size);
    if (this.pendingStreamTasks === 0 && (changed || !this.nearWaterSurface)) this.rebuildNearWaterSurface();
    this.reportLoadingProgress();
    if (this.shorelineDiagnosticPending && this.pendingStreamTasks === 0) {
      const chunks = [...this.chunks.entries()].map(([key, chunk]) => ({
        key,
        coastal: chunk.coastalChunk,
        terrainSegments: chunk.terrainSegments,
        rawHeightRange: Number.isFinite(chunk.minRawHeight) && Number.isFinite(chunk.maxRawHeight)
          ? [Number(chunk.minRawHeight.toFixed(2)), Number(chunk.maxRawHeight.toFixed(2))]
          : null
      }));
      const profileChunks = [...this.chunks.keys()].sort().map(key => {
        const [chunkX, chunkZ] = key.split(',').map(Number);
        const continentalValues = [], heightValues = [];
        let landSamples = 0, oceanSamples = 0;
        // Five-by-five samples per chunk expose macro land/ocean coverage
        // without changing terrain generation or mesh construction.
        for (let row = 0; row < 5; row++) {
          for (let col = 0; col < 5; col++) {
            const x = chunkX * this.chunkWidth - this.chunkWidth / 2 + col * this.chunkWidth / 4;
            const z = chunkZ * this.chunkWidth - this.chunkWidth / 2 + row * this.chunkWidth / 4;
            const profile = this.sampleTerrainProfile(x, z);
            continentalValues.push(profile.continental);
            heightValues.push(profile.height);
            if (profile.height > 0.001) landSamples++; else oceanSamples++;
          }
        }
        return {
          key,
          landSamples,
          oceanSamples,
          landPercent: Number((landSamples / 25 * 100).toFixed(1)),
          continentalRange: [Number(Math.min(...continentalValues).toFixed(3)), Number(Math.max(...continentalValues).toFixed(3))],
          heightRange: [Number(Math.min(...heightValues).toFixed(2)), Number(Math.max(...heightValues).toFixed(2))]
        };
      });
      // Compare the fixed calibration footprint with the currently loaded window.
      let calibrationLand = 0, calibrationTotal = 0;
      for (let z = -3; z <= 3; z++) {
        for (let x = -3; x <= 3; x++) {
          for (let row = 0; row < 5; row++) {
            for (let col = 0; col < 5; col++) {
              const wx = x * this.chunkWidth - this.chunkWidth / 2 + col * this.chunkWidth / 4;
              const wz = z * this.chunkWidth - this.chunkWidth / 2 + row * this.chunkWidth / 4;
              if (this.sampleHeight(wx, wz) > 0.001) calibrationLand++;
              calibrationTotal++;
            }
          }
        }
      }
      const loadedCoordinates = [...this.chunks.keys()].map(key => key.split(',').map(Number));
      console.info('[CORE terrain profile diagnostic]', {
        calibrationFootprint: {
          centerChunk: [0, 0],
          landSamples: calibrationLand,
          oceanSamples: calibrationTotal - calibrationLand,
          landPercent: Number((100 * calibrationLand / calibrationTotal).toFixed(2))
        },
        loadedFootprint: {
          centerChunk: [this.centerChunkX, this.centerChunkZ],
          minChunk: [Math.min(...loadedCoordinates.map(p => p[0])), Math.min(...loadedCoordinates.map(p => p[1]))],
          maxChunk: [Math.max(...loadedCoordinates.map(p => p[0])), Math.max(...loadedCoordinates.map(p => p[1]))]
        },
        worldUwp: this.metrics?.uwp,
        terrainSeed: this.seedText,
        parameters: {
          hydrographicsFraction: this.parameters.hydro,
          atmosphereCode: this.parameters.atmosphere,
          waterAllowed: this.parameters.waterAllowed,
          continentalFrequency: this.parameters.continentalFrequency,
          regionalFrequency: this.parameters.regionalFrequency,
          domainWarpStrength: this.parameters.warp,
          oceanDepthMetres: this.parameters.oceanDepthMetres,
          hillHeightMetres: this.parameters.hillHeightMetres,
          mountainHeightMetres: this.parameters.mountainHeightMetres
        },
        landThreshold: Number(this.waterThresholdAt(0, 0).toFixed(3)),
        globalLandThreshold: Number((1 - 2 * this.parameters.hydro).toFixed(3)),
        startingRegionWaterThreshold: Number((this.startingRegionWaterThreshold ?? this.globalWaterThreshold ?? 0).toFixed(3)),
        startingRegionTargetLandPercent: this.parameters.startingRegion
          ? this.parameters.startingRegion.targetLandFraction * 100 : null,
        startingRegionRadiusMetres: this.parameters.startingRegion
          ? this.parameters.startingRegion.radiusKm * 1000 : 0,
        startingRegionTransitionMetres: this.parameters.startingRegion
          ? this.parameters.startingRegion.transitionRadiusKm * 1000 : 0,
        profileSampleCount: profileChunks.length * 25,
        totalLandSamples: profileChunks.reduce((sum, chunk) => sum + chunk.landSamples, 0),
        totalOceanSamples: profileChunks.reduce((sum, chunk) => sum + chunk.oceanSamples, 0),
        chunks: profileChunks
      });
      console.info('[CORE shoreline diagnostic]', {
        chunkWidthMetres: this.chunkWidth,
        loadedChunks: chunks.length,
        coastalChunks: chunks.filter(chunk => chunk.coastal).length,
        terrainResolution: [...new Set(chunks.map(chunk => chunk.terrainSegments))].sort((a, b) => a - b),
        chunks,
        nearestDistantRingMetres: 4200,
        distantRingSegments: this.lodGroups.map(group => ({
          name: group.name,
          terrainGrid: group.children.find(child => child.name.endsWith('_Terrain'))?.geometry?.attributes?.position?.count ?? 0
        }))
      });
      this.shorelineDiagnosticPending = false;
    }
    return changed;
  }

  resolveGeographyField(geography) {
    const map = geography?.map;
    const columns = Number(map?.columns ?? 0), rows = Number(map?.rows ?? 0);
    const scaleMetres = Number(map?.hex_scale_km ?? geography?.global_surface?.hex_scale_km ?? 50) * 1000;
    if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 2 || rows < 2
        || !Number.isFinite(scaleMetres) || scaleMetres <= 0 || !Array.isArray(map?.hexes)
        || map.hexes.length !== columns * rows) {
      throw new Error('Canonical geography map is missing or has invalid dimensions.');
    }
    const cells = new Map();
    for (const cell of map.hexes) {
      const q = Number(cell.q), r = Number(cell.r);
      if (!Number.isInteger(q) || !Number.isInteger(r) || q < 0 || q >= columns || r < 0 || r >= rows
          || typeof cell.water !== 'boolean') {
        throw new Error('Canonical geography contains an invalid hex cell.');
      }
      cells.set(q + ':' + r, cell.water ? 0 : 1);
    }
    if (cells.size !== columns * rows) throw new Error('Canonical geography contains duplicate or missing hex cells.');
    return { columns, rows, scaleMetres, cells };
  }

  sampleGeographyLandFraction(xMetres, zMetres) {
    const field = this.geographyField;
    if (!field) throw new Error('Canonical geography field has not been initialized.');
    const r = zMetres / (field.scaleMetres * Math.sqrt(3) / 2) + (field.rows - 1) / 2;
    const q = xMetres / field.scaleMetres - (r - (field.rows - 1) / 2) / 2 + (field.columns - 1) / 2;
    const q0 = Math.floor(q), r0 = Math.floor(r);
    const q1 = q0 + 1, r1 = r0 + 1;
    const fx = q - q0, fz = r - r0;
    const sample = (column, row) => field.cells.get(
      THREE.MathUtils.clamp(column, 0, field.columns - 1) + ':' +
      THREE.MathUtils.clamp(row, 0, field.rows - 1)
    ) ?? 0;
    const top = THREE.MathUtils.lerp(sample(q0, r0), sample(q1, r0), fx);
    const bottom = THREE.MathUtils.lerp(sample(q0, r1), sample(q1, r1), fx);
    return THREE.MathUtils.clamp(THREE.MathUtils.lerp(top, bottom, fz), 0, 1);
  }

  resolveParameters(definition, world) {
    const source = definition.generator?.parameters;
    if (!source || typeof source !== 'object') throw new Error('Authoritative terrain parameters are missing.');
    const number = (key, fallback, min, max) => {
      const value = Number(source[key] ?? fallback);
      if (!Number.isFinite(value) || value < min || value > max) throw new Error('Invalid terrain parameter: ' + key);
      return value;
    };
    const uwp = String(world.uwp ?? '').toUpperCase();
    const hex = '0123456789ABCDEF';
    const uwpAtmosphere = hex.indexOf(uwp[2]);
    const uwpHydro = hex.indexOf(uwp[3]);
    if (uwp.length < 4 || uwpAtmosphere < 0 || uwpHydro < 0) throw new Error('World UWP is missing valid atmosphere or hydrographics codes.');
    const atmosphere = number('atmosphere_code', uwpAtmosphere, 0, 15);
    const hydro = number('hydrographics_fraction', uwpHydro / 10, 0, 1);
    if (Math.round(atmosphere) !== uwpAtmosphere || Math.abs(hydro - uwpHydro / 10) > 0.000001) {
      throw new Error('Terrain parameters do not match the authoritative world UWP.');
    }
    // Surface-water eligibility comes from the validated UWP itself. The
    // optional generator flag is metadata and must not suppress oceans when
    // it is missing or stale in a preview response.
    const waterAllowed = atmosphere > 0 && hydro > 0;
    const elevationScale = number('elevation_scale_km', 8, 0.1, 100) * 1000;
    const oceanDepth = number('ocean_depth_scale_km', 2, 0.05, 50) * 1000;
    const exaggeration = number('relief_exaggeration', 1, 0.1, 10);
    const mountainFrequency = number('mountain_frequency', 8, 0.1, 100);
    const regionalFrequency = number('regional_frequency', 3, 0.1, 100);
    const continentalFrequency = number('continental_frequency', 1.6, 0.1, 100);
    const detailFrequency = number('detail_frequency', 24, 0.1, 200);
    const warp = number('domain_warp_strength', 0.22, 0, 1);
    const mountainThreshold = number('mountain_threshold', 0.8, 0, 1);
    const hillThreshold = number('hill_threshold', 0.58, 0, 1);
    const spawnLand = source.spawn_land && typeof source.spawn_land === 'object' ? source.spawn_land : null;
    const startingRegionSource = source.starting_region && typeof source.starting_region === 'object' ? source.starting_region : null;
    let startingRegion = null;
    if (startingRegionSource) {
      if (startingRegionSource.model !== 'balanced_land_ocean_v1') throw new Error('Unsupported starting-region terrain model.');
      const targetLandFraction = Number(startingRegionSource.target_land_fraction);
      const radiusKm = Number(startingRegionSource.radius_km);
      const transitionRadiusKm = Number(startingRegionSource.transition_radius_km);
      if (!Number.isFinite(targetLandFraction) || targetLandFraction < 0.4 || targetLandFraction > 0.6
          || !Number.isFinite(radiusKm) || radiusKm < 1 || radiusKm > 50
          || !Number.isFinite(transitionRadiusKm) || transitionRadiusKm <= radiusKm || transitionRadiusKm > 100) {
        throw new Error('Invalid authoritative starting-region terrain parameters.');
      }
      startingRegion = { targetLandFraction, radiusKm, transitionRadiusKm };
    }
    return {
      atmosphere, hydro, waterAllowed,
      continentalFrequency, regionalFrequency, mountainFrequency, detailFrequency, warp,
      mountainThreshold, hillThreshold, spawnLand, startingRegion,
      // Previous conversion produced only tens of metres of broad relief
      // across a planetary landscape. Raise landforms to visible geological scale.
      elevationMetres: THREE.MathUtils.clamp(elevationScale * 0.03 * exaggeration, 120, 1800),
      oceanDepthMetres: THREE.MathUtils.clamp(oceanDepth * 0.012, 40, 700),
      hillHeightMetres: THREE.MathUtils.clamp(elevationScale * 0.009, 45, 260),
      mountainHeightMetres: THREE.MathUtils.clamp(elevationScale * 0.25 * exaggeration, 700, 4200)
    };
  }

  generate({ worldData, detail = 5, wireframe = false, waterConfig = {} } = {}) {
    const world = worldData?.world, geography = worldData?.geography, definition = worldData?.terrain;
    if (!world || !geography || !definition) throw new Error('World, geography, and terrain records are required.');
    if (Number(definition.generator?.version ?? 0) !== 3 || definition.generator?.parameters?.algorithm !== 'core_domain_warped_fractal_v3') {
      throw new Error('Unsupported or mismatched CORE terrain generator version. Expected v3.');
    }
    const seedText = String(definition.world?.terrain_seed ?? '');
    if (!seedText) throw new Error('Authoritative terrain seed is missing.');
    const planetRadiusKm = Number(definition.world?.radius_km ?? geography.planet?.radius_km ?? 0);
    if (!(planetRadiusKm > 0)) throw new Error('Authoritative planetary radius is invalid.');
    if (String(definition.world?.id ?? '') !== String(world.id ?? '') ||
        String(definition.world?.seed ?? '') !== String(world.seed ?? '')) {
      throw new Error('Terrain definition identity does not match the resolved world.');
    }

    const detailLevel = THREE.MathUtils.clamp(Math.round(Number(detail) || 5), 2, 8);
    this.segments = 48 + detailLevel * 12;
    this.seedText = seedText;
    // Hash only converts the server-provided terrain_seed into a numeric lattice
    // key. The seed string itself is not re-derived or replaced.
    this.seed = this.hash(seedText);
    this.parameters = this.resolveParameters(definition, world);
    this.geographyField = this.resolveGeographyField(geography);
    this.climateParameters = worldData?.climate?.parameters ?? {};
    this.resourceProfile = this.resourceGenerator.generate({ worldData, seed: seedText });
    this.wireframe = Boolean(wireframe);
    this.debugNoNearWaterMesh = Boolean(waterConfig.debugNoNearWaterMesh);
    this.debugNoLodWaterMesh = Boolean(waterConfig.debugNoLodWaterMesh);
    const p = this.parameters;
    // Sea level is derived from the authoritative macro geography, not a second browser noise field.
    const waterThreshold = 0;
    const frequency = value => value / 10; // frequency values are cycles per 10 km.
    const coastSpan = 0.34;
    let startingRegionWaterThreshold = waterThreshold;
    const startingRegionRadiusMetres = p.startingRegion ? p.startingRegion.radiusKm * 1000 : 0;
    const startingRegionTransitionMetres = p.startingRegion ? p.startingRegion.transitionRadiusKm * 1000 : 0;
    const waterThresholdAt = () => waterThreshold;
    this.waterThresholdAt = waterThresholdAt;
    this.globalWaterThreshold = waterThreshold;
    this.sampleContinental = (x, z) => {
      const landFraction = p.waterAllowed ? this.sampleGeographyLandFraction(x, z) : 1;
      // Preserve the existing signed-coast convention: negative is ocean,
      // positive is land. The underlying mask comes only from server geography.
      return { continental: 1 - 2 * landFraction, warpX: 0, warpZ: 0 };
    };
    this.sampleHeight = (x, z) => {
      const kmX = x / 1000, kmZ = z / 1000;
      const { continental, warpX, warpZ } = this.sampleContinental(x, z);
      const region = this.noise(kmX * frequency(p.regionalFrequency) + warpX, kmZ * frequency(p.regionalFrequency) + warpZ, 0x519b);
      const broadRelief = this.noise(kmX * frequency(p.continentalFrequency * 0.75), kmZ * frequency(p.continentalFrequency * 0.75), 0x31d7);
      // A secondary regional octave breaks up oversized smooth hills without
      // changing continental placement or the coastline field.
      const subRegion = this.noise(
        kmX * frequency(p.regionalFrequency * 2.4) + warpX * 0.7,
        kmZ * frequency(p.regionalFrequency * 2.4) + warpZ * 0.7,
        0x4f1b
      );
      // Domain-warp the mountain field so ridge systems meander instead of
      // appearing as evenly spaced contour bands.
      const mountainWarpX = this.noise(
        kmX * frequency(p.regionalFrequency * 0.65) + 31.7,
        kmZ * frequency(p.regionalFrequency * 0.65) - 14.2,
        0x7c15
      ) * p.warp * 0.55;
      const mountainWarpZ = this.noise(
        kmX * frequency(p.regionalFrequency * 0.65) - 8.4,
        kmZ * frequency(p.regionalFrequency * 0.65) + 22.9,
        0x8b31
      ) * p.warp * 0.55;
      const ridgeX = kmX * frequency(p.mountainFrequency) + mountainWarpX;
      const ridgeZ = kmZ * frequency(p.mountainFrequency) + mountainWarpZ;
      const ridgeNoise = this.noise(ridgeX, ridgeZ, 0x6a09);
      const ridgeDetail = this.noise(ridgeX * 2.1, ridgeZ * 2.1, 0x6a0b);
      const ridgeRuggedness = this.noise(ridgeX * 4.2, ridgeZ * 4.2, 0x6a0d);
      // Layer a finer ridge octave into the main system so long mountain
      // chains break into irregular spurs and subsidiary peaks.
      const ridges = THREE.MathUtils.clamp(
        (1 - Math.abs(ridgeNoise)) * 0.66
          + (1 - Math.abs(ridgeDetail)) * 0.23
          + (1 - Math.abs(ridgeRuggedness)) * 0.11,
        0,
        1
      );
      const valleyNoise = this.noise(
        kmX * frequency(p.regionalFrequency * 1.35) + warpX * 0.8,
        kmZ * frequency(p.regionalFrequency * 1.35) + warpZ * 0.8,
        0x9e37
      );
      const valleySignal = 1 - THREE.MathUtils.smoothstep(Math.abs(valleyNoise), 0.035, 0.22);
      const mountainRegionNoise = this.noise(
        kmX * frequency(p.continentalFrequency * 0.9) + warpX * 0.45,
        kmZ * frequency(p.continentalFrequency * 0.9) + warpZ * 0.45,
        0x93c5
      );
      const detailNoise = this.noise(kmX * frequency(p.detailFrequency), kmZ * frequency(p.detailFrequency), 0xbb67);
      // Starter-land metadata is not a local tangent-plane radius. Applying
      // its planetary radius around (0, 0) made large values (for example
      // 960 km) classify the entire streamed environment as land, even when
      // canonical geography marks every sampled hex as water. Starter land
      // must be represented in the canonical geography map; this renderer
      // deliberately does not invent a second land mask.
      // Build a continuous signed coastline. The previous binary ocean/land
      // branch put a fixed positive elevation on one side of the threshold and
      // a deep negative value on the other, creating cliff-like shorelines.
      const signedCoast = waterThresholdAt(x, z) - continental;
      const landSignal = !p.waterAllowed
        ? 1
        : THREE.MathUtils.smoothstep(signedCoast, 0, coastSpan);
      const oceanSignal = p.waterAllowed
        ? THREE.MathUtils.smoothstep(-signedCoast, 0, Math.max(0.08, 1 - waterThreshold))
        : 0;
      const blendedLandSignal = landSignal;
      if (p.waterAllowed && signedCoast <= 0) {
        const depth = p.oceanDepthMetres * oceanSignal;
        const seabedVariation = region * 1.4 + detailNoise * 0.35;
        return Math.min(-0.05, -depth + seabedVariation * oceanSignal);
      }
      const mountainRegion = THREE.MathUtils.smoothstep(mountainRegionNoise, -0.42, 0.48);
      const mountainSignal = Math.pow(
        THREE.MathUtils.smoothstep(ridges, Math.max(0.52, p.mountainThreshold - 0.18), 0.96),
        1.42
      ) * mountainRegion;
      const hillSignal = THREE.MathUtils.smoothstep(region, -0.48, 0.58);
      const atmosphereFactor = p.atmosphere >= 10 ? 0.72 : (p.atmosphere <= 1 ? 1.18 : 1);
      // Build a continuous elevation field: broad continental shoulders, rolling
      // regional hills, then narrower ridge systems. Signed noise is retained
      // in the first two layers so valleys remain visible instead of forming
      // thresholded plateaus. Small detail is deliberately subordinate.
      const plains = broadRelief * p.hillHeightMetres * 0.34;
      const hills = region * p.hillHeightMetres * 0.82
        + hillSignal * p.hillHeightMetres * 0.22;
      const rollingDetail = subRegion * p.hillHeightMetres * 0.24;
      const valleyCarve = valleySignal * p.hillHeightMetres * 0.20
        + valleySignal * mountainSignal * p.mountainHeightMetres * 0.08;
      // Give mountain belts a broad foothill shoulder before the stronger
      // ridge uplift, so peaks rise visibly above the surrounding hills.
      const mountainShoulder = mountainRegion * p.mountainHeightMetres * 0.18;
      const mountains = mountainShoulder
        + mountainSignal * p.mountainHeightMetres * atmosphereFactor;
      const detail = detailNoise * Math.min(4, p.hillHeightMetres * 0.12);
      const coastalBase = p.hillHeightMetres * 0.42 * blendedLandSignal;
      // Regional relief varies continuously in world space, not per chunk.
      // Keep the coastline and mountain uplift unchanged.
      const reliefRegion = this.noise(x / 4200, z / 4200, 0x54a31);
      const rollingStrength = THREE.MathUtils.lerp(
        0.35, 1.35, THREE.MathUtils.smoothstep(reliefRegion, -0.55, 0.55)
      );
      const landRelief = (
        (plains + hills + rollingDetail) * rollingStrength
        + mountains + detail - valleyCarve
      ) * blendedLandSignal;
      // Elevation approaches sea level smoothly at the shoreline instead of
      // snapping to a fixed-height land plateau.
      return Math.max(0, coastalBase + landRelief);
    };
    // No local land/ocean balancing: the canonical geography mask remains authoritative.

    this.sampleTerrainProfile = (x, z) => {
      const continental = this.sampleContinental(x, z).continental;
      const signedCoast = waterThresholdAt(x, z) - continental;
      const landSignal = !p.waterAllowed ? 1 : THREE.MathUtils.smoothstep(signedCoast, 0, coastSpan);
      return {
        continental,
        signedCoast,
        landSignal,
        height: this.sampleHeight(x, z)
      };
    };
    this.planetRadiusMetres = planetRadiusKm * 1000;
    this.groundHeightAt = (x, z) => this.surfaceHeightAt(Number(x) || 0, Number(z) || 0);

    this.disposeCurrent();
    this.cachePlanetId=[String(world.id??''),String(world.seed??''),seedText,String(worldData?.universe?.seed??'')].join(':');
    this.cacheVariant=['v'+Number(definition.generator?.version??0),'canonical-geography-v4-uniform-chunk-edges','geography-'+this.hash(JSON.stringify(geography?.map ?? {})),'terrain-parameters-'+this.hash(JSON.stringify(definition.generator?.parameters ?? {})),'uwp-'+String(world.uwp??''),'detail-'+detailLevel,'segments-'+this.segments,'width-'+this.chunkWidth,'biome-v3-climate-drying','climate-'+String(worldData?.climate?.parameters?.mean_surface_temperature_c??'default')].join('|');
    this.terrainMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true, wireframe: this.wireframe });
    // A deterministic, animated cloud-shadow field is evaluated in the terrain
    // shader, so streamed and cached chunks receive identical moving shadows.
    this.terrainMaterial.userData.cloudShadowUniforms = {
      uCloudShadowCoverage: { value: 0 },
      uCloudShadowStrength: { value: 0 },
      uCloudShadowTime: { value: 0 },
      uCloudShadowWind: { value: new THREE.Vector2(1, 0) },
      uCloudShadowDrift: { value: 0.0 },
      uCloudShadowOffset: { value: new THREE.Vector2(0, 0) }
    };
    this.terrainMaterial.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.terrainMaterial.userData.cloudShadowUniforms);
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vCoreCloudWorldPosition;'
      ).replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvCoreCloudWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCoreCloudWorldPosition;
        uniform float uCloudShadowCoverage;
        uniform float uCloudShadowStrength;
        uniform float uCloudShadowTime;
        uniform vec2 uCloudShadowWind;
        uniform float uCloudShadowDrift;
        uniform vec2 uCloudShadowOffset;
        float coreCloudHash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float coreCloudNoise(vec2 p) {
          vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(coreCloudHash(i),coreCloudHash(i+vec2(1.0,0.0)),f.x),
                     mix(coreCloudHash(i+vec2(0.0,1.0)),coreCloudHash(i+vec2(1.0,1.0)),f.x),f.y);
        }`
      ).replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uCloudShadowStrength > 0.001 && uCloudShadowCoverage > 0.015) {
          vec2 shadowUv = (vCoreCloudWorldPosition.xz + uCloudShadowOffset
            - uCloudShadowWind * uCloudShadowTime * uCloudShadowDrift) * 0.00022;
          float cloudField = 0.58*coreCloudNoise(shadowUv)
            + 0.27*coreCloudNoise(shadowUv*2.05+7.1)
            + 0.15*coreCloudNoise(shadowUv*4.1-3.7);
          // Keep terrain shadows aligned with the empirically calibrated cloud deck.
          float shadowCoverage = clamp(uCloudShadowCoverage,0.0,0.96);
          float cloudThreshold = mix(0.91,0.36,shadowCoverage)-0.1853*shadowCoverage;
          float cloudMask = smoothstep(cloudThreshold,cloudThreshold+0.16,cloudField);
          float shadow = 1.0 - cloudMask * uCloudShadowStrength;
          diffuseColor.rgb *= shadow;
        }`
      );
    };
    this.terrainMaterial.customProgramCacheKey = () => 'core-cloud-shadow-v1';
    // Rendering logic stays in GLSL; visual tuning is supplied by external JSON.
    const waterSettings = {
      shallowColor: '#2389a8', deepColor: '#073b63', shallowTint: '#55b9bd',
      shallowTintStrength: 0.14, shallowTintDepthEnd: 5, depthColorStart: 1, depthColorEnd: 90,
      opacityShallow: 0.9, opacityDeep: 0.97, opacityDepthStart: 0.25, opacityDepthEnd: 18,
      reflectionStrength: 0.32, reflectionDepthStart: 3, reflectionDepthEnd: 18,
      waveDistanceStart: 1400, waveDistanceEnd: 4200,
      waveFrequency1: 0.055, waveFrequency2: 0.039, waveFrequency3: 0.022,
      waveSpeed1: 0.82, waveSpeed2: -0.61, waveSpeed3: 0.43,
      waveAmplitude1: 0.62, waveAmplitude2: 0.38, waveAmplitude3: 0.22,
      foamOpacity: 0.95, foamEdgeStart: 0.08, foamEdgeEnd: 0.65,
      ...waterConfig
    };
    const waterColor = key => new THREE.Color(waterSettings[key]);
    const meanSurfaceTemperature = Number(this.climateParameters?.mean_surface_temperature_c ?? 12);
    const freezeFactor = THREE.MathUtils.smoothstep(-meanSurfaceTemperature, -1, 12);
    this.waterMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uUnderwater: { value: 0 }, uFreeze: { value: freezeFactor }, uAtmosphereCode: { value: Number(this.parameters?.atmosphere ?? 0) },
        uSunDirection: { value: new THREE.Vector3(-0.42, 0.82, 0.38).normalize() },
        uSkyReflection: { value: null }, uReflectionReady: { value: 0 }, uTime: { value: 0 },
        uShallowColor: { value: waterColor('shallowColor') }, uDeepColor: { value: waterColor('deepColor') },
        uShallowTint: { value: waterColor('shallowTint') }, uShallowTintStrength: { value: waterSettings.shallowTintStrength },
        uShallowTintDepthEnd: { value: waterSettings.shallowTintDepthEnd },
        uDepthColorStart: { value: waterSettings.depthColorStart }, uDepthColorEnd: { value: waterSettings.depthColorEnd },
        uOpacityShallow: { value: waterSettings.opacityShallow }, uOpacityDeep: { value: waterSettings.opacityDeep },
        uOpacityDepthStart: { value: waterSettings.opacityDepthStart }, uOpacityDepthEnd: { value: waterSettings.opacityDepthEnd },
        uReflectionStrength: { value: waterSettings.reflectionStrength },
        uReflectionDepthStart: { value: waterSettings.reflectionDepthStart }, uReflectionDepthEnd: { value: waterSettings.reflectionDepthEnd },
        uWaveDistanceStart: { value: waterSettings.waveDistanceStart }, uWaveDistanceEnd: { value: waterSettings.waveDistanceEnd },
        uWaveFrequency1: { value: waterSettings.waveFrequency1 }, uWaveFrequency2: { value: waterSettings.waveFrequency2 },
        uWaveFrequency3: { value: waterSettings.waveFrequency3 }, uWaveSpeed1: { value: waterSettings.waveSpeed1 },
        uWaveSpeed2: { value: waterSettings.waveSpeed2 }, uWaveSpeed3: { value: waterSettings.waveSpeed3 },
        uWaveAmplitude1: { value: waterSettings.waveAmplitude1 }, uWaveAmplitude2: { value: waterSettings.waveAmplitude2 },
        uWaveAmplitude3: { value: waterSettings.waveAmplitude3 }, uFoamOpacity: { value: waterSettings.foamOpacity },
        uFoamEdgeStart: { value: waterSettings.foamEdgeStart }, uFoamEdgeEnd: { value: waterSettings.foamEdgeEnd },
        uDebugNoReflection: { value: waterSettings.debugNoReflection ? 1 : 0 },
        uDebugNoFoam: { value: waterSettings.debugNoFoam ? 1 : 0 },
        uDebugNoDepthColor: { value: waterSettings.debugNoDepthColor ? 1 : 0 },
        uDebugNoSurfaceNoise: { value: waterSettings.debugNoSurfaceNoise ? 1 : 0 }
      },
      vertexShader: `attribute float depth;
        uniform float uTime; uniform float uFreeze;
        uniform float uWaveDistanceStart, uWaveDistanceEnd;
        uniform float uWaveFrequency1, uWaveFrequency2, uWaveFrequency3;
        uniform float uWaveSpeed1, uWaveSpeed2, uWaveSpeed3;
        uniform float uWaveAmplitude1, uWaveAmplitude2, uWaveAmplitude3;
        varying float vDepth; varying vec3 vWorld; varying vec3 vNormal;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          float waveFade = 1.0 - smoothstep(uWaveDistanceStart, uWaveDistanceEnd, distance(cameraPosition, world.xyz));
          float p1 = world.x * uWaveFrequency1 + uTime * uWaveSpeed1;
          float p2 = world.z * uWaveFrequency2 + uTime * uWaveSpeed2;
          float p3 = (world.x + world.z) * uWaveFrequency3 + uTime * uWaveSpeed3;
          waveFade *= smoothstep(0.0, 3.0, depth) * (1.0-uFreeze);
          world.y += (sin(p1) * uWaveAmplitude1 + sin(p2) * uWaveAmplitude2 + sin(p3) * uWaveAmplitude3) * waveFade;
          float dx = (cos(p1) * 0.0341 + cos(p3) * 0.00484) * waveFade;
          float dz = (cos(p2) * 0.01482 + cos(p3) * 0.00484) * waveFade;
          vNormal = normalize(vec3(-dx, 1.0, -dz));
          vDepth = depth; vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
        fragmentShader: `uniform float uUnderwater; uniform float uTime; uniform float uFreeze; uniform float uAtmosphereCode;
        uniform samplerCube uSkyReflection; uniform float uReflectionReady;
        uniform vec3 uSunDirection;
        uniform vec3 uShallowColor, uDeepColor, uShallowTint;
        uniform float uShallowTintStrength, uShallowTintDepthEnd, uDepthColorStart, uDepthColorEnd;
        uniform float uOpacityShallow, uOpacityDeep, uOpacityDepthStart, uOpacityDepthEnd;
        uniform float uReflectionStrength, uReflectionDepthStart, uReflectionDepthEnd;
        uniform float uFoamOpacity, uFoamEdgeStart, uFoamEdgeEnd;
        uniform float uDebugNoReflection, uDebugNoFoam, uDebugNoDepthColor, uDebugNoSurfaceNoise;
        varying float vDepth; varying vec3 vWorld; varying vec3 vNormal;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x),
                     mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), f.x), f.y);
        }
        void main() {
          if (vDepth <= 0.02) discard;
          vec2 p = vWorld.xz;
          float n = noise(p*0.12 + vec2(uTime*0.10, -uTime*0.07));
          float fine = noise(p*0.38 + vec2(-uTime*0.13, uTime*0.09));
          float surfaceNoise = 1.0 - uDebugNoSurfaceNoise;
          float depthFactor = smoothstep(uDepthColorStart, uDepthColorEnd, vDepth) * (1.0-uDebugNoDepthColor);
          vec3 water = mix(uShallowColor, uDeepColor, depthFactor);
          if (uDebugNoDepthColor > 0.5) water = uShallowColor;
          vec3 iceColor = mix(vec3(0.58,0.72,0.77), vec3(0.88,0.94,0.96), depthFactor*0.55);
          water = mix(water, iceColor, uFreeze);
          vec3 normal = normalize(vNormal + vec3((n-0.5)*0.12, 0.0, (fine-0.5)*0.12) * surfaceNoise);
          vec3 viewDir = normalize(cameraPosition - vWorld);
          float fresnel = 0.035 + 0.965*pow(1.0-max(dot(normal,viewDir),0.0),5.0);
          vec3 sky = textureCube(uSkyReflection, reflect(-viewDir,normal)).rgb;
          // Keep shallow water luminous rather than mirroring a dark horizon.
          float reflectionStrength = uReflectionStrength * mix(0.72, 1.0, smoothstep(uReflectionDepthStart, uReflectionDepthEnd, vDepth));
          water = mix(water, sky, fresnel*uReflectionReady*reflectionStrength*(1.0-uDebugNoReflection));
          float spec = pow(max(dot(reflect(-normalize(uSunDirection), normal), viewDir), 0.0), 90.0);
          water += vec3(1.0,0.90,0.68)*spec*0.45*(1.0-uDebugNoSurfaceNoise);
          // Foam is confined to the configured shoreline depth band. Do not
          // add a second fixed-depth ribbon: that produced a broad white strip
          // several feet offshore which the editor controls could not remove.
          float foamEnd = max(uFoamEdgeStart + 0.001, uFoamEdgeEnd);
          float edge = 1.0-smoothstep(uFoamEdgeStart, foamEnd, vDepth);
          float foam = edge * smoothstep(0.28,0.68,fine) * 0.75 * uFoamOpacity * (1.0-uFreeze) * (1.0-uDebugNoFoam);
          float glints = smoothstep(0.78,0.94,n)*smoothstep(0.55,0.85,fine)*0.18 * (1.0-uDebugNoFoam) * surfaceNoise;
          // Tint only the immediate shoreline shallows. This is deliberately
          // independent of the broad shallow/deep water color transition.
          float shallowCoverage = 1.0 - smoothstep(0.0, max(0.1, uShallowTintDepthEnd), vDepth);
          water = mix(water, uShallowTint, shallowCoverage * uShallowTintStrength * (1.0-uDebugNoDepthColor));
          // Foam strength controls both its visible whiteness and opacity.
          water = mix(water, vec3(0.83,0.98,0.95), max(foam,glints));
          float opacity = mix(uOpacityShallow,uOpacityDeep,smoothstep(uOpacityDepthStart,uOpacityDepthEnd,vDepth));
          opacity = mix(opacity, 0.96, uFreeze);
          opacity = mix(opacity, 1.0, foam) * smoothstep(0.02,0.35,vDepth);
          water = mix(water, vec3(0.015,0.018,0.02), uUnderwater*0.55);
          opacity = mix(opacity, 0.18, uUnderwater);
          if (uAtmosphereCode < 0.5) { water = vec3(0.0); opacity = 1.0; foam = 0.0; spec = 0.0; }
          gl_FragColor = vec4(water, opacity);
        }`
    });
    const group = new THREE.Group();
    group.name = 'CORE_Environment';
    this.environmentGroup = this.mesh = group;
    this.scene.add(group);

    // Use the already-resolved authoritative UWP parameters. The world record's
    // display UWP is not guaranteed to be present in every environment response.
    const vegetationAllowed = p.atmosphere >= 4 && p.atmosphere <= 9
      && p.hydro > 0 && p.waterAllowed
      && Number(this.climateParameters?.mean_surface_temperature_c ?? 12) > -5;
    this.grass = new GrassSystem(this.scene, this);
    this.grass.setEnabled(vegetationAllowed);

    const beacon = new THREE.Group();
    beacon.name = 'CORE_Scale_Reference_Beacon';
    const metal = new THREE.MeshStandardMaterial({ color: 0xb9c4c0, metalness: .65, roughness: .32 });
    const glow = new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: 0xa85a16, emissiveIntensity: 1.6 });
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, .5, 8), metal);
    foot.position.y = .25;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.22, .3, 4, 8), metal);
    pole.position.y = 2.5;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(.7, 10, 8), glow);
    lamp.position.y = 4.85;
    beacon.add(foot, pole, lamp);
    beacon.position.y = this.surfaceHeightAt(0, 0);
    group.add(beacon);
    this.referenceGroup = beacon;

    this.metrics = {
      vertices: 0, triangles: 0, segments: this.segments, detailLevel,
      minElevation: 0, maxElevation: 0, planetRadiusKm,
      playableWidthMetres: this.chunkWidth * (this.chunkRadius * 2 + 1),
      chunkWidthMetres: this.chunkWidth, loadedWidthMetres: 0, loadedChunks: 0,
      referenceMarkerHeight: 5.55, unit: 'metre', seed: seedText,
      terrainGeneratorVersion: Number(definition.generator?.version ?? 0),
      resourceProfileVersion: this.resourceProfile.version,
      resourceCount: this.resourceProfile.resources.length,
      resourceProfile: this.resourceProfile,
      uwp: String(world.uwp ?? ''),
      hydrographicsFraction: p.hydro,
      atmosphereCode: p.atmosphere,
      model: 'core_domain_warped_fractal_terrain_v3',
      distantRings: 6, horizonDistanceMetres: 160000
    };
    this.updateStreaming(0, 0);
    return this.metrics;
  }

  update(timeSeconds) {
    this.grass?.update(timeSeconds);
    if (this.waterMaterial?.uniforms?.uTime) {
      this.waterMaterial.uniforms.uTime.value = Number(timeSeconds) || 0;
    }
  }

  setWireframe(enabled) {
    this.wireframe = Boolean(enabled);
    if (this.terrainMaterial) this.terrainMaterial.wireframe = this.wireframe;
  }

  dispose() { this.disposeCurrent(); }
}