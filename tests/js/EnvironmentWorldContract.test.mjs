import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWorldContract } from '../../public/assets/js/environment/EnvironmentWorldContract.js';

function fixture() {
  const world = { id: 'WLD-TEST', seed: 'WLD-SEED', uwp: 'B9550000' };
  const terrainSeed = 'a'.repeat(64);
  const geographyFingerprint = 'b'.repeat(24);
  return {
    schema_version: 3,
    world,
    environment_contract: {
      version: 1,
      fingerprint: 'c'.repeat(64),
      identity: {
        world_id: world.id,
        world_seed: world.seed,
        uwp: world.uwp,
        terrain_seed: terrainSeed,
        geography_fingerprint: geographyFingerprint
      }
    },
    environment: {
      uwp: world.uwp,
      atmosphere_code: 5,
      hydrographics_code: 5,
      surface_hydrographics_fraction: 0.5
    },
    geography: {
      world: { id: world.id, seed: world.seed },
      generation_fingerprint: geographyFingerprint
    },
    terrain: {
      world: { id: world.id, seed: world.seed, terrain_seed: terrainSeed },
      generator: { parameters: { atmosphere_code: 5, hydrographics_fraction: 0.5 } }
    },
    climate: {
      world: { id: world.id, seed: world.seed },
      parameters: { atmosphere_code: 5, hydrographics_fraction: 0.5 }
    }
  };
}

test('accepts a consistent canonical planetary environment contract', () => {
  const data = fixture();
  assert.equal(validateWorldContract(data), data);
});

test('rejects a payload whose UWP differs from its environment profile', () => {
  const data = fixture();
  data.world.uwp = 'B9B40000';
  assert.throws(() => validateWorldContract(data), /identity does not match/);
});

test('rejects geography, terrain or climate data from another world', () => {
  for (const section of ['geography', 'terrain', 'climate']) {
    const data = fixture();
    data[section].world.seed = 'OTHER-SEED';
    assert.throws(() => validateWorldContract(data), new RegExp(section + ' data belongs'));
  }
});

test('rejects inconsistent atmosphere and hydrographics values', () => {
  const data = fixture();
  data.terrain.generator.parameters.atmosphere_code = 11;
  assert.throws(() => validateWorldContract(data), /disagree/);
});

test('rejects old or unversioned endpoint payloads', () => {
  const data = fixture();
  data.schema_version = 2;
  assert.throws(() => validateWorldContract(data), /Unsupported CORE environment contract/);
});
