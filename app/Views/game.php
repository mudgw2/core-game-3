<?php
declare(strict_types=1);
$config = require dirname(__DIR__, 2) . '/config/app.php';
$build = htmlspecialchars($config['build'], ENT_QUOTES, 'UTF-8');
$version = htmlspecialchars($config['three_version'], ENT_QUOTES, 'UTF-8');
$avatar = htmlspecialchars($config['avatar_asset'], ENT_QUOTES, 'UTF-8');
?>
<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">
<title>CORE 3.0 — Development Environment</title>
<link rel="stylesheet" href="/core-game-3/public/assets/css/game.css">
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@<?= $version ?>/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@<?= $version ?>/examples/jsm/"}}</script>
<script type="module" src="/core-game-3/public/assets/js/main.js"></script>
</head><body><main id="game-shell"><div id="game-viewport" aria-label="CORE 3D development environment">
<div id="loading-panel" role="status"><span class="eyebrow">CORE 3.0 / DEVELOPMENT</span><h1>Initializing environment</h1><p id="runtime-status">Starting browser runtime…</p></div>
<div id="runtime-error" role="alert" hidden></div><div id="runtime-hud"><div class="brand">CORE <span>3.0</span></div>
<div class="runtime-meta"><span>BUILD <?= $build ?></span><span>THREE.JS r<?= substr($version, 2) ?></span></div></div>
<div id="controls-hint"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> MOVE</span><span><kbd>SHIFT</kbd> RUN</span><span><kbd>SPACE</kbd> JUMP</span><span><kbd>C</kbd> CROUCH</span><span><kbd>X</kbd> CRAWL</span><span>DRAG TO ORBIT</span><span>SCROLL TO ZOOM</span></div>
</div></main><script>
window.CORE_CONFIG = Object.freeze({
 avatarAsset: <?= json_encode($avatar, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>,
 build: <?= json_encode($build) ?>, environment: 'development',
 diagnosticsEndpoint: '/core-game-3/diagnostics.php'
});
</script></body></html>
