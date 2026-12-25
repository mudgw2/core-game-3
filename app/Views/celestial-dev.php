<?php
declare(strict_types=1);
$config = require dirname(__DIR__, 2) . '/config/app.php';
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">
<title>CORE 3.0 — Universe &amp; Celestial Workbench</title>
<link rel="stylesheet" href="/core-game-3/public/assets/css/celestial-dev.css?v=20261225-02">
<script type="module" src="/core-game-3/public/assets/build/celestial/celestial.js?v=20261225-06"></script>
</head>
<body>
<main class="celestial-shell">
<section class="celestial-stage">
<div id="celestial-canvas"></div>
<header class="celestial-header"><a href="/core-game-3/dev/">CORE <span>3.0 / DEV</span></a><div class="header-right"><span>UNIVERSE &amp; CELESTIAL WORKBENCH</span><div class="header-controls">
<label><input id="celestial-play" type="checkbox" checked> PLAY</label>
<label>SPEED <output id="celestial-rate-value">40 days/sec</output><input id="celestial-rate" type="range" min="0" max="100" value="20"></label>
<button id="celestial-time-reset" type="button">RESET</button>
<span>BUILD <?= htmlspecialchars($config['build'], ENT_QUOTES, 'UTF-8') ?></span>
</div></div></header>
<div class="celestial-overlay celestial-status"><span id="celestial-status">INITIALIZING GENERATOR</span><span id="celestial-coordinate">SYSTEM COORDINATES · —</span></div>
<div class="celestial-overlay celestial-help">DRAG · ORBIT &nbsp; / &nbsp; WHEEL · ZOOM &nbsp; / &nbsp; CLICK BODY · INSPECT</div>
</section>
<aside class="celestial-panel">
<header class="panel-heading"><p>CORE / NATURAL UNIVERSE</p><h1>Universe Laboratory</h1><span>Deterministic generation · independent from planetary surface rendering</span></header>
<section class="panel-section">
<h2>Generation</h2>
<label>Universe seed<input id="celestial-seed" value="1337" maxlength="120"></label>
<button id="celestial-generate" class="primary-button" type="button">Load universe</button>
<button id="celestial-universe-view" class="secondary-button" type="button">Universe map</button>
<button id="celestial-constellation-view" class="secondary-button" type="button">Constellation map</button>
<label>Constellation<select id="celestial-constellation"><option value="">Select constellation</option></select></label>
<label>Star system<select id="celestial-system"><option value="">Select system</option></select></label>
<label>World<select id="celestial-world"><option value="">Select world</option></select></label>
<a id="celestial-open-world" class="secondary-button" hidden>Open selected world in Environment Lab →</a>
<p id="celestial-generation-status" class="muted">Awaiting system generation.</p>
</section>
<section class="panel-section">
<h2>System hierarchy</h2>
<div class="hierarchy"><div class="hierarchy-row"><span>UNIVERSE</span><strong id="hierarchy-universe">—</strong></div><div class="hierarchy-row"><span>CONSTELLATION</span><strong id="hierarchy-constellation">—</strong></div><div class="hierarchy-row"><span>STAR SYSTEM</span><strong id="hierarchy-system">—</strong></div><div class="hierarchy-row"><span>PRIMARY STAR</span><strong id="hierarchy-star">—</strong></div></div>
</section>
<section class="panel-section">
<h2>Celestial inventory</h2>
<div id="celestial-inventory" class="inventory"><p class="muted">Generate a system to inspect its bodies.</p></div>
</section>
<section class="panel-section">
<h2>Visualization</h2>
<label class="toggle-label"><span>Show body labels</span><input id="celestial-labels" type="checkbox" checked></label>
<button id="celestial-reset-view" class="secondary-button" type="button">Reset camera</button>
</section>
<section class="panel-section selected-panel">
<h2>Selected body</h2>
<div id="celestial-selected"><p class="muted">Select a star, planet, moon, or belt.</p></div>
</section>
<footer class="panel-footer"><span id="celestial-rules-profile">RULE PROFILE · CORE PROTOTYPE</span><a href="/core-game-3/dev/environment/">ENVIRONMENT LAB →</a></footer>
</aside>
</main>
<script type="module">
const seed=document.getElementById('celestial-seed');
if(!seed.value)seed.value='1337';
</script>
</body>
</html>
