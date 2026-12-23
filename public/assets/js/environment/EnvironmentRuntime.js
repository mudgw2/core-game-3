import * as THREE from 'three';
import { SphericalTerrainGenerator } from './SphericalTerrain.js';

/** A deliberately small, predictable renderer foundation. No physics or weather
 * systems are allowed to affect scene creation or the initial camera framing. */
export class EnvironmentRuntime {
  constructor({ worldData = null } = {}) {
    this.worldData = worldData;
    this.host = document.getElementById('environment-canvas');
    if (!this.host) throw new Error('Environment canvas host is missing.');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9eb5c2);
    this.scene.fog = new THREE.Fog(0x9eb5c2, 420, 1100);
    this.camera = new THREE.PerspectiveCamera(55, 1, .1, 3000);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.host.replaceChildren(this.renderer.domElement);

    this.terrain = new SphericalTerrainGenerator(this.scene);
    this.hemisphere = new THREE.HemisphereLight(0xdceaf2, 0x56604e, 1.8);
    this.scene.add(this.hemisphere);
    this.sun = new THREE.DirectionalLight(0xffe4bd, 2.8);
    this.sun.position.set(-180, 260, 130);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -360;
    this.sun.shadow.camera.right = 360;
    this.sun.shadow.camera.top = 360;
    this.sun.shadow.camera.bottom = -360;
    this.scene.add(this.sun);

    this.target = new THREE.Vector3(0, 5, 0);
    this.distance = 230;
    this.yaw = 0;
    this.pitch = .48;
    this.drag = null;
    this.keys = new Set();
    this.lastFrameTime = performance.now();
    this.disposed = false;
    this.timer = new THREE.Timer();

