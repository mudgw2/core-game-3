<?php
declare(strict_types=1);
$config = require dirname(__DIR__, 2) . '/config/app.php';
$build = htmlspecialchars($config['build'], ENT_QUOTES, 'UTF-8');
$version = htmlspecialchars($config['three_version'], ENT_QUOTES, 'UTF-8');
$bundlePath = dirname(__DIR__, 2) . '/public/assets/build/environment/environment.js';
$bundleReady = is_file($bundlePath);
?>
<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">
<title>CORE 3.0 — Environment Workbench</title>
<link rel="stylesheet" href="/core-game-3/public/assets/css/environment-dev.css?v=20261225-23">
<style>
/* Critical loading UI: keep visible even if the cached workbench stylesheet is stale. */
.environment-stage{position:relative}
#environment-loading{position:absolute!important;z-index:20!important;top:66px!important;left:0!important;right:0!important;display:grid!important;gap:5px!important;padding:0 26px!important;pointer-events:none!important;visibility:visible!important;opacity:1!important}
#environment-loading .environment-loading-track{display:block!important;height:4px!important;overflow:hidden!important;background:rgba(205,220,211,.42)!important;box-shadow:0 0 0 1px rgba(5,10,13,.55)!important}
#environment-loading-fill{display:block;width:0%;height:100%;background:linear-gradient(90deg,#8cae9a,#f0d49b);box-shadow:0 0 10px rgba(212,188,140,.85);animation:none;transform:none}
#environment-loading.has-progress #environment-loading-fill{animation:none}
#environment-loading-label{display:block;justify-self:end;min-height:10px;color:#f0f4f1;font:9px/1.2 ui-monospace,monospace;letter-spacing:.13em;text-shadow:0 1px 5px #071014}
#environment-loading.is-complete{opacity:.85!important}
#environment-loading.is-complete #environment-loading-fill{background:#9bc9a5;box-shadow:none}
@keyframes core-loading-pulse{from{transform:translateX(-35%);opacity:.6}to{transform:translateX(285%);opacity:1}}
@media(max-width:760px){#environment-loading{top:48px!important;padding:0 15px!important}}
@media(prefers-reduced-motion:reduce){#environment-loading-fill{animation:none;transition:none}}
</style>
<?php if ($bundleReady): ?>
<script type="module" src="/core-game-3/public/assets/build/environment/environment.js?v=20261225-27"></script>
<?php endif; ?>
</head><body class="environment-workbench"><main class="environment-shell">
<section class="environment-stage" aria-label="Procedural environment preview"><div id="environment-canvas"></div>
<div id="environment-loading" class="environment-loading" role="status" aria-live="polite" aria-label="Environment loading progress"><div class="environment-loading-track"><span id="environment-loading-fill"></span></div><span id="environment-loading-label" class="environment-loading-label">INITIALIZING ENVIRONMENT</span></div>
<header class="stage-header"><a class="core-mark" href="/core-game-3/">CORE <span>3.0</span></a><div class="stage-meta"><span>ENVIRONMENT DEVELOPMENT</span><span>BUILD <?= $build ?></span><span>THREE r<?= substr($version, 2) ?></span></div></header>
<aside class="performance-overlay" aria-label="Live rendering performance">
<div class="performance-heading"><span>RENDER TELEMETRY</span><span class="performance-heading-actions"><span class="performance-live">LIVE</span><button id="perf-copy" type="button">COPY</button></span></div>
<div class="performance-primary"><strong id="perf-fps">—</strong><span>FPS</span><small id="perf-frame">Frame timing pending</small></div>
<div class="performance-grid">
<div><span>GPU SUBMISSION</span><strong id="perf-draw">—</strong></div>
<div><span>SCENE MEMORY</span><strong id="perf-memory">—</strong></div>
<div class="performance-wide"><span>LAST CHUNK STREAM</span><strong id="perf-stream">—</strong></div>
</div></aside>
<div class="flight-controls" aria-label="Keyboard and movement controls"><button id="ground-mode" class="secondary-action" type="button" aria-pressed="false" disabled>Walk mode</button><div class="flight-keys"><span class="flight-label">MOVE</span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span class="flight-divider"></span><span class="flight-label">ALTITUDE</span><kbd>Q</kbd><kbd>E</kbd></div><div class="flight-notes"><span><kbd>SHIFT</kbd> SPRINT</span><span>LEFT DRAG ORBIT</span><span>RIGHT DRAG PAN</span><span>WHEEL ZOOM</span></div></div>
<div class="stage-readout" aria-live="polite"><span id="world-status">RESOLVING CORE WORLD</span><span id="engine-readout">ENGINE: WAITING FOR LOCAL BUNDLE</span><span id="world-source-readout">WORLD DATA: SERVER AUTHORITATIVE · CORE UWP</span><span id="terrain-readout">Terrain: awaiting generation</span><span id="scale-readout">REFERENCE BEACON · SCALE MARKER</span><span id="camera-readout">CAMERA: ORBIT</span><span id="pointer-readout">Move pointer over terrain to inspect elevation</span></div>
<?php if (!$bundleReady): ?>
<div id="environment-error" role="alert">Local engine bundle is not built yet. From the project root, run <code>npm install</code> and then <code>npm run build</code>.</div>
<?php else: ?>
<div id="environment-error" role="alert" hidden></div>
<?php endif; ?></section>
<aside class="environment-controls"><header class="controls-heading"><p class="eyebrow">CORE / WORLD SYSTEMS</p><h1>Environment Lab</h1><p>Seeded planetary terrain driven by CORE's authoritative UWP, terrain seed, and versioned generation parameters.</p></header>
<details class="control-group" open>
<summary><span class="group-name">World &amp; Generation</span><span class="group-meta">01 · PLANET</span></summary>
<div class="control-section">
<label>Universe seed<input id="world-seed" type="text" value="1337" maxlength="120"></label>
<label>Test UWP <input id="test-uwp" type="text" value="A5663100" maxlength="8" placeholder="B55531F0" pattern="[A-Fa-fXx][0-9A-Fa-f]{7}" autocomplete="off"></label>
<input id="test-climate-profile" type="hidden" value="">
<div class="uwp-test-presets" aria-label="World feature test presets">
  <span class="preset-heading">WORLD FEATURE TESTS</span>
  <div class="preset-grid">
    <button type="button" class="secondary-action uwp-preset" data-uwp="A5663100" data-climate="">Temperate</button>
    <button type="button" class="secondary-action uwp-preset" data-uwp="A5203100" data-climate="arid">Desert / Arid</button>
    <button type="button" class="secondary-action uwp-preset" data-uwp="A56A3100" data-climate="">Ocean</button>
    <button type="button" class="secondary-action uwp-preset" data-uwp="A5683100" data-climate="">Wet World</button>
    <button type="button" class="secondary-action uwp-preset" data-uwp="A5683100" data-climate="tropical">Tropical</button>
    <button type="button" class="secondary-action uwp-preset" data-uwp="A5683100" data-climate="frozen">Frozen</button>
    <button type="button" class="secondary-action uwp-preset" data-uwp="A5263100" data-climate="">Thin Atmosphere</button>
    <button type="button" class="secondary-action uwp-preset" data-uwp="A5963100" data-climate="">Dense Atmosphere</button>
    <button type="button" class="secondary-action uwp-preset" data-uwp="A5003100" data-climate="">Airless</button>
  </div>
  <p id="uwp-preset-status" class="control-hint" aria-live="polite">Choose a preset to regenerate the preview with that world's UWP and climate profile.</p>
</div>
<p class="control-hint">Presets affect only this preview. UWP controls atmosphere and surface water; climate presets explicitly set mean surface temperature. Custom UWP remains available above.</p>
<label>Star system<input id="system-number" type="number" min="1" max="100" value="1"></label>
<label>World orbital slot<input id="world-slot" type="number" min="1" max="32" value="1"></label>
<button id="generate-world" class="primary-action" type="button">Resolve CORE world</button>
<div id="uwp-summary" class="world-data-summary">Awaiting authoritative UWP profile.</div>
</div></details><details class="control-group">
<summary><span class="group-name">Camera &amp; Navigation</span><span class="group-meta">02 · VIEW</span></summary>
<div class="control-section">
<label>Terrain detail <output id="detail-value">5 / 8</output><input id="detail" type="range" min="2" max="8" value="5"></label>
<label class="zoom-control">Camera zoom <output id="zoom-value">230 m</output><input id="zoom-distance" type="range" min="25" max="900" step="1" value="230"><span class="zoom-actions"><button id="zoom-in" class="secondary-action" type="button" aria-label="Zoom in">Zoom in +</button><button id="zoom-out" class="secondary-action" type="button" aria-label="Zoom out">Zoom out −</button><button id="reset-view" class="secondary-action" type="button">Reset camera</button></span></label>
<button id="surface-mode" class="primary-action" type="button">Enter surface mode</button>
<p class="control-hint">Keyboard flight controls are shown along the bottom of the viewport. Hold Shift to sprint in every direction. Terrain streams around your position.</p>
</div></details><details class="control-group">
<summary><span class="group-name">Visuals &amp; Lighting</span><span class="group-meta">03 · SCENE</span></summary>
<div class="control-section">
<label>Time of day <output id="time-value">14:00</output><input id="time-of-day" type="range" min="0" max="24" value="14"></label>
<div class="time-playback-controls"><button id="time-play-toggle" class="secondary-action" type="button" aria-pressed="false">Pause cycle</button><label>Cycle speed<select id="time-play-speed"><option value="0.25">0.25× · 80 min day</option><option value="1" selected>1× · 20 min day</option><option value="5">5× · 4 min day</option><option value="20">20× · 1 min day</option><option value="60">60× · 20 sec day</option></select></label></div>
<label>Fog distance <output id="fog-value">220</output><input id="fog-distance" type="range" min="40" max="600" value="220"></label>
<label class="toggle-row"><span>Atmospheric fog</span><input id="fog-enabled" type="checkbox"></label>
<label class="toggle-row"><span>Wireframe terrain</span><input id="wireframe-enabled" type="checkbox"></label>
</div></details><details class="control-group">
<summary><span class="group-name">Weather &amp; Wind</span><span class="group-meta">04 · CLIMATE</span></summary>
<div class="control-section">
<label>Weather<select id="weather-type"><option value="clear">Clear</option><option value="rain">Rain</option><option value="snow">Snow</option></select></label>
<label>Wind speed <output id="wind-value">50 km/h</output><input id="wind-strength" type="range" min="0" max="1800" step="10" value="50"></label>
</div></details><details class="control-group">
<summary><span class="group-name">Water &amp; Surface</span><span class="group-meta">05 · MATERIAL</span></summary>
<div class="control-section water-editor-section"><p class="control-hint">Nearby water uses the built-in Three.js planar-reflection addon. Distant water uses a lightweight non-reflective LOD surface.</p><label class="toggle-row"><span>Render water</span><input id="water-enabled" type="checkbox" checked></label><div id="water-editor-controls"></div></div>
</details><details class="control-group">
<summary><span class="group-name">Development Cache</span><span class="group-meta">06 · LOCAL</span></summary>
<div class="control-section">
<label class="toggle-row"><span>Enable planet chunk cache</span><input id="environment-cache-enabled" type="checkbox" checked></label>
<button id="environment-cache-delete" class="secondary-action" type="button">Delete current planet cache</button>
<p id="environment-cache-status" class="control-hint" aria-live="polite">Cache initializes with the environment.</p>
</div></details><footer class="controls-footer"><div id="world-stats">CORE world metrics will appear after resolution.</div><a href="/core-game-3/roadmap.php">DEVELOPMENT ROADMAP ↗</a></footer>
</aside></main><script>
(() => {
  const meter = document.getElementById("environment-loading");
  const fill = document.getElementById("environment-loading-fill");
  const label = document.getElementById("environment-loading-label");
  window.addEventListener("core-environment-progress", event => {
    const { percent = 0, complete = false } = event.detail || {};
    meter.classList.add("has-progress");
    fill.style.width = Math.max(0, Math.min(100, percent)) + "%";
    meter.setAttribute("aria-valuenow", String(percent));
    label.textContent = complete ? "ENVIRONMENT READY" : "BUILDING ENVIRONMENT · " + percent + "%";
    meter.classList.toggle("is-complete", complete);
  });
  meter.setAttribute("role", "progressbar");
  meter.setAttribute("aria-valuemin", "0");
  meter.setAttribute("aria-valuemax", "100");
})();
</script></body></html>
