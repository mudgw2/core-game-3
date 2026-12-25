import * as THREE from 'three';
import { EnvironmentRuntime } from './EnvironmentRuntime.js';
import { WaterMaterialEditor } from './WaterMaterialEditor.js';
import { EnvironmentChunkCache } from './EnvironmentChunkCache.js';

const status = document.getElementById('world-status');
const engineReadout = document.getElementById('engine-readout');
const errorPanel = document.getElementById('environment-error');
const walkButton = document.getElementById('ground-mode');
let activeRuntime = null;
if (walkButton) {
  walkButton.disabled = true;
  walkButton.textContent = 'Walk mode · loading';
  walkButton.addEventListener('click', () => {
    if (!activeRuntime) return;
    const enabled = !activeRuntime.grounded;
    try {
      activeRuntime.setGrounded(enabled);
      walkButton.textContent = enabled ? 'Return to flight' : 'Walk mode';
      walkButton.setAttribute('aria-pressed', String(enabled));
    } catch (error) {
      walkButton.textContent = 'Walk mode · failed';
      showFailure('walk mode', error);
    }
  });
}

function showFailure(stage, error) {
  const message = error instanceof Error ? error.message : String(error);
  status.textContent = 'INITIALIZATION FAILED · ' + stage;
  engineReadout.textContent = 'ENGINE: FAILED';
  errorPanel.hidden = false;
  errorPanel.textContent = 'Environment ' + stage.toLowerCase() + ' failed: ' + message;
  console.error('CORE environment ' + stage.toLowerCase() + ' failed', error);
}

