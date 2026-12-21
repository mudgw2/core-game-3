# CORE 3.0 — Development environment

Initial integrated browser-runtime implementation slice; not a release-ready game.

## Runtime
- PHP 8.2+
- Three.js 0.188.0 (MIT), pinned in the import map
- Browser WebGL support
- Existing CORE 2 humanoid GLB referenced read-only at /core-game/assets/models/characters/core-humanoid.glb

Three.js and GLTFLoader load from the same pinned jsDelivr release. No paid service or package is required; the browser needs network access to jsDelivr.

## Private server logs
Create the JSON Lines log directory outside the public document root:
sudo install -d -o www-data -g www-data -m 0750 /var/lib/core-game-3/logs

Log file: /var/lib/core-game-3/logs/application.jsonl

If storage is unavailable, browser telemetry is rejected and PHP emits a warning to the Apache error log.

## Controls
- WASD or arrows: walk relative to camera heading.
- Shift + WASD or arrows: run.
- Space: jump (not available while crouching or crawling).
- Hold C: crouch; movement uses the crouch-walk animation.
- Hold X: crawl; X takes precedence if C is also held.
- Drag pointer: orbit camera.
- Mouse wheel: zoom.
- Player height follows the generated terrain surface; jumping uses gravity and returns to terrain contact. Horizontal movement is constrained to terrain bounds.
These are proof-stage controls, not a finalized control scheme.

## Check
Run: php tests/run.php

Browser acceptance remains manual: open /core-game-3/, confirm the GLB visibly renders on the terrain, move, orbit/zoom, resize, reload, and inspect the private JSONL log.

## Limitations
- CORE 2 files/data are not modified; the existing public GLB URL is referenced.
- Terrain is a deterministic test surface, not the final seed/UWP world generator.
- Ground contact and world-edge constraints exist; object-to-object collision does not.
- No accounts, persistence, multiplayer, or release-promotion UI.
- Browser visual/interactive acceptance is not yet verified.
