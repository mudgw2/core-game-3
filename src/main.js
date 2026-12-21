import * as THREE from '../assets/vendor/three/0.170.0/build/three.module.js';
import { GLTFLoader } from '../assets/vendor/three/0.170.0/examples/jsm/loaders/GLTFLoader.js';

const titles = {
  overview: 'Command Overview',
  world: 'World Exploration',
  characters: 'Characters',
  inventory: 'Inventory & Resources',
  progression: 'Progression',
  codex: 'Universe Codex',
  administration: 'Administration'
};

const pages = [...document.querySelectorAll('[data-page]')];
const routeButtons = [...document.querySelectorAll('[data-route]')];
let renderer;
let camera;
let scene;
let modelLoaded = false;
let loadStarted = false;

function navigate(route) {
  if (!titles[route]) return;
  for (const page of pages) page.classList.toggle('active', page.dataset.page === route);
  for (const button of document.querySelectorAll('.nav-item')) {
    button.classList.toggle('active', button.dataset.route === route);
  }
  document.querySelector('#page-title').textContent = titles[route];
  history.replaceState(null, '', `#${route}`);
  if (route === 'characters') initialiseCharacterPreview();
}
routeButtons.forEach(button => button.addEventListener('click', () => navigate(button.dataset.route)));

function setStatus(message, state = 'loading') {
  const status = document.querySelector('#status');
  if (!status) return;
  status.textContent = message;
  status.dataset.state = state;
}

function initialiseCharacterPreview() {
  if (loadStarted) {
    resizePreview();
    return;
  }
  loadStarted = true;
  const viewport = document.querySelector('#viewport');
  const message = viewport.querySelector('.viewport-message');
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x202a35);
  camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10000);
  const createdRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer = createdRenderer;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  viewport.appendChild(renderer.domElement);
  if (message) message.remove();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x343b48, 2));
  const key = new THREE.DirectionalLight(0xffffff, 2.5);
  key.position.set(3, 5, 4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xb8c9e8, 1);
  fill.position.set(-4, 2, -3);
  scene.add(fill);

  resizePreview();
  new GLTFLoader().load(
    './assets/models/characters/core-humanoid.glb',
    gltf => {
      scene.add(gltf.scene);
      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      if (bounds.isEmpty()) {
        setStatus('The GLB loaded but contains no renderable bounds.', 'error');
        return;
      }
      const sphere = bounds.getBoundingSphere(new THREE.Sphere());
      const radius = Math.max(sphere.radius, 0.01);
      const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2));
      camera.position.set(
        sphere.center.x + distance * 0.18,
        sphere.center.y + distance * 0.08,
        sphere.center.z + distance * 2.2
      );
      camera.lookAt(sphere.center);
      camera.near = Math.max(radius / 1000, 0.001);
      camera.far = Math.max(radius * 100, 100);
      camera.updateProjectionMatrix();
      modelLoaded = true;
      setStatus(`Humanoid GLB loaded · Three.js r${THREE.REVISION}`, 'ready');
    },
    event => {
      if (event.total > 0) setStatus(`Loading humanoid GLB… ${Math.round(event.loaded / event.total * 100)}%`);
    },
    error => {
      console.error('CORE humanoid GLB load failed:', error);
      setStatus('Could not load the humanoid GLB. Check the asset URL and browser console.', 'error');
    }
  );
  renderer.setAnimationLoop(() => renderer.render(scene, camera));
}

function resizePreview() {
  if (!renderer || !camera) return;
  const viewport = document.querySelector('#viewport');
  const width = Math.max(viewport.clientWidth, 1);
  const height = Math.max(viewport.clientHeight, 1);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resizePreview);

const initialRoute = location.hash.slice(1);
navigate(titles[initialRoute] ? initialRoute : 'overview');
