<?php
declare(strict_types=1);
$config=require dirname(__DIR__,2).'/config/app.php';
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">
<title>CORE 3.0 — Planetary Baseline</title>
<link rel="stylesheet" href="/core-game-3/public/assets/css/environment-workbench.css?v=20261228-03">
</head>
<body class="terrain-test">
<header class="terrain-topbar"><a href="/core-game-3/dev/">CORE <span>3.0 / DEV</span></a><div><strong>SPHERICAL PLANETARY BASELINE</strong><small>DETERMINISTIC GEOGRAPHY · CONTINENTS · OCEANS · RELIEF</small></div></header>
<main class="terrain-layout">
<section class="terrain-viewport"><canvas id="environment-canvas" tabindex="0" aria-label="3D spherical planetary geography"></canvas>
<div class="terrain-hud"><div><b>WORLD STREAM</b><span id="environment-status">INITIALIZING</span></div><div id="environment-stats">Preparing terrain…</div></div>
<div class="terrain-help">DRAG TO ORBIT · SCROLL TO APPROACH · RIGHT-CLICK DISABLED</div></section>
<aside class="terrain-controls"><p class="eyebrow">PLANETARY FOUNDATION / 01</p><h1>Spherical<br>Planet Model</h1><p class="terrain-copy">A deterministic spherical reference world for establishing CORE’s planetary surface foundation. The existing celestial renderer remains separate.</p>
<label for="world-seed">WORLD SEED</label><input id="world-seed" type="text" maxlength="48" value="CORE-PLANET-BASELINE-01"><button id="regenerate-world" type="button">REGENERATE WORLD</button>
<div class="terrain-spec"><h2>BASELINE CHARACTERISTICS</h2><ul><li>Continuous spherical geographic surface</li><li>Seeded 3D noise with no longitude seam</li><li>Large-scale continental landmasses</li><li>Regional relief and mountain uplift</li><li>Elevation-based land coloration</li><li>Independent spherical sea-level surface</li><li>Orbit camera with surface approach zoom</li></ul></div>
<div class="terrain-warning">Baseline scope: visual geography only. Persistent terrain definitions, climate, detailed hydrology, collision and multiplayer traversal will be integrated as separate layers after the planetary shape is approved.</div>
<a class="back-link" href="/core-game-3/dev/">← ALL DEVELOPMENT WORKBENCHES</a></aside>
</main>
<script type="module" src="/core-game-3/public/assets/build/environment/environment.js?v=20261228-02"></script>
</body></html>
