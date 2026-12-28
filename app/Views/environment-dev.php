<?php
declare(strict_types=1);
$config=require dirname(__DIR__,2).'/config/app.php';
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">
<title>CORE 3.0 — Surface Environment Workbench</title>
<link rel="stylesheet" href="/core-game-3/public/assets/css/environment-workbench.css?v=20261228-04">
</head>
<body class="terrain-test">
<header class="terrain-topbar"><a href="/core-game-3/dev/">CORE <span>3.0 / DEV</span></a><div><strong>PLANETARY SURFACE WORKBENCH</strong><small>PLAYABLE TERRAIN · STREAMED CHUNKS · SPHERICAL COORDINATES</small></div></header>
<main class="terrain-layout">
<section class="terrain-viewport"><canvas id="environment-canvas" tabindex="0" aria-label="Playable third-person planetary surface"></canvas>
<div class="terrain-hud"><div><b>SURFACE SIMULATION</b><span id="environment-status">INITIALIZING</span></div><div id="environment-stats">Preparing nearby terrain…</div></div>
<div class="terrain-help">WASD / ARROWS MOVE · DRAG ORBIT CAMERA · SCROLL ZOOM · CLICK VIEW TO FOCUS</div></section>
<aside class="terrain-controls"><p class="eyebrow">ENVIRONMENT FOUNDATION / 01</p><h1>Playable<br>Surface</h1><p class="terrain-copy">A ground-level planetary environment. Only nearby terrain chunks are generated and rendered; the world uses spherical coordinates and a full planetary radius.</p>
<label for="world-seed">WORLD SEED</label><input id="world-seed" type="text" maxlength="48" value="CORE-SURFACE-BASELINE-01"><button id="regenerate-world" type="button">REGENERATE SURFACE</button>
<div class="terrain-spec"><h2>PROTOTYPE FEATURES</h2><ul><li>6,371 km planetary radius</li><li>64 m streamed terrain chunks</li><li>25 nearby chunks active</li><li>32 × 32 terrain samples per chunk</li><li>Deterministic spherical elevation</li><li>Third-person avatar movement proxy</li><li>Distance fog and performance HUD</li></ul></div>
<div class="terrain-warning">Rendering prototype only. Terrain persistence, biome and climate rules, hydrology, collision, structures and multiplayer are not implemented yet. The avatar is a scale and traversal proxy.</div>
<a class="back-link" href="/core-game-3/dev/">← ALL DEVELOPMENT WORKBENCHES</a></aside>
</main>
<script type="module" src="/core-game-3/public/assets/build/environment/environment.js?v=20261228-04"></script>
</body></html>
