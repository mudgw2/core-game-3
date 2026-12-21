# CORE 3.0

CORE 3.0 is a clean rebuild. CORE 1.0 and CORE 2.0 are reference-only projects and must not be modified as part of CORE 3.0 work.

## Non-negotiable development rules

1. Build in this repository only: `mudgw2/core-game-3`, branch `main` unless a feature branch is explicitly agreed.
2. Do not copy the previous project wholesale. Reuse only individually inspected and verified assets or code.
3. Do not delete, overwrite, or migrate data from either previous project.
4. Do not introduce placeholder or primitive player characters as substitutes for the supplied GLB.
5. **Three.js is the only 3D engine for CORE 3.0. Babylon.js must not be introduced.**
6. The supplied GLB must be loaded as a GLB through Three.js `GLTFLoader`. Preserve its scene hierarchy, meshes, materials, and skeleton. Any required scale conversion must be explicit and documented.
7. Keep rendering/client code separate from PHP backend code.
8. Make small, reviewable changes. State the files being changed and the purpose before each implementation patch.
9. Validate every patch (PHP syntax where applicable, JavaScript module syntax/import paths, asset paths, and Git diff) before calling it complete.
10. Never claim browser/runtime behavior is verified unless it has actually been run and observed.
11. Do not add remote JavaScript dependencies. Prefer pinned, locally hosted dependencies.

## Application scope

CORE 3.0 is the complete game application, not an avatar viewer. Its application areas include:

- Command overview and game navigation.
- 3D world exploration, planetary environments, terrain, and travel.
- Player characters, appearance, attributes, and equipment.
- Inventory, resources, gathering, and crafting.
- Skills, research, and progression.
- Universe catalog, star systems, planets, and discoveries.
- Administration, configuration, diagnostics, and content operations.
- PHP backend services, authentication, APIs, and persistent game data.

These areas are application scope, not a claim that their gameplay services are already implemented. Each system must be rebuilt and connected with explicit acceptance tests.

## Technical direction

- **3D client:** Three.js r170, locally hosted. No Babylon.js.
- **Character assets:** GLB loaded with Three.js `GLTFLoader`.
- **Backend direction:** PHP 8.2, independently structured from the browser renderer.
- **Data direction:** JSON-backed storage where appropriate, behind defined service/API contracts.
- **Deployment target:** Apache. Keep asset and API paths relative to the deployed application.

The previous project is a source of requirements and individually reviewed assets only. Its rendering implementation is not to be carried forward.

## Current application structure

- `index.html` — application shell, navigation, and game-system workspaces.
- `src/styles.css` — responsive application styling.
- `src/main.js` — client navigation and the character-workspace Three.js preview.
- `assets/vendor/three/0.170.0/` — pinned local Three.js and loader dependencies.
- `assets/models/characters/core-humanoid.glb` — supplied humanoid model.

The overview and navigation are in place. The world, inventory, progression, codex, and administration workspaces currently identify their integration status; they are not represented as completed gameplay systems.

## Milestones

1. **Application foundation:** shared shell, navigation, module boundaries, and visual system.
2. **World client:** Three.js world renderer, coordinate conventions, terrain, environment, and camera.
3. **Character system:** character data, GLB presentation, creation, animation, and equipment.
4. **Backend:** PHP application structure, authentication, API contracts, and persistence.
5. **Gameplay systems:** inventory, resources, crafting, progression, travel, and interaction.
6. **Operations:** administration, diagnostics, QA, and regression coverage.

Build the full application incrementally. Do not substitute isolated technical demos for the game.
