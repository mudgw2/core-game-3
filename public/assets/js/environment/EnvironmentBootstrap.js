import * as THREE from 'three';
import { EnvironmentRuntime } from './EnvironmentRuntime.js';
import { PhysicsSystem } from './PhysicsSystem.js';

const status = document.getElementById('world-status');
const engineReadout = document.getElementById('engine-readout');
const errorPanel = document.getElementById('environment-error');

async function resolveWorldData() {
  const seed = document.getElementById('world-seed').value.trim();
  const system = document.getElementById('system-number').value;
  const world = document.getElementById('world-slot').value;
  const url = new URL('/core-game-3/environment-world.php', window.location.origin);
  url.search = new URLSearchParams({ seed, system, world }).toString();
  const response = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'CORE world generation failed.');
  return data;
}

async function initializeEnvironment() {
  let physics;

  try {
    status.textContent = 'INITIALIZING ENGINE';
    engineReadout.textContent = 'ENGINE: LOADING THREE.JS + RAPIER';

    const worldData = await resolveWorldData();
    physics = await PhysicsSystem.initialize();
    const runtime = new EnvironmentRuntime({ physics, worldData });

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
          window.CORE_ENVIRONMENT.worldData = nextWorld;
        } catch (error) {
          errorPanel.hidden = false;
          errorPanel.textContent = error.message;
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

    engineReadout.textContent = `ENGINE READY · THREE r${THREE.REVISION} · RAPIER`;
    window.addEventListener('pagehide', () => {
      runtime.dispose();
      physics.dispose();
      delete window.CORE_ENVIRONMENT;
    }, { once: true });
  } catch (error) {
    physics?.dispose();
    status.textContent = 'INITIALIZATION FAILED';
    engineReadout.textContent = 'ENGINE: FAILED';
    errorPanel.hidden = false;
    errorPanel.textContent = 'Environment initialization failed: ' + error.message;
    console.error('CORE environment initialization failed', error);
  }
}

initializeEnvironment();