function validateWorldContract(data) {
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
  if (Number(environment.atmosphere_code) !== atmosphere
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

async function resolveWorldData() {
  const params = new URLSearchParams({
    seed: document.getElementById('world-seed').value.trim(),
    system: document.getElementById('system-number').value,
    world: document.getElementById('world-slot').value
  });
  const testUwp = document.getElementById('test-uwp')?.value.trim().toUpperCase();
  const climateProfile = document.getElementById('test-climate-profile')?.value.trim().toLowerCase();
  if (testUwp) params.set('uwp', testUwp);
  if (climateProfile) params.set('climate', climateProfile);
  const url = new URL('/core-game-3/environment-world.php?' + params, window.location.origin);
  const response = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
  const body = await response.text();
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error('World endpoint returned non-JSON (HTTP ' + response.status + ').');
  }
  if (!response.ok) throw new Error(data.error || 'CORE world generation failed (HTTP ' + response.status + ').');
  if (!data?.world || !data?.geography || !data?.terrain) {
    throw new Error('CORE response is missing world, geography, or terrain data.');
  }
  return validateWorldContract(data);
}

async function initialize() {
  try {
    status.textContent = 'RESOLVING CORE WORLD DATA';
    engineReadout.textContent = 'ENGINE: WAITING FOR WORLD DATA';
    const worldData = await resolveWorldData();
    status.textContent = 'LOADING ENVIRONMENT MATERIAL CONFIGURATION';
    const waterResponse = await fetch('/core-game-3/data/environment/water.json', {
      headers: { Accept: 'application/json' }, cache: 'no-store'
    });
    if (!waterResponse.ok) throw new Error('Water configuration could not be loaded (HTTP ' + waterResponse.status + ').');
    const waterConfig = await waterResponse.json();
    status.textContent = 'CREATING BASIC 3D SCENE';
    let cacheEnabled=true;
    try{const saved=localStorage.getItem('core.environment.dev.chunk-cache.enabled');if(saved!==null)cacheEnabled=saved==='true';}catch{}
    const chunkCache=new EnvironmentChunkCache({enabled:cacheEnabled});
    const runtime = new EnvironmentRuntime({ worldData, waterConfig, chunkCache });
    activeRuntime = runtime;
    const cacheToggle=document.getElementById('environment-cache-enabled');
    const cacheDelete=document.getElementById('environment-cache-delete');
    const cacheStatus=document.getElementById('environment-cache-status');
    if(cacheToggle){cacheToggle.checked=cacheEnabled;cacheToggle.addEventListener('change',()=>{
      cacheEnabled=cacheToggle.checked;runtime.setChunkCacheEnabled(cacheEnabled);
      try{localStorage.setItem('core.environment.dev.chunk-cache.enabled',String(cacheEnabled));}catch{}
      if(cacheStatus)cacheStatus.textContent=cacheEnabled?'Cache enabled. Existing and newly generated chunks will be reused.':'Cache disabled. Existing cached data is preserved.';
    });}
    if(cacheDelete)cacheDelete.addEventListener('click',async()=>{
      cacheDelete.disabled=true;if(cacheStatus)cacheStatus.textContent='Deleting this planet cache…';
      try{const n=await runtime.clearCurrentPlanetCache();if(cacheStatus)cacheStatus.textContent=n?'Deleted '+n+' cached chunk'+(n===1?'':'s')+'. Displayed planet unchanged.':'No cached chunks for this planet. Displayed planet unchanged.';}
      catch(e){if(cacheStatus)cacheStatus.textContent='Cache deletion failed: '+(e?.message||e);}
      finally{cacheDelete.disabled=false;}
    });
    if(cacheStatus)cacheStatus.textContent=cacheEnabled?'Cache enabled. Generated chunks are stored in this browser.':'Cache disabled. Existing cached data is preserved.';
    const presetStatus = document.getElementById('uwp-preset-status');
    document.querySelectorAll('.uwp-preset').forEach(button => button.addEventListener('click', async () => {
      const uwpInput = document.getElementById('test-uwp');
      const climateInput = document.getElementById('test-climate-profile');
      if (uwpInput) uwpInput.value = button.dataset.uwp || '';
      if (climateInput) climateInput.value = button.dataset.climate || '';
      document.querySelectorAll('.uwp-preset').forEach(item => item.classList.toggle('is-active', item === button));
      if (presetStatus) presetStatus.textContent = 'Loading ' + button.textContent.trim() + ' test world…';
      await window.CORE_ENVIRONMENT?.resolveWorld?.();
      if (presetStatus) presetStatus.textContent = 'Active test: ' + button.textContent.trim() + ' · UWP ' + (uwpInput?.value || 'generated') + (climateInput?.value ? ' · climate ' + climateInput.value : '');
    }));

    const waterEditor = new WaterMaterialEditor({
      root: document.getElementById('water-editor-controls'), runtime, initialConfig: waterConfig
    });
    if (walkButton) { walkButton.disabled = false; walkButton.textContent = 'Walk mode'; }
    window.CORE_ENVIRONMENT = {
      three: THREE,
      runtime,
      waterEditor,
      worldData,
      resolveWorld: async () => {
        try {
          status.textContent = 'RESOLVING CORE WORLD';
          const nextWorld = await resolveWorldData();
          runtime.worldData = nextWorld;
          runtime.generate();
          runtime.focusBeacon();
          window.CORE_ENVIRONMENT.worldData = nextWorld;
          errorPanel.hidden = true;
        } catch (error) {
          showFailure('world regeneration', error);
        }
      },
      getDiagnostics: () => ({
        threeVersion: THREE.REVISION,
        render: { ...runtime.renderer.info.render },
        geometries: runtime.renderer.info.memory.geometries
      })
    };
    engineReadout.textContent = 'ENGINE READY · THREE r' + THREE.REVISION;
    errorPanel.hidden = true;
    window.addEventListener('pagehide', () => {
      runtime.dispose();
      delete window.CORE_ENVIRONMENT;
    }, { once: true });
  } catch (error) {
    if (walkButton) walkButton.textContent = 'Walk mode · unavailable';
    showFailure('scene initialization', error);
  }
}

const incoming = new URLSearchParams(window.location.search);
if (incoming.has('seed') && incoming.has('system') && incoming.has('world')) {
  document.getElementById('world-seed').value = incoming.get('seed').slice(0, 120);
  document.getElementById('system-number').value = incoming.get('system');
  document.getElementById('world-slot').value = incoming.get('world');
  document.getElementById('test-uwp').value = '';
  document.getElementById('test-climate-profile').value = '';
}
initialize();
