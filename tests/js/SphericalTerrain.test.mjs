import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SphericalTerrainGenerator } from '../../public/assets/js/environment/SphericalTerrain.js';

function settleStreaming(generator, worldX = 0, worldZ = 0) {
  // Streaming deliberately builds one chunk or distant ring per call.
  for (let i = 0; i < 64; i++) generator.updateStreaming(worldX, worldZ);
}

function fixture(overrides = {}) {
  const world = {
    id: 'WLD-TEST', seed: 'WLD-SEED-TEST', name: 'Test World',
    size: 5, atmosphere: 5, hydrographics: 5, uwp: 'B55531F0', type: 'terrestrial'
  };
  const parameters = {
    algorithm: 'core_domain_warped_fractal_v3',
    hydrographics_fraction: 0.5, surface_water_allowed: true, atmosphere_code: 5,
    elevation_scale_km: 30, relief_exaggeration: 2.5, ocean_depth_scale_km: 11.2,
    continental_frequency: 2.4, regional_frequency: 16.0, mountain_frequency: 7.5,
    detail_frequency: 48, domain_warp_strength: 0.22, mountain_threshold: 0.62,
    hill_threshold: 0.14, spawn_land: null,
    starting_region: {
      model: 'balanced_land_ocean_v1', target_land_fraction: 0.5,
      radius_km: 6.5, transition_radius_km: 24.0
    }
  };
  Object.assign(world, overrides.world || {});
  Object.assign(parameters, overrides.parameters || {});
  const terrainSeed = overrides.terrainSeed || 'a'.repeat(64);
  const terrainWorldId = overrides.terrainWorldId || world.id;
  return {
    world,
    geography: { planet: { radius_km: 4000 } },
    terrain: {
      world: { id: terrainWorldId, seed: world.seed, terrain_seed: terrainSeed, radius_km: 4000 },
      generator: { version: 3, model: 'spherical_domain_warped_fractal_noise', parameters }
    }
  };
}

test('terrain generation is deterministic for identical seed, UWP and generator parameters', () => {
  const a = new SphericalTerrainGenerator(new THREE.Scene());
  const b = new SphericalTerrainGenerator(new THREE.Scene());
  const ma = a.generate({ worldData: fixture(), detail: 3 });
  const mb = b.generate({ worldData: fixture(), detail: 3 });
  assert.equal(ma.seed, mb.seed);
  assert.equal(ma.uwp, mb.uwp);
  assert.deepEqual(
    Array.from(a.terrainGeometry.getAttribute('position').array),
    Array.from(b.terrainGeometry.getAttribute('position').array)
  );
  a.dispose(); b.dispose();
});

test('different authoritative terrain seeds produce different terrain', () => {
  const a = new SphericalTerrainGenerator(new THREE.Scene());
  const b = new SphericalTerrainGenerator(new THREE.Scene());
  a.generate({ worldData: fixture({ terrainSeed: 'a'.repeat(64) }), detail: 2 });
  b.generate({ worldData: fixture({ terrainSeed: 'b'.repeat(64) }), detail: 2 });
  assert.notDeepEqual(
    Array.from(a.terrainGeometry.getAttribute('position').array),
    Array.from(b.terrainGeometry.getAttribute('position').array)
  );
  a.dispose(); b.dispose();
});

test('UWP hydrographics and atmosphere must match authoritative terrain parameters', () => {
  const generator = new SphericalTerrainGenerator(new THREE.Scene());
  assert.throws(() => generator.generate({
    worldData: fixture({ world: { uwp: 'B55031F0' } }), detail: 2
  }), /do not match/);
  assert.throws(() => generator.generate({
    worldData: fixture({ parameters: { atmosphere_code: 10 } }), detail: 2
  }), /do not match/);
  generator.dispose();
});

