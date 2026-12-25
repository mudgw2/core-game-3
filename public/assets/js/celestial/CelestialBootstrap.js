import * as THREE from 'three';

const canvasRoot = document.getElementById('celestial-canvas');
const status = document.getElementById('celestial-status');
const inventory = document.getElementById('celestial-inventory');
const selected = document.getElementById('celestial-selected');
const AU_SCALE = 40;
const SYSTEM_DISTANCE_MULTIPLIER = 2;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#050a10');
scene.fog = new THREE.FogExp2('#050a10', 0.00065);
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 3000);
camera.position.set(0, 85, 185);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
canvasRoot.appendChild(renderer.domElement);
scene.add(new THREE.AmbientLight(0x9aa9c2, 0.34));
// Scene distances use 40 units per AU. PointLight uses inverse-square
// attenuation, so calibrate its intensity to that distance scale (rather
// than treating one scene unit as one metre).
const keyLight = new THREE.PointLight(0xffffff, 2.5 * AU_SCALE * AU_SCALE, 0, 2);
scene.add(keyLight);

const root = new THREE.Group();
scene.add(root);
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const timer = new THREE.Timer();
timer.connect(document);
const pickables = [];
const orbiters = [];
const companionOrbiters = [];
const bodyLabels = [];
let labelsVisible = true;
let systemData = null;
let selectedObject = null;
let drag = null;
let yaw = 0.45;
let pitch = 0.34;
let distance = 420;
let elapsedDays = 0;
function seededRandom(seed) {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function resize() {
  const w = canvasRoot.clientWidth || 1, h = canvasRoot.clientHeight || 1;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
new ResizeObserver(resize).observe(canvasRoot);
resize();

function makeStars() {
  const count = 2600;
  const positions = new Float32Array(count * 3);
  const random = seededRandom('CORE-CELESTIAL-BACKGROUND-V1');
  for (let i = 0; i < count; i++) {
    const radius = 900 + random() * 700;
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xcbd8e8, size: 1.25, sizeAttenuation: false, transparent: true, opacity: 0.8 }));
  scene.add(points);
}
makeStars();



function clearSystem() {
  while (root.children.length) {
    const object = root.children[root.children.length - 1];
    root.remove(object);
    object.traverse?.(child => {
      child.geometry?.dispose?.();
      if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
      else child.material?.dispose?.();
    });
  }
  pickables.length = 0;
  orbiters.length = 0;
  companionOrbiters.length = 0;
  selectedObject = null;
  bodyLabels.forEach(({ sprite }) => { sprite.material?.map?.dispose?.(); });
  bodyLabels.length = 0;
}

