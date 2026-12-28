<?php
declare(strict_types=1);
$config=require dirname(__DIR__,2).'/config/app.php';
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">
<title>CORE 3.0 — Babylon Terrain Test</title>
<link rel="stylesheet" href="/core-game-3/public/assets/css/environment-workbench.css?v=20261228-02">
</head>
<body class="terrain-test">
<header class="terrain-topbar"><a href="/core-game-3/dev/">CORE <span>3.0 / DEV</span></a><div><strong>BABYLON.JS TERRAIN PROTOTYPE</strong><small>SEEDED HEIGHTFIELD · STREAMED CHUNKS · DISTANCE LOD</small></div></header>
<main class="terrain-layout">
<section class="terrain-viewport"><canvas id="environment-canvas" tabindex="0" aria-label="3D procedural terrain test"></canvas>
<div class="terrain-hud"><div><b>WORLD STREAM</b><span id="environment-status">INITIALIZING</span></div><div id="environment-stats">Preparing terrain…</div></div>
<div class="terrain-help">CLICK VIEW · WASD MOVE · MOUSE LOOK</div></section>
<aside class="terrain-controls"><p class="eyebrow">RENDERING EXPERIMENT / 01</p><h1>Procedural<br>Planet Surface</h1><p class="terrain-copy">A separate Babylon.js test bed. This does not replace the existing celestial renderer.</p>
<label for="world-seed">WORLD SEED</label><input id="world-seed" type="text" maxlength="48" value="CORE-LOWPOLY-01"><button id="regenerate-world" type="button">REGENERATE WORLD</button>
<div class="terrain-spec"><h2>ACTIVE TECHNIQUES</h2><ul><li>Deterministic value-noise heightfield</li><li>5 × 5 streamed chunk window</li><li>40 / 24 / 12 segment distance LOD</li><li>Edge skirts to conceal terrain cracks</li><li>Height + slope vertex coloration</li><li>Separate water surface</li><li>Flat-shaded low-poly lighting</li></ul></div>
<div class="terrain-warning">Prototype scope: local rendering only. PHP remains the account and persistence layer; authoritative multiplayer movement is a later WebSocket service decision.</div>
<a class="back-link" href="/core-game-3/dev/">← ALL DEVELOPMENT WORKBENCHES</a></aside>
</main>
<script type="module" src="/core-game-3/public/assets/build/environment/environment.js?v=20261228-02"></script>
</body></html>
