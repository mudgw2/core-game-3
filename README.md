# CORE 3.0 — Model / Avatar Test Environment

The development browser environment is currently focused on inspecting character models, testing locomotion/animation, and previewing objects. It is a test workbench, not the final game world.

## Runtime
- PHP 8.2+
- Three.js 0.188.0 (MIT), pinned in the import map
- Browser WebGL support
- CORE 2.0 model assets are catalogued read-only from `/core-game/assets/models/`
- CORE 3.0 model assets are served from `/core-game-3/public/assets/models/`

Three.js and GLTFLoader load from the same pinned jsDelivr release. No paid service or package is required; the browser needs network access to jsDelivr.

## Adding models
Place GLB files in these CORE 3.0 folders:
- `public/assets/models/avatars/` — controllable character models.
- `public/assets/models/objects/` — object previews.
- `public/assets/models/equipment/` — equipment previews.

The asset catalog discovers GLB files recursively. Character/characters and avatar/avatars folders are categorized as avatars; equipment/gear/weapons/armor folders are categorized as equipment; other model folders are categorized as objects.

CORE 2.0 models are listed from the existing model directory as read-only references. Do not modify CORE 2.0 files or data.

Avatar selection replaces the controlled character while preserving player position and controls. The selected GLB's own animation clips are used when recognized; unsupported animation states fall back to an available idle clip when possible. Object/equipment selection displays the model on a nearby inspection pedestal without changing the controlled avatar. Object model dimensions are measured but native scale is preserved.

## Private server logs
Create the JSON Lines log directory outside the public document root:
```bash
sudo install -d -o www-data -g www-data -m 0750 /var/lib/core-game-3/logs
```
Log file: `/var/lib/core-game-3/logs/application.jsonl`

## Controls
- WASD or arrows: walk relative to camera heading.
- Shift + WASD or arrows: run.
- Space: jump (not available while crouching or crawling).
- Hold C: crouch.
- Hold X: crawl.
- Drag pointer: orbit camera.
- Mouse wheel: zoom.

## Test
Run: `php tests/run.php`

Browser acceptance remains required: switch between multiple avatars, verify each model's visible scale/materials/pose and available animations, exercise movement and jumping, inspect objects, orbit/zoom, resize, reload, and inspect the private JSONL log.

## Test floor
The avatar workbench uses a neutral flat test floor with five-metre grid divisions, distance rings, and 1.8-metre height reference posts. It is deliberately separate from the future procedural environment/terrain test scene.

## Limitations
- CORE 2 files/data are not modified; the catalog reads existing GLBs only.
- Animation names and rig compatibility vary between assets. No automatic retargeting is implemented.
- Object/equipment previews preserve native GLB scale and are displayed on an inspection pedestal.
- Object-to-object collision, attachment points, and equipment fitting are not implemented.
- No accounts, persistence, multiplayer, or release-promotion UI.
- Browser visual/interactive acceptance is still required after deployment.