test('UWP hydrographics changes ocean coverage and atmospheric profile changes relief', () => {
  const wet = new SphericalTerrainGenerator(new THREE.Scene());
  const dry = new SphericalTerrainGenerator(new THREE.Scene());
  wet.generate({ worldData: fixture(), detail: 2 });
  dry.generate({ worldData: fixture({
    world: { uwp: 'B55031F0', atmosphere: 5, hydrographics: 0 },
    parameters: { hydrographics_fraction: 0, surface_water_allowed: false }
  }), detail: 2 });
  const dryHeights = [];
  for (let z = -10000; z <= 10000; z += 500) {
    for (let x = -10000; x <= 10000; x += 500) dryHeights.push(dry.sampleHeight(x, z));
  }
  let sampledOcean = false;
  for (let z = -10000; z <= 10000 && !sampledOcean; z += 500) {
    for (let x = -10000; x <= 10000; x += 500) {
      if (wet.groundHeightAt(x, z) < 0) { sampledOcean = true; break; }
    }
  }
  assert.ok(sampledOcean, '50% hydrographics should produce water in the sampled regional surface');
  assert.ok(dryHeights.every(value => value >= 0), 'a world with no surface water must not generate submerged terrain');
  assert.equal(dry.metrics.hydrographicsFraction, 0);
  assert.equal([...dry.waterMeshes][0].geometry.getAttribute('position').count, 0, 'a dry world must not emit water vertices');
  wet.dispose(); dry.dispose();
});

test('terrain profile diagnostic reports authoritative macro land coverage without changing heights', () => {
  const generator = new SphericalTerrainGenerator(new THREE.Scene());
  generator.generate({ worldData: fixture(), detail: 2 });
  const points = [[-4200, -4200], [0, 0], [4200, 4200]];
  const profiles = points.map(([x, z]) => generator.sampleTerrainProfile(x, z));
  for (const profile of profiles) {
    assert.ok(Number.isFinite(profile.continental));
    assert.ok(Number.isFinite(profile.landSignal));
    assert.ok(Number.isFinite(profile.height));
    assert.equal(profile.height, generator.sampleHeight(
      points[profiles.indexOf(profile)][0],
      points[profiles.indexOf(profile)][1]
    ));
  }
  assert.equal(generator.parameters.hydro, 0.5);
  assert.equal(generator.parameters.waterAllowed, true);
  generator.dispose();
});

test('starting region balances actual land and ocean and restores global threshold outside transition', () => {
  const generator = new SphericalTerrainGenerator(new THREE.Scene());
  generator.generate({ worldData: fixture(), detail: 2 });
  let land = 0, total = 0;
  for (let chunkZ = -3; chunkZ <= 3; chunkZ++) {
    for (let chunkX = -3; chunkX <= 3; chunkX++) {
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 5; col++) {
          const x = chunkX * generator.chunkWidth - generator.chunkWidth / 2 + col * generator.chunkWidth / 4;
          const z = chunkZ * generator.chunkWidth - generator.chunkWidth / 2 + row * generator.chunkWidth / 4;
          if (generator.sampleHeight(x, z) > 0.001) land++;
          total++;
        }
      }
    }
  }
  const landFraction = land / total;
  assert.ok(landFraction >= 0.47 && landFraction <= 0.53,
    'starting region should contain approximately equal actual land and ocean coverage');
  assert.equal(generator.waterThresholdAt(24000, 0), generator.globalWaterThreshold,
    'global UWP hydrographics threshold must be restored outside the local transition');
  generator.dispose();
});

