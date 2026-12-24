import * as THREE from 'three';
import { EnvironmentRuntime } from './EnvironmentRuntime.js';
import { WaterMaterialEditor } from './WaterMaterialEditor.js';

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

async function resolveWorldData() {
  const params = new URLSearchParams({
    seed: document.getElementById('world-seed').value.trim(),
    system: document.getElementById('system-number').value,
    world: document.getElementById('world-slot').value
  });
  const testUwp = document.getElementById('test-uwp')?.value.trim().toUpperCase();
  if (testUwp) params.set('uwp', testUwp);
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
  return data;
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
    const runtime = new EnvironmentRuntime({ worldData, waterConfig });
    activeRuntime = runtime;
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

initialize();