    this.generate();
    this.focusBeacon();
    this.bindControls();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.host);
    this.resize();
    this.animate();
  }

  element(id) { return document.getElementById(id); }
  value(id) { return this.element(id)?.value; }

  generate() {
    const data = this.worldData;
    if (!data?.world || !data?.geography || !data?.terrain) {
      throw new Error('CORE did not provide the required world, geography, and terrain records.');
    }
    const metrics = this.terrain.generate({
      worldData: data,
      detail: Number(this.value('detail') || 5),
      wireframe: Boolean(this.element('wireframe-enabled')?.checked)
    });
    const world = data.world;
    this.element('world-status').textContent = 'STAGE 1 · ENVIRONMENT RENDERED';
    this.element('world-source-readout').textContent =
      'WORLD DATA: ' + (data.universe?.seed ?? 'CORE') + ' · ' + (data.system?.name ?? 'SYSTEM') + ' · ' + world.name;
    this.element('terrain-readout').textContent =
      'STREAMED TERRAIN · ' + metrics.loadedWidthMetres + ' m × ' + metrics.loadedWidthMetres +
      ' m · ' + metrics.loadedChunks + ' CHUNKS · ' + metrics.triangles.toLocaleString() + ' triangles';
    this.element('scale-readout').textContent =
      'LOCAL SCALE · 1 UNIT = 1 METRE · BEACON ' + metrics.referenceMarkerHeight.toFixed(1) + ' m';
    this.element('world-stats').textContent =
      'World ' + world.id + ' · Planet radius ' + metrics.planetRadiusKm.toLocaleString() +
      ' km · Seed ' + metrics.seed.slice(0, 16) + '…';
    this.element('uwp-summary').textContent =
      'UWP ' + (world.uwp ?? '—') + ' · ' + String(world.type ?? 'world').replaceAll('_', ' ');
    return metrics;
  }

  bindControls() {
    const bind = (id, event, callback) => this.element(id)?.addEventListener(event, callback);
    bind('generate-world', 'click', () => window.CORE_ENVIRONMENT?.resolveWorld?.());
    bind('detail', 'input', event => {
      this.element('detail-value').textContent = event.target.value + ' / 8';
    });
    bind('detail', 'change', () => {
      this.generate();
      this.focusBeacon();
    });
    bind('wireframe-enabled', 'change', event => this.terrain.setWireframe(event.target.checked));
    bind('reset-view', 'click', () => this.focusBeacon());
    bind('zoom-distance', 'input', event => this.setZoom(Number(event.target.value)));
    bind('zoom-in', 'click', () => this.setZoom(this.distance * .82));
    bind('zoom-out', 'click', () => this.setZoom(this.distance * 1.22));
    bind('fog-enabled', 'change', () => this.applyFog());
    bind('fog-distance', 'input', () => this.applyFog());

    // Keyboard flight moves the camera target through the world while preserving
    // the current viewing direction and orbit distance.
    const isEditable = target => target instanceof HTMLElement && (
      target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName)
    );
    window.addEventListener('keydown', event => {
      if (isEditable(event.target)) return;
      const key = event.key.toLowerCase();
      const controls = ['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright'];
      if (!controls.includes(key)) return;
      event.preventDefault();
      this.keys.add(key);
    });
    window.addEventListener('keyup', event => this.keys.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    const canvas = this.renderer.domElement;
    // Keep browser gestures and text/image dragging from stealing camera input.
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('dragstart', event => event.preventDefault());

    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 && event.button !== 2) return;
      event.preventDefault();
      this.drag = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        button: event.button
      };
      canvas.style.cursor = 'grabbing';
      try { canvas.setPointerCapture(event.pointerId); } catch (_) {}
    });

    // Listen on window as a fallback if pointer capture is interrupted.
    window.addEventListener('pointermove', event => {
      if (!this.drag || event.pointerId !== this.drag.pointerId) return;
      event.preventDefault();
      const dx = event.clientX - this.drag.x;
      const dy = event.clientY - this.drag.y;
      if (this.drag.button === 2) {
        const forward = new THREE.Vector3();
        this.camera.getWorldDirection(forward);
        const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();
        const up = new THREE.Vector3(0, 1, 0);
        const panScale = this.distance * .0018;
        this.target.addScaledVector(right, -dx * panScale);
        this.target.addScaledVector(up, dy * panScale);
      } else {
        this.yaw -= dx * .008;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * .006, .10, 1.42);
      }
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
    }, { passive: false });

    const endDrag = event => {
      if (!this.drag || (event.pointerId !== undefined && event.pointerId !== this.drag.pointerId)) return;
      this.drag = null;
      canvas.style.cursor = 'grab';
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('lostpointercapture', endDrag);

    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      this.setZoom(this.distance * Math.exp(event.deltaY * .001));
    }, { passive: false });
  }

  focusBeacon() {
    const beacon = this.terrain.referenceGroup;
    if (!beacon) return;
    this.target.set(0, beacon.position.y + 3, 0);
    this.yaw = 0;
    this.pitch = .48;
    this.setZoom(230);
    this.updateCamera();
  }

  setZoom(value) {
    this.distance = THREE.MathUtils.clamp(Number(value) || 230, 25, 900);
    const slider = this.element('zoom-distance');
    if (slider) {
      slider.min = '25';
      slider.max = '900';
      slider.value = String(Math.round(this.distance));
    }
    const output = this.element('zoom-value');
    if (output) output.textContent = Math.round(this.distance) + ' m';
    this.updateCamera();
  }

  updateCamera() {
    const horizontal = Math.cos(this.pitch) * this.distance;
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * horizontal,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * horizontal
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.target);
  }

  applyFog() {
    if (!this.element('fog-enabled')?.checked) {
      this.scene.fog = null;
      return;
    }
    const near = Math.max(80, Number(this.value('fog-distance') || 220));
    this.scene.fog = new THREE.Fog(this.scene.background, near, near * 2.4);
  }

  resize() {
    if (this.disposed) return;
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  updateMovement(deltaSeconds) {
    if (!this.keys.size || deltaSeconds <= 0) return;
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) return;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const direction = new THREE.Vector3();
    if (this.keys.has('w') || this.keys.has('arrowup')) direction.add(forward);
    if (this.keys.has('s') || this.keys.has('arrowdown')) direction.sub(forward);
    if (this.keys.has('d') || this.keys.has('arrowright')) direction.add(right);
    if (this.keys.has('a') || this.keys.has('arrowleft')) direction.sub(right);
    if (direction.lengthSq() > 0) {
      direction.normalize();
      const speed = 45 * (this.keys.has('shift') ? 3 : 1) * deltaSeconds;
      this.target.addScaledVector(direction, speed);
    }
    if (this.keys.has('e')) this.target.y += 45 * deltaSeconds;
    if (this.keys.has('q')) this.target.y -= 45 * deltaSeconds;
  }

  animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this.animate());
    const now = performance.now();
    const deltaSeconds = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;
    this.timer.update();
    this.updateMovement(deltaSeconds);
    const terrainShifted = this.terrain.updateStreaming(this.target.x, this.target.z);
    if (terrainShifted && this.terrain.metrics) {
      const metrics = this.terrain.metrics;
      this.element('terrain-readout').textContent =
        'STREAMED TERRAIN · ' + metrics.loadedWidthMetres + ' m × ' + metrics.loadedWidthMetres +
        ' m · ' + metrics.loadedChunks + ' CHUNKS · ' + metrics.triangles.toLocaleString() + ' triangles';
    }
    this.updateCamera();
    this.renderer.render(this.scene, this.camera);
    const position = this.camera.position;
    const readout = this.element('camera-readout');
    if (readout) readout.textContent =
      'CAMERA · X ' + position.x.toFixed(0) + ' m · Y ' + position.y.toFixed(0) +
      ' m · Z ' + position.z.toFixed(0) + ' m · DRAW ' + this.renderer.info.render.calls;
  }

  dispose() {
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.terrain.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