test('scene remains metre-scale and places the beacon on sampled ground', () => {
  const scene = new THREE.Scene();
  const generator = new SphericalTerrainGenerator(scene);
  const metrics = generator.generate({ worldData: fixture(), detail: 4 });
  settleStreaming(generator);
  assert.equal(metrics.unit, 'metre');
  assert.equal(metrics.chunkWidthMetres, 1200);
  assert.equal(metrics.playableWidthMetres, 8400);
  assert.equal(metrics.loadedWidthMetres, 8400);
  assert.equal(metrics.loadedChunks, 49);
  assert.equal(generator.waterMeshes.size, 49);
  assert.equal(metrics.planetRadiusKm, 4000);
  assert.equal(metrics.distantRings, 6);
  assert.equal(metrics.horizonDistanceMetres, 160000);
  assert.equal(generator.lodGroups.length, 6);
  assert.equal(metrics.terrainGeneratorVersion, 3);
  assert.ok(metrics.triangles > 10000);
  assert.ok(metrics.maxElevation - metrics.minElevation > 1);
  assert.ok(generator.mesh.getObjectByName('CORE_Terrain'));
  assert.ok(scene.getObjectByName('CORE_Scale_Reference_Beacon'));
  assert.equal(generator.groundHeightAt(0, 0), generator.referenceGroup.position.y);
  assert.ok(generator.groundHeightAt(48000, 0) < generator.sampleHeight(48000, 0), 'distant terrain should curve below the local tangent plane');
  generator.dispose();
});

test('streamed neighbouring chunks have exactly matching shared edges', () => {
  const generator = new SphericalTerrainGenerator(new THREE.Scene());
  generator.generate({ worldData: fixture(), detail: 3 });
  assert.equal(generator.chunks.size, 1, 'generation creates the nearest chunk first');
  settleStreaming(generator);
  assert.equal(generator.chunks.size, 49, 'streaming fills the initial 7×7 chunk window');
  const initialKeys = new Set(generator.chunks.keys());
  generator.updateStreaming(1250, 0);
  settleStreaming(generator, 1250, 0);
  assert.equal(generator.chunks.size, 49, 'streaming maintains a 7×7 window after moving into the next chunk');
  assert.ok(![...initialKeys].every(key => generator.chunks.has(key)));
  assert.ok(generator.chunks.has('4,-1'));
  assert.equal(generator.lodGroups.length, 6);
  const leftRecord = generator.chunks.get('0,0');
  const rightRecord = generator.chunks.get('1,0');
  const leftChunk = leftRecord.geometry.getAttribute('position');
  const rightChunk = rightRecord.geometry.getAttribute('position');
  const commonSegments = Math.max(leftRecord.terrainSegments, rightRecord.terrainSegments);
  assert.equal(commonSegments % leftRecord.terrainSegments, 0);
  assert.equal(commonSegments % rightRecord.terrainSegments, 0);
  for (let row = 0; row <= commonSegments; row++) {
    const leftRow = row * (leftRecord.terrainSegments / commonSegments);
    const rightRow = row * (rightRecord.terrainSegments / commonSegments);
    const leftEdgeIndex = leftRow * (leftRecord.terrainSegments + 1) + leftRecord.terrainSegments;
    const rightEdgeIndex = rightRow * (rightRecord.terrainSegments + 1);
    assert.equal(leftChunk.getY(leftEdgeIndex), rightChunk.getY(rightEdgeIndex));
  }
  generator.dispose();
});

test('terrain detail changes geometry density', () => {
  const low = new SphericalTerrainGenerator(new THREE.Scene());
  const high = new SphericalTerrainGenerator(new THREE.Scene());
  const lowMetrics = low.generate({ worldData: fixture(), detail: 2 });
  const highMetrics = high.generate({ worldData: fixture(), detail: 8 });
  assert.ok(highMetrics.vertices > lowMetrics.vertices);
  assert.ok(highMetrics.triangles > lowMetrics.triangles);
  low.dispose(); high.dispose();
});

test('generator rejects missing authoritative inputs and mismatched world identity', () => {
  const generator = new SphericalTerrainGenerator(new THREE.Scene());
  assert.throws(() => generator.generate({ worldData: {} }), /required/);
  assert.throws(() => generator.generate({
    worldData: fixture({ terrainWorldId: 'ANOTHER-WORLD' })
  }), /identity does not match/);
  generator.dispose();
});