// Deterministic illustrative surface, driven by the world's UWP.
function worldSurface(body) {
  const uwp = String(body.uwp || body.UWP || '').toUpperCase();
  const digit = (i, fallback) => {
    const n = parseInt(uwp[i], 16);
    return Number.isFinite(n) ? n : fallback;
  };
  const size = digit(1, 6), atmosphere = digit(2, 6), water = digit(3, 5);
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  let seed = 2166136261;
  for (const ch of String(body.id || body.name)) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const giant = body.type === 'gas_giant';
  const base = giant ? '#c9a27e' : atmosphere < 2 ? '#827a72' : atmosphere > 9 ? '#b99b69' : water > 6 ? '#285b89' : '#9a795a';
  ctx.fillStyle = base; ctx.fillRect(0, 0, 512, 256);
  if (giant) {
    for (let y = 0; y < 256; y += 5) {
      ctx.fillStyle = rand() > .5 ? 'rgba(255,220,170,.25)' : 'rgba(85,48,35,.22)';
      ctx.fillRect(0, y, 512, 3 + rand() * 9);
    }
  } else {
    for (let i = 0; i < 220; i++) {
      const x = rand() * 512, y = rand() * 256, radius = 4 + rand() * (12 + size * 2);
      ctx.fillStyle = water > 0 && rand() < water / 12 ? 'rgba(40,100,155,.65)' :
        atmosphere >= 4 && atmosphere <= 9 && water > 3 ? 'rgba(82,125,65,.6)' : 'rgba(75,58,48,.3)';
      ctx.beginPath(); ctx.ellipse(x, y, radius, radius * .55, rand() * 3, 0, Math.PI * 2); ctx.fill();
    }
    if (atmosphere >= 2 && atmosphere <= 9) {
      for (let i = 0; i < 35; i++) {
        ctx.fillStyle = 'rgba(235,240,245,.16)';
        ctx.beginPath(); ctx.ellipse(rand()*512, rand()*256, 12+rand()*25, 3+rand()*6, 0, 0, Math.PI*2); ctx.fill();
      }
    }
    if (water > 0) {
      ctx.fillStyle = 'rgba(225,235,240,.75)';
      ctx.fillRect(0, 0, 512, 4 + water); ctx.fillRect(0, 252 - water, 512, 4 + water);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addBodyLabel(parent, text, moons = null) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const rows = [];
  if (moons !== null) {
    let row = '';
    for (const moon of moons) {
      const next = row ? row + '  ·  ' + moon.name : moon.name;
      ctx.font = '500 28px Inter, Arial, sans-serif';
      if (row && ctx.measureText(next).width > 440) { rows.push(row); row = moon.name; }
      else row = next;
    }
    if (row) rows.push(row);
  }
  ctx.font = '600 36px Inter, Arial, sans-serif';
  let width = ctx.measureText(text).width;
  ctx.font = '500 28px Inter, Arial, sans-serif';
  for (const row of rows) width = Math.max(width, ctx.measureText(row).width);
  canvas.width = Math.ceil(width + 24);
  canvas.height = 52 + rows.length * 36;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 5;
  ctx.fillStyle = '#f4f4f1'; ctx.font = '600 36px Inter, Arial, sans-serif';
  ctx.fillText(text, canvas.width / 2, 26);
  ctx.fillStyle = '#c7d2df'; ctx.font = '500 28px Inter, Arial, sans-serif';
  rows.forEach((row, i) => ctx.fillText(row, canvas.width / 2, 70 + i * 36));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false }));
  const unit = moons === null ? 0.012 : 0.014;
  sprite.scale.set(canvas.width * unit, canvas.height * unit, 1);
  sprite.renderOrder = 10;
  root.add(sprite); sprite.visible = labelsVisible;
  bodyLabels.push({ sprite, target: parent, worldSign: moons !== null });
  return sprite;
}

function addPickable(mesh, data, kind) {
  mesh.userData.body = data;
  mesh.userData.kind = kind;
  pickables.push(mesh);
}

function makeOrbit(radius, color = 0x60717d, inclinationDeg = 0, eccentricity = 0) {
  const points = [];
  const e = THREE.MathUtils.clamp(eccentricity, 0, 0.2);
  const minorFactor = Math.sqrt(1 - e * e);
  const inclination = THREE.MathUtils.degToRad(inclinationDeg);
  for (let i = 0; i <= 240; i++) {
    const anomaly = i / 240 * Math.PI * 2;
    const x = radius * (Math.cos(anomaly) - e);
    const z = radius * minorFactor * Math.sin(anomaly);
    points.push(new THREE.Vector3(x, z * Math.sin(inclination), z * Math.cos(inclination)));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.LineLoop(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.28 }));
  root.add(line);
}

function addStar(data) {
  // The system map is deliberately not drawn to true physical scale (world
  // radii are enlarged for legibility), but stellar display size must still
  // come from THIS system's generated physical radius, not a fixed sphere.
  // A square-root display curve preserves clear class-to-class differences
  // without allowing massive stars to swallow the inner system.
  const radiusSolar = Math.max(0.08, Number(data.radius_solar ?? 1));
  const displayRadius = Math.max(0.12, Number(data.radius_au ?? (radiusSolar * 0.00465047)) * AU_SCALE * 3);
  const geometry = new THREE.SphereGeometry(1, 48, 32);
  const material = new THREE.MeshBasicMaterial({ color: data.color_hex || '#fff0bd' });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.setScalar(displayRadius);
  mesh.name = data.name;
  root.add(mesh);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: createGlowTexture(), color: data.color_hex || '#fff0bd', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.set(displayRadius * 4.2, displayRadius * 4.2, 1);
  root.add(glow);
  keyLight.color.set(data.color_hex || '#fff0bd');
  keyLight.position.set(0, 0, 0);
  // Preserve inverse-square illumination: at 1 AU (AU_SCALE scene units),
  // a solar-luminosity star produces the calibrated 2.5 scene-light intensity.
  // Do not clamp low-luminosity stars to a fixed minimum; that breaks L / r².
  const luminosity = Math.max(0, Number(data.luminosity_solar ?? 1));
  keyLight.intensity = 2.5 * luminosity * AU_SCALE * AU_SCALE;
  addBodyLabel(mesh, data.stellar_classification || data.name);
  addPickable(mesh, data, 'STAR');
}

function createGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64,64,2,64,64,64);
  gradient.addColorStop(0,'rgba(255,255,255,.9)');
  gradient.addColorStop(.12,'rgba(255,235,190,.45)');
  gradient.addColorStop(1,'rgba(255,220,160,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(canvas);
}

function addBelt(feature) {
  const inner = feature.inner_au * AU_SCALE * SYSTEM_DISTANCE_MULTIPLIER;
  const outer = feature.outer_au * AU_SCALE * SYSTEM_DISTANCE_MULTIPLIER;
  const geometry = new THREE.BufferGeometry();
  const positions = [];
  const random = seededRandom(feature.id);
  for (let i = 0; i < 2400; i++) {
    const angle = random() * Math.PI * 2;
    const radius = inner + random() * (outer - inner);
    positions.push(Math.cos(angle) * radius, (random() - .5) * .65, Math.sin(angle) * radius);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xb4a58e, size: 1.1, transparent: true, opacity: .7 }));
  root.add(points);
  points.userData.body = feature;
  points.userData.kind = 'PLANETOID BELT';
  pickables.push(points);
}

function buildSystem(data) {
  clearSystem();
  systemData = data;
  resetWorlds();
  data.bodies.forEach((body, index) => worldSelect.add(new Option(body.name + ' · ' + body.type, String(index + 1))));
  addStar(data.star);
  (data.companions || []).forEach(companion => {
    const radius = (companion.orbit_visual_radius || 5.8) * SYSTEM_DISTANCE_MULTIPLIER;
    const pivot = new THREE.Group();
    root.add(pivot);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(1.0, companion.radius_solar * 2.2), 32, 24),
      new THREE.MeshBasicMaterial({ color: companion.color_hex || '#ffd0a1' })
    );
    mesh.position.set(radius, 0, 0);
    pivot.add(mesh);
    mesh.scale.setScalar(Math.max(0.45, Math.min(3.5, (companion.radius_solar || 0.5) * 1.8)));
    addBodyLabel(mesh, companion.stellar_classification || companion.name);
    addPickable(mesh, companion, 'SECONDARY STAR');
    companionOrbiters.push({ pivot, companion });
    // A companion orbit is only drawn after its orbiting star exists in the scene.
    makeOrbit(radius, 0x69717e);
  });
  data.bodies.forEach((body, index) => {
    const orbitRadius = body.orbit_au * AU_SCALE * SYSTEM_DISTANCE_MULTIPLIER;
    const group = new THREE.Group();
    root.add(group);
    // Keep rendered radii subordinate to the actual orbital architecture.
    // Planet bodies are enlarged for visibility, but must never dwarf their
    // orbital separation or engulf the primary star in compact M-dwarf systems.
    const planetDisplayRadius = Math.max(0.035, Math.min(body.visual_radius * 0.35, orbitRadius * 0.08));
    const geometry = new THREE.SphereGeometry(planetDisplayRadius, 32, 24);
    const material = new THREE.MeshStandardMaterial({ map: worldSurface(body), color: 0xffffff, roughness: body.type === 'gas_giant' ? .82 : .94, metalness: 0.02 });
    const planet = new THREE.Mesh(geometry, material);
    group.add(planet);
    planet.position.set(orbitRadius, 0, 0);
    planet.name = body.name;
    addBodyLabel(planet, body.name, []);
    addPickable(planet, body, body.type.toUpperCase().replace('_', ' '));
    const moonPivots = [];
    (Array.isArray(body.moons) ? body.moons : []).forEach((moon, moonIndex) => {
      const pivot = new THREE.Group();
      pivot.position.copy(planet.position);
      group.add(pivot);
      const moonMesh = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(0.012, Math.min(planetDisplayRadius * 0.22, moon.visual_radius * 0.8)), 16, 12),
        new THREE.MeshStandardMaterial({ color: moon.color_hex, roughness: 1 })
      );
      const moonOrbit = (2.5 + moonIndex * 1.1) * planetDisplayRadius * SYSTEM_DISTANCE_MULTIPLIER;
      moonMesh.position.set(Math.max(planetDisplayRadius * 2.5, moonOrbit), 0, 0);
      pivot.add(moonMesh);
      addPickable(moonMesh, { ...moon, parent: body.name }, 'MOON');
      moonPivots.push(pivot);
    });
    orbiters.push({ group, planet, moonPivots, body, index, orbitRadius });
    // Never create a planetary orbit line without its corresponding rendered body.
    if (group.children.includes(planet) && root.children.includes(group)) {
      makeOrbit(orbitRadius, 0x69717e, body.inclination_deg || 0, body.eccentricity || 0);
    }
  });
  data.features.filter(feature => feature.type === 'planetoid_belt').forEach(addBelt);
  // Fit the camera to this system's actual AU span. A fixed 420-unit
  // camera made low-luminosity systems collapse into a tiny central cluster.
  const outermostOrbit = Math.max(
    0,
    ...data.bodies.map(body => Number(body.orbit_au || 0) * AU_SCALE * SYSTEM_DISTANCE_MULTIPLIER),
    ...data.features.map(feature => Number(feature.outer_au || 0) * AU_SCALE * SYSTEM_DISTANCE_MULTIPLIER),
    ...(data.companions || []).map(companion => Number(companion.orbit_visual_radius || 0) * SYSTEM_DISTANCE_MULTIPLIER)
  );
  const primaryRadius = Number(data.star.radius_au || 0) * AU_SCALE * 3;
  const systemExtent = Math.max(outermostOrbit + 1, primaryRadius * 2, 4);
  fittedDistance = THREE.MathUtils.clamp(systemExtent * 2.8, 12, 1800);
  distance = fittedDistance;
  status.textContent = data.bodies.length + ' NATURAL WORLDS · ' + data.features.length + ' SYSTEM FEATURES';
  updateHierarchy(data);
  updateInventory(data);
  selectBody(data.star, 'STAR');
}

