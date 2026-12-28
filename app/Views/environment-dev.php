<?php
declare(strict_types=1);
$config = require dirname(__DIR__, 2) . '/config/app.php';
$build = htmlspecialchars((string)($config['build'] ?? 'DEV'), ENT_QUOTES, 'UTF-8');
$bundlePath = dirname(__DIR__, 2) . '/public/assets/build/environment/planetary-prototype.js';
$bundleReady = is_file($bundlePath);
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">
  <title>CORE 3.0 — Planetary Renderer Prototype</title>
  <link rel="stylesheet" href="/core-game-3/public/assets/css/environment-dev.css?v=20261227-07">
  <?php if ($bundleReady): ?><script type="module" src="/core-game-3/public/assets/build/environment/planetary-prototype.js?v=20261227-07"></script><?php endif; ?>
</head>
<body class="environment-workbench">
<main class="prototype-shell">
  <section class="prototype-stage" aria-label="Planetary renderer test viewport">
    <div id="planet-render-host"><div class="viewport-placeholder"><span class="placeholder-kicker">CORE PLANETARY RENDERER</span><strong>RENDERER CLEARED</strong><span>Cesium integration will be initialized here.</span><small>Terrain · Atmosphere · Celestial lighting</small></div></div>
    <header class="stage-header"><a class="core-mark" href="/core-game-3/">CORE <span>3.0</span></a><div class="stage-meta"><span>PLANETARY RENDERER PROTOTYPE</span><span>BUILD <?= $build ?></span></div></header>
    <div class="stage-readout" aria-live="polite"><span id="world-status">WAITING FOR CORE WORLD DATA</span><span id="engine-readout">RENDERER: CLEARED · CESIUM NOT YET INITIALIZED</span><span id="world-identity">WORLD: NOT RESOLVED</span><span id="world-profile">UWP: —</span></div>
    <?php if (!$bundleReady): ?><div id="environment-error" role="alert">Prototype bundle is not built. Run <code>npm install</code> and <code>npm run build</code> from the project root.</div><?php else: ?><div id="environment-error" role="alert" hidden></div><?php endif; ?>
  </section>
  <aside class="prototype-sidebar">
    <header class="sidebar-heading"><p class="eyebrow">CORE / ENVIRONMENT SYSTEMS</p><h1>Planetary Lab</h1><p>Clean renderer staging area. CORE remains authoritative for world identity and procedural generation data.</p></header>
    <section class="control-section">
      <h2>World fixture</h2>
      <label>Universe seed<input id="world-seed" type="text" value="1337" maxlength="120"></label>
      <label>Star system<input id="system-number" type="number" min="1" max="100" value="13"></label>
      <label>World orbital slot<input id="world-slot" type="number" min="1" max="32" value="2"></label>
      <label>Test UWP override<input id="test-uwp" type="text" value="" maxlength="8" placeholder="Use generated UWP" autocomplete="off"></label>
      <button id="resolve-world" class="primary-action" type="button">Resolve CORE world</button>
    </section>
    <section class="control-section"><h2>Authoritative world data</h2><dl class="world-summary">
      <div><dt>World name</dt><dd id="summary-name">—</dd></div><div><dt>World ID</dt><dd id="summary-id">—</dd></div><div><dt>World seed</dt><dd id="summary-seed">—</dd></div><div><dt>Planet radius</dt><dd id="summary-radius">—</dd></div><div><dt>Geography cells</dt><dd id="summary-geography">—</dd></div><div><dt>Terrain algorithm</dt><dd id="summary-terrain">—</dd></div><div><dt>Contract fingerprint</dt><dd id="summary-fingerprint">—</dd></div>
    </dl></section>
    <section class="control-section"><h2>Renderer status</h2><p id="renderer-status" class="status-note">No rendering engine is active. This is intentional while the Cesium foundation is prepared.</p><p class="status-note">Double-click a location on the globe to descend to surface altitude.</p><button id="return-to-orbit" class="primary-action" type="button">Return to orbit</button><p class="status-note">High-detail local surface rendering is a separate upcoming stage.</p><p class="status-note">Water remains deferred until terrain, atmosphere, lighting and camera behavior are stable.</p></section>
    <footer class="sidebar-footer"><a href="/core-game-3/roadmap.php">DEVELOPMENT ROADMAP ↗</a></footer>
  </aside>
</main>
</body></html>
