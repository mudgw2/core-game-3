import * as THREE from 'three';
import { EnvironmentRuntime } from './EnvironmentRuntime.js';
import { PhysicsSystem } from './PhysicsSystem.js';

const status = document.getElementById('world-status');
const engineReadout = document.getElementById('engine-readout');
const errorPanel = document.getElementById('environment-error');

function showFailure(stage, error) {
  const message = error instanceof Error ? error.message : String(error);
  status.textContent = 'INITIALIZATION FAILED · ' + stage;
  engineReadout.textContent = 'ENGINE: FAILED';
  errorPanel.hidden = false;
  errorPanel.textContent = 'Environment ' + stage.toLowerCase() + ' failed: ' + message;
  console.error('CORE environment ' + stage.toLowerCase() + ' failed', error);
}

async function resolveWorldData() {
  const seed = document.getElementById('world-seed').value.trim();
  const system = document.getElementById('system-number').value;
  const world = document.getElementById('world-slot').value;
  const url = new URL('/core-game-3/environment-world.php', window.location.origin);
  url.search = new URLSearchParams({ seed, system, world }).toString();

  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    cache: 'no-store'
  });
  const body = await response.text();
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error('World endpoint returned non-JSON (HTTP ' + response.status + '). Response begins: ' + body.slice(0, 180).replace(/\\s+/g, ' '));
  }
  if (!response.ok) throw new Error(data.error || 'CORE world generation failed (HTTP ' + response.status + ').');
  if (!data || !data.world || !data.environment || !data.geography || !data.terrain) {
    throw new Error('World endpoint returned JSON, but required world/environment/geography/terrain records are missing.');
  }
  return data;
}

async function initializeEnvironment() {
  let physics;
  let stage = 'world data request';

  try {
    status.textContent = 'RESOLVING CORE WORLD DATA';
    engineReadout.textContent = 'ENGINE: WAITING FOR WORLD DATA';
    const worldData = await resolveWorldData();

    stage = 'Rapier physics initialization';
    status.textContent = 'INITIALIZING PHYSICS';
    engineReadout.textContent = 'ENGINE: INITIALIZING THREE.JS + RAPIER';
    physics = await PhysicsSystem.initialize();

    stage = 'Three.js runtime construction';
    status.textContent = 'BUILDING SPHERICAL WORLD';
    const runtime = new EnvironmentRuntime({ physics, worldData });

    if (!runtime.terrain?.mesh) {
      throw new Error('Runtime started, but the terrain generator did not create a world mesh. Check the world data and terrain generation inputs.');
    }

    const renderer = runtime.renderer;
    const info = renderer.info;
    window.CORE_ENVIRONMENT = {
      three: THREE,
      runtime,
      physics,
      worldData,
      resolveWorld: async () => {
        try {
          status.textContent = 'RESOLVING CORE WORLD';
          const nextWorld = await resolveWorldData();
          runtime.worldData = nextWorld;
          runtime.generate();
          if (!runtime.terrain?.mesh) throw new Error('CORE returned no visible terrain mesh.');
          runtime.focusBeacon();
          window.CORE_ENVIRONMENT.worldData = nextWorld;
          errorPanel.hidden = true;
          status.textContent = 'SPHERICAL CORE WORLD GENERATED';
        } catch (error) {
          showFailure('world regeneration', error);
        }
      },
      getDiagnostics: () => ({
        threeVersion: THREE.REVISION,
        renderer: {
          calls: info.render.calls,
          triangles: info.render.triangles,
          points: info.render.points,
          lines: info.render.lines,
          geometries: info.memory.geometries,
          textures: info.memory.textures
        },
        physics: physics.getStatus()
      })
    };

    engineReadout.textContent = 'ENGINE READY · THREE r' + THREE.REVISION + ' · RAPIER';
    status.textContent = 'SPHERICAL CORE WORLD GENERATED';
    errorPanel.hidden = true;
    window.addEventListener('pagehide', () => {
      runtime.dispose();
      physics.dispose();
      delete window.CORE_ENVIRONMENT;
    }, { once: true });
  } catch (error) {
    physics?.dispose();
    showFailure(stage, error);
  }
}

initializeEnvironment();
