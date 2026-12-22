<?php
declare(strict_types=1);
$config = require dirname(__DIR__, 2) . '/config/app.php';
$build = htmlspecialchars($config['build'], ENT_QUOTES, 'UTF-8');
$version = htmlspecialchars($config['three_version'], ENT_QUOTES, 'UTF-8');
$avatar = htmlspecialchars($config['avatar_asset'], ENT_QUOTES, 'UTF-8');
$catalogEndpoint = htmlspecialchars($config['asset_catalog_endpoint'], ENT_QUOTES, 'UTF-8');
?>
<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">
<title>CORE 3.0 — Model / Avatar Test</title>
<link rel="stylesheet" href="/core-game-3/public/assets/css/game.css">
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@<?= $version ?>/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@<?= $version ?>/examples/jsm/"}}</script>
<script type="module" src="/core-game-3/public/assets/js/main.js?v=20261222-15"></script>
</head><body><main id="game-shell">
<section id="game-viewport" aria-label="CORE model and avatar test environment">
<div id="loading-panel" role="status"><span class="eyebrow">CORE 3.0 / MODEL & AVATAR TEST</span><h1>Initializing test environment</h1><p id="runtime-status">Starting browser runtime…</p></div>
<div id="runtime-error" role="alert" hidden></div><div id="runtime-hud"><div class="brand">CORE <span>3.0</span></div>
<div class="runtime-meta"><span>MODEL / AVATAR TEST</span><span>BUILD <?= $build ?></span><span>THREE.JS r<?= substr($version, 2) ?></span><a class="roadmap-nav-link" href="/core-game-3/roadmap.php">DEVELOPMENT ROADMAP ↗</a></div></div>
<div id="controls-hint"><span><kbd>W</kbd><kbd>S</kbd> MOVE</span><span><kbd>A</kbd><kbd>D</kbd> TURN</span><span><kbd>SHIFT</kbd> RUN</span><span><kbd>SPACE</kbd> JUMP</span><span><kbd>C</kbd> CROUCH</span><span><kbd>X</kbd> CRAWL</span><span>DRAG TO ORBIT</span><span>SCROLL TO ZOOM</span></div>
</section>
<aside id="asset-panel" aria-label="Model asset browser">
<header class="asset-panel-header"><span class="eyebrow">CORE 3.0 / TEST WORKBENCH</span><h1>Asset Library</h1><p>Control an avatar, inspect objects, or test unapproved GLB candidates.</p></header>
<div class="asset-search-wrap"><label for="asset-search">SEARCH MODELS</label><input id="asset-search" type="search" placeholder="Search by model name…" autocomplete="off"></div>
<nav id="asset-filters" aria-label="Asset categories">
<button type="button" data-category="avatar" class="active">Avatars</button>
<button type="button" data-category="object">Objects</button>
<button type="button" data-category="equipment">Equipment</button>
<button type="button" data-category="candidate">Candidates</button>
<button type="button" data-category="discovery">Discover</button>
</nav>
<div id="asset-library-status" role="status">Loading available GLB assets…</div>
<div id="asset-list" aria-live="polite"></div>
<section id="candidate-report" aria-live="polite" aria-label="Candidate GLB diagnostic report"></section>
<footer class="asset-panel-footer">
<div id="asset-selection-status">Current avatar: loading…</div>
<p>Approved: <code>public/assets/models/</code>. Unapproved test files: <code>public/assets/model-candidates/</code>. Candidate files are served to this development workbench but are not approved game assets.</p>
</footer>
</aside>
</main>
<script>
window.CORE_CONFIG = Object.freeze({
 avatarAsset: <?= json_encode($avatar, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>,
 assetCatalogEndpoint: <?= json_encode($catalogEndpoint, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>,
 animationImportEndpoint: '/core-game-3/animation-library-import.php',
 build: <?= json_encode($build) ?>, environment: 'development',
 diagnosticsEndpoint: '/core-game-3/diagnostics.php'
});
</script></body></html>
