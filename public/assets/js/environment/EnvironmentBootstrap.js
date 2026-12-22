import * as THREE from 'three';
import { EnvironmentRuntime } from './EnvironmentRuntime.js';
import { PhysicsSystem } from './PhysicsSystem.js';

const status = document.getElementById('world-status');
const engineReadout = document.getElementById('engine-readout');
const errorPanel = document.getElementById('environment-error');

async function initializeEnvironment() {
  let physics;

  try {
    status.textContent = 'INITIALIZING ENGINE';
    engineReadout.textContent = 'ENGINE: LOADING THREE.JS + RAPIER';

    physics = await PhysicsSystem.initialize();
    const runtime = new EnvironmentRuntime({ physics });

    const renderer = runtime.renderer;
    const info = renderer.info;
    window.CORE_ENVIRONMENT = {
      three: THREE,
      runtime,
      physics,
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