function updateHierarchy(data) {
  document.getElementById('hierarchy-universe').textContent = data.universe.id;
  document.getElementById('hierarchy-constellation').textContent = data.constellation.id;
  document.getElementById('hierarchy-system').textContent = data.system.name + ' · ' + data.system.id;
  document.getElementById('hierarchy-star').textContent = data.star.name + ' · ' + (data.star.stellar_classification || data.star.spectral_class);
  document.getElementById('celestial-coordinate').textContent = 'SYSTEM · ' + data.system.id.toUpperCase();
  document.getElementById('celestial-rules-profile').textContent = 'PROFILE · ' + data.generator;
}

function updateInventory(data) {
  inventory.replaceChildren();
  const entries = [{ data: data.star, kind: 'STAR' }];
  data.bodies.forEach(body => {
    entries.push({ data: body, kind: body.type.toUpperCase().replace('_', ' ') });
    (Array.isArray(body.moons) ? body.moons : []).forEach(moon => entries.push({ data: { ...moon, parent: body.name }, kind: 'MOON' }));
  });
  data.features.forEach(feature => entries.push({ data: feature, kind: 'FEATURE' }));
  entries.forEach(entry => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'inventory-item';
    const name = document.createElement('span');
    name.textContent = entry.data.name;
    const type = document.createElement('span');
    type.textContent = entry.kind;
    button.append(name, type);
    button.addEventListener('click', () => selectBody(entry.data, entry.kind));
    inventory.append(button);
  });
}

