import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SphericalTerrainGenerator } from '../../public/assets/js/environment/SphericalTerrain.js';

function fixture() {
  return {
    world: { id: 'WLD-TEST', name: 'Test World', size: 5, uwp: 'B59A31F0', type: 'terrestrial' },
    geography: { planet: { radius_km: 4000 } },
    terrain: { world: { terrain_seed: 'a'.repeat(64), radius_km: 4000 } }
  };
}

test('stage-one terrain generation is deterministic for the same world seed', () => {
  const a = new SphericalTerrainGenerator(new THREE.Scene());
  const b = new SphericalTerrainGenerator(new THREE.Scene());
  const ma = a.generate({ worldData: fixture(), detail: 3 });
  const mb = b.generate({ worldData: fixture(), detail: 3 });
  assert.equal(ma.seed, mb.seed);
  assert.deepEqual(
    Array.from(a.terrainGeometry.getAttribute('position').array),
    Array.from(b.terrainGeometry.getAttribute('position').array)
  );
  a.dispose();
  b.dispose();
});

test('stage-one scene creates metre-scale terrain and a visible scale beacon', () => {
  const scene = new THREE.Scene();
  const generator = new SphericalTerrainGenerator(scene);
  const metrics = generator.generate({ worldData: fixture(), detail: 4 });
  assert.equal(metrics.unit, 'metre');
  assert.equal(metrics.chunkWidthMetres, 600);
  assert.equal(metrics.playableWidthMetres, 1800);
  assert.equal(metrics.loadedWidthMetres, 1800);
  assert.equal(metrics.loadedChunks, 9);
  assert.equal(metrics.planetRadiusKm, 4000);
  assert.ok(metrics.triangles > 10000);
  assert.ok(metrics.maxElevation - metrics.minElevation > 10);
  assert.ok(generator.mesh.getObjectByName('CORE_Terrain'));
  assert.ok(scene.getObjectByName('CORE_Scale_Reference_Beacon'));
  assert.equal(generator.groundHeightAt(0, 0), generator.referenceGroup.position.y);
  generator.dispose();
});

test('terrain streams neighbouring chunks as the player travels', () => {
  const generator = new SphericalTerrainGenerator(new THREE.Scene());
  generator.generate({ worldData: fixture(), detail: 3 });
  assert.equal(generator.chunks.size, 9);
  const initialKeys = new Set(generator.chunks.keys());
  generator.updateStreaming(650, 0);
  assert.equal(generator.chunks.size, 9);
  assert.ok(![...initialKeys].every(key => generator.chunks.has(key)));
  assert.ok(generator.chunks.has('2,-1'));
  const leftChunk = generator.chunks.get('0,0').geometry.getAttribute('position');
  const rightChunk = generator.chunks.get('1,0').geometry.getAttribute('position');
  const row = Math.floor(generator.segments / 2);
  const leftEdgeIndex = row * (generator.segments + 1) + generator.segments;
  const rightEdgeIndex = row * (generator.segments + 1);
  assert.equal(leftChunk.getY(leftEdgeIndex), rightChunk.getY(rightEdgeIndex));
  generator.dispose();
});

test('terrain detail changes geometry density', () => {
  const low = new SphericalTerrainGenerator(new THREE.Scene());
  const high = new SphericalTerrainGenerator(new THREE.Scene());
  const lowMetrics = low.generate({ worldData: fixture(), detail: 2 });
  const highMetrics = high.generate({ worldData: fixture(), detail: 8 });
  assert.ok(highMetrics.vertices > lowMetrics.vertices);
  assert.ok(highMetrics.triangles > lowMetrics.triangles);
  low.dispose();
  high.dispose();
});

test('generator rejects incomplete authoritative world data', () => {
  const generator = new SphericalTerrainGenerator(new THREE.Scene());
  assert.throws(() => generator.generate({ worldData: {} }), /required/);
  generator.dispose();
});
