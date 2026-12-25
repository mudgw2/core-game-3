/**
 * Validates the server-owned planetary environment contract before any
 * rendering subsystem is allowed to consume the payload.
 */
export function validateWorldContract(data) {
  if (Number(data?.schema_version) !== 3 || Number(data?.environment_contract?.version) !== 1) {
    throw new Error('Unsupported CORE environment contract. Expected schema v3 / contract v1.');
  }
  const world = data.world;
  const contract = data.environment_contract;
  const identity = contract.identity || {};
  const sections = ['geography', 'terrain', 'climate'];
  if (!world?.id || !world?.seed || !/^[A-EX][0-9A-F]{7}$/.test(String(world.uwp || ''))) {
    throw new Error('Canonical world identity or UWP is invalid.');
  }
  if (identity.world_id !== world.id || identity.world_seed !== world.seed || identity.uwp !== world.uwp) {
    throw new Error('Environment contract identity does not match the selected world.');
  }
  for (const name of sections) {
    const sectionWorld = data[name]?.world;
    if (sectionWorld?.id !== world.id || sectionWorld?.seed !== world.seed) {
      throw new Error('Environment ' + name + ' data belongs to a different world or seed.');
    }
  }
  if (identity.geography_fingerprint !== data.geography?.generation_fingerprint
      || identity.terrain_seed !== data.terrain?.world?.terrain_seed) {
    throw new Error('Environment contract fingerprints do not match geography or terrain data.');
  }
  const atmosphere = Number.parseInt(world.uwp[2], 16);
  const hydrographics = Number.parseInt(world.uwp[3], 16);
  const environment = data.environment || {};
  const terrainParameters = data.terrain?.generator?.parameters || {};
  const climateParameters = data.climate?.parameters || {};
  if (environment.uwp !== world.uwp
      || Number(environment.atmosphere_code) !== atmosphere
      || Number(environment.hydrographics_code) !== hydrographics
      || Number(terrainParameters.atmosphere_code) !== atmosphere
      || Math.abs(Number(terrainParameters.hydrographics_fraction) - Number(environment.surface_hydrographics_fraction)) > 0.000001
      || Number(climateParameters.atmosphere_code) !== atmosphere
      || Math.abs(Number(climateParameters.hydrographics_fraction) - Number(environment.surface_hydrographics_fraction)) > 0.000001) {
    throw new Error('UWP atmosphere or hydrographics values disagree between environment, terrain and climate.');
  }
  if (typeof contract.fingerprint !== 'string' || contract.fingerprint.length !== 64) {
    throw new Error('Environment contract fingerprint is missing or malformed.');
  }
  return data;
}