function selectBody(data, kind) {
  selectedObject = data;
  selected.replaceChildren();
  const title = document.createElement('p');
  title.className = 'muted';
  title.textContent = kind + ' · ' + data.name;
  const grid = document.createElement('div');
  grid.className = 'selected-grid';
  const fields = Object.entries(data).filter(([key, value]) => !['moons','color_hex','id','name'].includes(key) && (typeof value === 'string' || typeof value === 'number'));
  fields.slice(0, 12).forEach(([key, value]) => {
    const cell = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = key.replaceAll('_', ' ').toUpperCase();
    const content = document.createElement('strong');
    content.textContent = String(value);
    cell.append(label, content);
    grid.append(cell);
  });
  selected.append(title, grid);
  [...inventory.querySelectorAll('.inventory-item')].forEach(button => button.classList.toggle('active', button.firstChild?.textContent === data.name));
}

const constellationSelect = document.getElementById('celestial-constellation');
const systemSelect = document.getElementById('celestial-system');
const generationStatus = document.getElementById('celestial-generation-status');
let universeData = null;
const worldSelect = document.getElementById('celestial-world');
const openWorld = document.getElementById('celestial-open-world');
function resetWorlds() {
  resetSelect(worldSelect, 'Select world');
  openWorld.hidden = true;
  openWorld.removeAttribute('href');
}
function mapView(level) {
  resetSystem();
  const c = universeData?.constellations.find(item => item.id === constellationSelect.value);
  const entries = level === 'universe' ? (universeData?.constellations || []) : (c?.systems || []);
  if (level === 'constellation' && entries.length > 1) {
    // Draw the same nearest-neighbor tree used by the constellation preview.
    const linked = new Set([0]);
    const vertices = [];
    while (linked.size < entries.length) {
      let from = -1, to = -1, best = Infinity;
      for (const i of linked) for (let j = 0; j < entries.length; j++) {
        if (linked.has(j)) continue;
        const d = (entries[i].x - entries[j].x) ** 2 + (entries[i].y - entries[j].y) ** 2;
        if (d < best) { best = d; from = i; to = j; }
      }
      if (to < 0) break;
      for (const index of [from, to]) {
        vertices.push(entries[index].x * 0.012, 0, entries[index].y * 0.012);
      }
      linked.add(to);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
      color: 0x69717e, transparent: true, opacity: 0.8, depthWrite: false, fog: false
    }));
    root.add(lines);
  }
  entries.forEach((item, i) => {
    const group = new THREE.Group();
    // Universe coordinates are generated from the universe seed.
    const mapScale = level === 'universe' ? 0.013 : 0.012;
    group.position.set(item.x * mapScale, 0, item.y * mapScale);
    root.add(group);
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 384;
    const ctx = canvas.getContext('2d');
    const color = level === 'universe' ? '#a5dfff' : '#ffd39a';
    ctx.strokeStyle = '#50545c'; ctx.fillStyle = '#ffffff';
    if (level === 'universe') {
      // One marker per actual member system. Layout is stable for this constellation.
      const systems = item.systems || [];
      // Project the actual generated system coordinates into the preview.
      const xs = systems.map(system => system.x);
      const ys = systems.map(system => system.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const scale = Math.min(380 / Math.max(1, maxX - minX), 260 / Math.max(1, maxY - minY));
      const points = systems.map(system => ({
        x: 256 + (system.x - (minX + maxX) / 2) * scale,
        y: 192 + (system.y - (minY + maxY) / 2) * scale
      }));
      // Connect nearest unconnected members to the growing constellation tree.
      const linked = new Set(points.length ? [0] : []);
      ctx.strokeStyle = '#50545c'; ctx.lineWidth = 5;
      while (linked.size < points.length) {
        let from = -1, to = -1, best = Infinity;
        for (const i of linked) for (let j = 0; j < points.length; j++) {
          if (linked.has(j)) continue;
          const d = (points[i].x-points[j].x)**2 + (points[i].y-points[j].y)**2;
          if (d < best) { best = d; from = i; to = j; }
        }
        if (to < 0) break;
        ctx.beginPath(); ctx.moveTo(points[from].x, points[from].y);
        ctx.lineTo(points[to].x, points[to].y); ctx.stroke(); linked.add(to);
      }
      ctx.fillStyle = '#ffffff';
      const size = Math.max(5, Math.min(16, 65 / Math.sqrt(Math.max(1, points.length))));
      points.forEach(p => {
        ctx.beginPath();
        for (let j = 0; j < 8; j++) {
          const angle = j * Math.PI / 4 - Math.PI / 2;
          const radius = j % 2 ? size * .3 : size;
          const x = p.x + Math.cos(angle) * radius, y = p.y + Math.sin(angle) * radius;
          if (j === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
        }
        ctx.closePath(); ctx.fill();
      });
    } else {
      ctx.translate(256,185);
      const glow = ctx.createRadialGradient(0,0,5,0,0,110);
      glow.addColorStop(0,'#fff4d8'); glow.addColorStop(.3,'#ffce87'); glow.addColorStop(1,'rgba(255,180,90,0)');
      ctx.fillStyle = glow; ctx.fillRect(-115,-115,230,230);
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let j=0;j<16;j++) {
        const t=j*Math.PI/8, r=j%2 ? 23 : (j%4===0 ? 105 : 65);
        const x=Math.cos(t)*r,y=Math.sin(t)*r;
        if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.closePath(); ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map:texture, transparent:true, depthWrite:false, fog:false}));
    sprite.scale.set(level === 'universe' ? 30 : 20, level === 'universe' ? 22.5 : 15, 1);
    group.add(sprite);
    sprite.userData.mapId = item.id;
    pickables.push(sprite);
    const label = addBodyLabel(group, item.name);
    label.scale.set(24, 3, 1);
    label.material.depthTest = false;
    label.userData.mapLabel = true;
    label.userData.mapId = item.id;
    pickables.push(label);
  });
  distance = 420;
  status.textContent = level === 'universe' ? 'UNIVERSE MAP · SELECT CONSTELLATION' : 'CONSTELLATION MAP · SELECT SYSTEM';
}
let requestVersion = 0;
let loadedSeed = '';
function resetSystem() {
  clearSystem();
  resetWorlds();
  systemData = null;
  inventory.replaceChildren();
  selected.replaceChildren();
  ['hierarchy-system','hierarchy-star'].forEach(id => document.getElementById(id).textContent = '—');
  document.getElementById('celestial-coordinate').textContent = 'SELECT A SYSTEM';
}
function resetSelect(select, label) {
  select.replaceChildren(new Option(label, ''));
}
async function loadUniverse() {
  const seed = document.getElementById('celestial-seed').value.trim();
  const version = ++requestVersion;
  universeData = null;
  loadedSeed = '';
  resetSystem();
  resetSelect(constellationSelect, 'Select constellation');
  resetSelect(systemSelect, 'Select system');
  document.getElementById('hierarchy-universe').textContent = '—';
  document.getElementById('hierarchy-constellation').textContent = '—';
  if (!seed) { generationStatus.textContent = 'Enter a universe seed.'; return; }
  generationStatus.textContent = 'Loading universe…';
  try {
    const response = await fetch('/core-game-3/celestial-system.php?' + new URLSearchParams({seed, mode:'universe'}), {cache:'no-store'});
    const data = await response.json();
    if (version !== requestVersion) return;
    if (!response.ok) throw new Error(data.error || 'Universe load failed.');
    universeData = data;
    loadedSeed = seed;
    data.constellations.forEach(c => constellationSelect.add(new Option(c.name + ' · ' + c.system_count + ' systems', c.id)));
    document.getElementById('hierarchy-universe').textContent = data.id;
    status.textContent = 'UNIVERSE · ' + data.constellation_count + ' CONSTELLATIONS';
    constellationSelect.value = '';
    mapView('universe');
    generationStatus.textContent = 'Select a constellation on the map or in the list.';
  } catch (error) {
    if (version === requestVersion) { status.textContent = 'UNIVERSE LOAD FAILED'; generationStatus.textContent = error.message; }
  }
}
constellationSelect.addEventListener('change', () => {
  ++requestVersion;
  resetSystem();
  resetSelect(systemSelect, 'Select system');
  const c = universeData?.constellations.find(item => item.id === constellationSelect.value);
  document.getElementById('hierarchy-constellation').textContent = c?.name || '—';
  if (!c) { mapView('universe'); return; }
  mapView('constellation');
  c.systems.forEach(s => {
    const ordinal = Number(s.name.replace(/^System /, ''));
    systemSelect.add(new Option(s.name + ' · ' + s.star.spectral_class + ' · ' + s.classification, String(ordinal)));
  });
  generationStatus.textContent = 'Select a system to open its detailed view.';
});
systemSelect.addEventListener('change', async () => {
  const version = ++requestVersion;
  resetSystem();
  const c = universeData?.constellations.find(item => item.id === constellationSelect.value);
  const ordinal = systemSelect.value;
  if (!c || !ordinal || !c.systems.some(s => Number(s.name.replace(/^System /, '')) === Number(ordinal))) return;
  generationStatus.textContent = 'Loading system…';
  try {
    const response = await fetch('/core-game-3/celestial-system.php?' + new URLSearchParams({seed:loadedSeed, system:ordinal}), {cache:'no-store'});
    const data = await response.json();
    if (version !== requestVersion) return;
    if (!response.ok) throw new Error(data.error || 'System generation failed.');
    buildSystem(data);
    generationStatus.textContent = 'Loaded ' + data.system.name + ' · ' + data.bodies.length + ' natural worlds.';
  } catch (error) {
    if (version === requestVersion) { status.textContent = 'SYSTEM LOAD FAILED'; generationStatus.textContent = error.message; }
  }
});
document.getElementById('celestial-universe-view').addEventListener('click', () => {
  if (!universeData) return;
  ++requestVersion;
  constellationSelect.value = '';
  constellationSelect.dispatchEvent(new Event('change'));
});
document.getElementById('celestial-constellation-view').addEventListener('click', () => {
  if (constellationSelect.value) constellationSelect.dispatchEvent(new Event('change'));
});
worldSelect.addEventListener('change', () => {
  const body = systemData?.bodies[Number(worldSelect.value) - 1];
  if (!worldSelect.value || !body) { openWorld.hidden = true; return; }
  selectBody(body, body.type.toUpperCase().replace('_', ' '));
  const params = new URLSearchParams({seed: loadedSeed, system: systemSelect.value, world: worldSelect.value});
  openWorld.href = '/core-game-3/dev/environment/?' + params;
  openWorld.hidden = false;
});
document.getElementById('celestial-generate').addEventListener('click', loadUniverse);
document.getElementById('celestial-seed').addEventListener('keydown', event => { if (event.key === 'Enter') loadUniverse(); });
document.getElementById('celestial-reset-view').addEventListener('click', () => { yaw = .45; pitch = .34; distance = fittedDistance; });
document.getElementById('celestial-labels').addEventListener('change', event => {
  labelsVisible = event.target.checked;
  bodyLabels.forEach(({ sprite }) => { sprite.visible = labelsVisible; });
});
document.getElementById('celestial-time-reset').addEventListener('click', () => { elapsedDays = 0; });
document.getElementById('celestial-rate').addEventListener('input', event => {
  const value = Number(event.target.value);
  const rate = Math.round((value / 100) ** 2 * 75);
  document.getElementById('celestial-rate-value').textContent = rate + ' days/sec';
});
canvasRoot.addEventListener('pointerdown', event => {
  drag = { x: event.clientX, y: event.clientY, moved: false, pointerId: event.pointerId };
  canvasRoot.setPointerCapture(event.pointerId);
});
canvasRoot.addEventListener('pointermove', event => {
  if (!drag) return;
  const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
  yaw -= dx * .006;
  pitch = THREE.MathUtils.clamp(pitch + dy * .005, -.05, 1.35);
  drag.x = event.clientX; drag.y = event.clientY;
});
canvasRoot.addEventListener('pointerup', event => {
  if (drag && !drag.moved) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    if (hit?.object.userData.mapId) {
      const id = hit.object.userData.mapId;
      if (!constellationSelect.value) {
        constellationSelect.value = id;
        constellationSelect.dispatchEvent(new Event('change'));
      } else {
        const c = universeData.constellations.find(item => item.id === constellationSelect.value);
        const system = c?.systems.find(item => item.id === id);
        if (system) {
          systemSelect.value = String(Number(system.name.replace(/^System /, '')));
          systemSelect.dispatchEvent(new Event('change'));
        }
      }
    } else if (hit?.object.userData.body) {
      selectBody(hit.object.userData.body, hit.object.userData.kind);
      const index = systemData?.bodies.findIndex(b => b.id === hit.object.userData.body.id) ?? -1;
      if (index >= 0) {
        worldSelect.value = String(index + 1);
        worldSelect.dispatchEvent(new Event('change'));
        if (openWorld.hasAttribute('href')) window.location.assign(openWorld.href);
      }
    }
  }
  drag = null;
});
canvasRoot.addEventListener('pointercancel', () => { drag = null; });
canvasRoot.addEventListener('wheel', event => {
  distance = THREE.MathUtils.clamp(distance + event.deltaY * .18, 1, 1800);
}, { passive: true });

