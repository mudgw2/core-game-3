import { validateWorldContract } from './EnvironmentWorldContract.js';
import { createPlanetaryCesiumRenderer } from './PlanetaryCesiumRenderer.js';

const byId = (id) => document.getElementById(id);
const status = byId('world-status');
const engine = byId('engine-readout');
const errorPanel = byId('environment-error');
const resolveButton = byId('resolve-world');
let planetaryRenderer = null;

function setText(id, value) {
  const node = byId(id);
  if (node) node.textContent = value == null || value === '' ? '—' : String(value);
}

function showError(error) {
  const message = error instanceof Error ? error.message : String(error);
  status.textContent = 'CORE WORLD / RENDERER INITIALIZATION FAILED';
  engine.textContent = 'RENDERER: INITIALIZATION ERROR';
  errorPanel.hidden = false;
  errorPanel.textContent = message;
  byId('renderer-status').textContent = message;
  console.error('CORE planetary prototype initialization failed', error);
}

async function resolveWorldData() {
  const params = new URLSearchParams({
    seed: byId('world-seed').value.trim(),
    system: byId('system-number').value,
    world: byId('world-slot').value
  });
  const testUwp = byId('test-uwp').value.trim().toUpperCase();
  if (testUwp) params.set('uwp', testUwp);

  const endpoint = new URL('/core-game-3/environment-world.php?' + params.toString(), window.location.origin);
  const response = await fetch(endpoint, { headers: { Accept: 'application/json' }, cache: 'no-store' });
  const raw = await response.text();
  let data;

  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('CORE world endpoint returned non-JSON (HTTP ' + response.status + ').');
  }

  if (!response.ok) {
    throw new Error(data.error || 'CORE world resolution failed (HTTP ' + response.status + ').');
  }

  return validateWorldContract(data);
}

function displayWorld(data) {
  const world = data.world || {};
  const geography = data.geography || {};
  const terrain = data.terrain || {};
  const parameters = terrain.generator?.parameters || {};
  const cells = geography.cells || geography.hexes || {};
  const cellCount = Array.isArray(cells) ? cells.length : Object.keys(cells).length;
  const radiusValue = world.physical?.radius_km
    ?? world.radius_km
    ?? geography.planet?.radius_km
    ?? terrain.world?.radius_km;
  const radiusKm = Number(radiusValue);

  setText('world-identity', 'WORLD: ' + (world.name || world.id || 'RESOLVED'));
  setText('world-profile', 'UWP: ' + (world.uwp || '—') + ' · TYPE: ' + (world.type || '—'));
  setText('summary-name', world.name);
  setText('summary-id', world.id);
  setText('summary-seed', world.seed);
  setText('summary-radius', Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm.toLocaleString() + ' km' : '4,000 km (prototype fixture)');
  setText('summary-geography', cellCount);
  setText('summary-terrain', parameters.algorithm || terrain.generator?.model || '—');
  setText('summary-fingerprint', data.environment_contract?.fingerprint?.slice(0, 20) || '—');

  if (planetaryRenderer) {
    planetaryRenderer.destroy();
    planetaryRenderer = null;
  }

  planetaryRenderer = createPlanetaryCesiumRenderer(byId('planet-render-host'), data);
  byId('return-to-orbit').onclick = () => planetaryRenderer?.returnToOrbit();
  const rendererStatus = planetaryRenderer.getStatus();

  status.textContent = 'CORE WORLD DATA READY';
  engine.textContent = 'RENDERER: CESIUMJS · GLOBE ACTIVE';
  byId('renderer-status').textContent =
    'Double-click the globe to open a separate 72 km local 3D terrain scene. Surface controls: drag to look, W/A/S/D to move, R/F to rise or descend, mouse wheel to change height, Shift to move faster. Use Return to orbit to go back. '
    + rendererStatus.radiusKm.toLocaleString()
    + ' km CORE world; local terrain heights and colors are sampled from the canonical procedural terrain definition.';
  errorPanel.hidden = true;

  window.CORE_PLANETARY_PROTOTYPE = {
    worldData: data,
    getStatus: () => ({
      ...planetaryRenderer?.getStatus(),
      worldId: data.world?.id ?? null,
      contractFingerprint: data.environment_contract?.fingerprint ?? null,
      geographyCells: cellCount
    }),
    returnToOrbit: () => planetaryRenderer?.returnToOrbit(),
    resolveWorld: async () => {
      const next = await resolveWorldData();
      displayWorld(next);
      return next;
    }
  };
}

async function initialize() {
  try {
    localStorage.removeItem('core.environment.dev.chunk-cache.enabled');
  } catch {}

  if ('indexedDB' in window) {
    try { indexedDB.deleteDatabase('core-environment-development-cache'); } catch {}
  }

  resolveButton?.addEventListener('click', async () => {
    resolveButton.disabled = true;
    status.textContent = 'RESOLVING CANONICAL CORE WORLD DATA';
    try {
      displayWorld(await resolveWorldData());
    } catch (error) {
      showError(error);
    } finally {
      resolveButton.disabled = false;
    }
  });

  try {
    status.textContent = 'RESOLVING CANONICAL CORE WORLD DATA';
    displayWorld(await resolveWorldData());
  } catch (error) {
    showError(error);
  }
}

initialize();
