import * as THREE from '../assets/vendor/three/0.170.0/build/three.module.js';
import { GLTFLoader } from '../assets/vendor/three/0.170.0/examples/jsm/loaders/GLTFLoader.js';

const MODEL_URL = './assets/models/characters/core-humanoid.glb';

const viewport = document.querySelector('#viewport');
const status = document.querySelector('#status');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x171b22);

const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10000);
camera.up.set(0, 1, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
viewport.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xffffff, 0x343b48, 2.0));

const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
keyLight.position.set(3, 5, 4);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xb8c9e8, 1.0);
fillLight.position.set(-4, 2, -3);
scene.add(fillLight);

function setStatus(message, state = 'loading') {
  status.textContent = message;
  status.dataset.state = state;
}

function frameModel(root) {
  // Measure the authored GLB hierarchy without changing its transforms or scale.
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) {
    throw new Error('The GLB loaded, but its scene contains no renderable bounds.');
  }

  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  const radius = Math.max(sphere.radius, 0.01);
  const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov * 0.5));

  camera.position.set(
    sphere.center.x + distance * 0.18,
    sphere.center.y + distance * 0.08,
    sphere.center.z + distance * 2.2
  );
  camera.lookAt(sphere.center);
  camera.near = Math.max(radius / 1000, 0.001);
  camera.far = Math.max(radius * 100, 100);
  camera.updateProjectionMatrix();
}

function resize() {
  const width = Math.max(viewport.clientWidth, 1);
  const height = Math.max(viewport.clientHeight, 1);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resize);
resize();

new GLTFLoader().load(
  MODEL_URL,
  (gltf) => {
    // Add the GLB scene directly. No primitive replacement, reconstruction,
    // root rotation, scale correction, or animation system is applied here.
    scene.add(gltf.scene);

    try {
      frameModel(gltf.scene);
      setStatus(`Loaded: ${MODEL_URL} · Three.js r${THREE.REVISION}`, 'ready');
    } catch (error) {
      setStatus(error.message, 'error');
    }
  },
  (event) => {
    if (event.total > 0) {
      const percent = Math.round((event.loaded / event.total) * 100);
      setStatus(`Loading CORE humanoid GLB… ${percent}%`);
    }
  },
  (error) => {
    console.error('CORE humanoid GLB load failed:', error);
    setStatus(
      `Could not load ${MODEL_URL}. Confirm the GLB exists at that exact path and that the server returns it with HTTP 200. See the browser console for the loader error.`,
      'error'
    );
  }
);

renderer.setAnimationLoop(() => {
  renderer.render(scene, camera);
});
