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
<link rel="stylesheet" href="/core-game-3/public/assets/css/environment-dev.css">
<?php if ($bundleReady): ?>
<script type="module" src="/core-game-3/public/assets/build/environment/environment.js?v=20261222-03"></script>
<?php endif; ?>
</head><body class="environment-workbench"><main class="environment-shell">
<section class="environment-stage" aria-label="Procedural environment preview"><div id="environment-canvas"></div>
<header class="stage-header"><a class="core-mark" href="/core-game-3/">CORE <span>3.0</span></a><div class="stage-meta"><span>ENVIRONMENT DEVELOPMENT</span><span>BUILD <?= $build ?></span><span>THREE r<?= substr($version, 2) ?></span></div></header>
<div class="stage-readout" aria-live="polite"><span id="world-status">INITIALIZING ENGINE</span><span id="engine-readout">ENGINE: WAITING FOR LOCAL BUNDLE</span><span id="world-source-readout">WORLD DATA: LOCAL SANDBOX · UWP/CORE SEED INTEGRATION PENDING</span><span id="terrain-readout">Terrain: awaiting generation</span><span id="pointer-readout">Move pointer over terrain to inspect elevation</span></div>
<?php if (!$bundleReady): ?>
<div id="environment-error" role="alert">Local engine bundle is not built yet. From the project root, run <code>npm install</code> and then <code>npm run build</code>.</div>
<?php else: ?>
<div id="environment-error" role="alert" hidden></div>
<?php endif; ?></section>
<aside class="environment-controls"><header class="controls-heading"><p class="eyebrow">CORE / WORLD SYSTEMS</p><h1>Environment Lab</h1><p>Local terrain sandbox for renderer development. This preview is not yet connected to an authoritative CORE world, UWP profile, or universe seed.</p></header>
<section class="control-section"><div class="section-title"><h2>Sandbox terrain</h2><span>01</span></div>
<label>Temporary sandbox seed<input id="world-seed" type="text" value="CORE-ALPHA-001" maxlength="48"></label>
<label>Demo terrain profile<select id="terrain-profile"><option value="rolling">Rolling hills</option><option value="mountains">Mountainous</option><option value="plains">Open plains</option><option value="islands">Island basin</option></select></label>
<label>Demo elevation <output id="elevation-value">18</output><input id="elevation" type="range" min="2" max="55" value="18"></label>
<label>Mesh detail <output id="detail-value">5</output><input id="detail" type="range" min="2" max="8" value="5"></label>
<button id="generate-world" class="primary-action" type="button">Regenerate sandbox</button></section>
<section class="control-section"><div class="section-title"><h2>Atmosphere & lighting</h2><span>02</span></div>
<label>Time of day <output id="time-value">14:00</output><input id="time-of-day" type="range" min="0" max="24" value="14"></label>
<label>Fog distance <output id="fog-value">220</output><input id="fog-distance" type="range" min="40" max="600" value="220"></label>
<label class="toggle-row"><span>Atmospheric fog</span><input id="fog-enabled" type="checkbox" checked></label>
<label class="toggle-row"><span>Wireframe terrain</span><input id="wireframe-enabled" type="checkbox"></label></section>
<section class="control-section"><div class="section-title"><h2>Environment effects</h2><span>03</span></div>
<label>Weather<select id="weather-type"><option value="clear">Clear</option><option value="rain">Rain</option><option value="snow">Snow</option></select></label>
<label>Wind strength <output id="wind-value">0</output><input id="wind-strength" type="range" min="0" max="100" value="0"></label></section>
<footer class="controls-footer"><div id="world-stats">Sandbox metrics will appear after generation.</div><a href="/core-game-3/roadmap.php">DEVELOPMENT ROADMAP ↗</a></footer>
</aside></main></body></html>