function animate(timestamp) {
  requestAnimationFrame(animate);
  timer.update(timestamp);
  const delta = Math.min(timer.getDelta(), .05);
  const playing = document.getElementById('celestial-play').checked;
  const rate = Number(document.getElementById('celestial-rate').value);
  if (playing && systemData) elapsedDays += delta * ((rate / 100) ** 2 * 75);
  companionOrbiters.forEach(({ pivot, companion }) => {
    const period = Math.max(1, companion.orbital_period_days || 60);
    pivot.rotation.y = elapsedDays / period * Math.PI * 2;
  });
  orbiters.forEach(({ group, moonPivots, body, index, orbitRadius }) => {
    const period = Math.max(0.01, body.orbital_period_days);
    const mean = elapsedDays / period * Math.PI * 2 + index * .7;
    const e = Math.min(0.2, Math.max(0, body.eccentricity || 0));
    let eccentric = mean;
    for (let n = 0; n < 5; n++) eccentric -= (eccentric - e * Math.sin(eccentric) - mean) / (1 - e * Math.cos(eccentric));
    const x = orbitRadius * (Math.cos(eccentric) - e);
    const z = orbitRadius * Math.sqrt(1 - e * e) * Math.sin(eccentric);
    const inclination = THREE.MathUtils.degToRad(body.inclination_deg || 0);
    group.position.set(x - orbitRadius, z * Math.sin(inclination), z * Math.cos(inclination));
    moonPivots.forEach((pivot, moonIndex) => {
      const moonPeriod = Math.max(0.05, 2.2 + moonIndex * 1.7);
      pivot.rotation.y = elapsedDays / moonPeriod * Math.PI * 2;
    });
  });
  bodyLabels.forEach(({ sprite, target, worldSign }) => {
    target.getWorldPosition(sprite.position);
    if (worldSign) {
      // Offset in camera space so the sign stays below the world on screen.
      const radius = target.geometry?.parameters?.radius || target.scale?.x || 1;
      const down = new THREE.Vector3(0, -1, 0).applyQuaternion(camera.quaternion);
      sprite.position.addScaledVector(down, radius + Math.max(0.12, radius * 0.65) + sprite.scale.y * 0.55);
    } else {
      sprite.position.y += target.isGroup ? -6 : (target === root ? 0 : 1.4);
    }
  });
  const horizontal = Math.cos(pitch) * distance;
  camera.position.set(Math.sin(yaw) * horizontal, Math.sin(pitch) * distance, Math.cos(yaw) * horizontal);
  camera.lookAt(0, 0, 0);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

loadUniverse();
window.addEventListener('pagehide', () => {
  timer.dispose();
  renderer.dispose();
  scene.traverse(object => { object.geometry?.dispose?.(); object.material?.dispose?.(); });
}, { once: true });
