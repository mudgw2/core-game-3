# CORE 3.0

CORE 3.0 is a clean rebuild. CORE 1.0 and CORE 2.0 are reference-only projects and must not be modified as part of CORE 3.0 work.

## Non-negotiable development rules

1. Build in this repository only: `mudgw2/core-game-3`, branch `main` unless a feature branch is explicitly agreed.
2. Do not copy the previous project wholesale. Reuse only individually inspected and verified assets or code.
3. Do not delete, overwrite, or migrate data from either previous project.
4. Do not introduce placeholder or primitive player characters as substitutes for the supplied GLB.
5. The supplied GLB must be loaded as a GLB through Three.js `GLTFLoader`. Preserve its scene hierarchy, meshes, materials, and skeleton. Any required scale conversion must be explicit and documented.
6. Keep rendering/client code separate from PHP backend code.
7. Make small, reviewable changes. State the files being changed and the purpose before each implementation patch.
8. Validate every patch (PHP syntax where applicable, JavaScript module syntax/import paths, asset paths, and Git diff) before calling it complete.
9. Never claim browser/runtime behavior is verified unless it has actually been run and observed.
10. Do not add remote JavaScript dependencies. Prefer pinned, locally hosted dependencies.

## Initial technical direction

The previous project used PHP 8.2, an MVC/OOP structure, JSON-backed data, Apache, and Three.js. These are reference points, not permission to copy the previous implementation.

The intended separation is:

- **Game client:** Three.js rendering, GLB asset loading, camera, movement, scene/environment, and interaction.
- **Backend:** PHP 8.2 application, authentication, APIs, game data, and persistence.
- **Shared contract:** Explicit API request/response formats; the client must not depend on PHP templates to run the 3D scene.

Final directory structure, coordinate conventions, dependency versions, persistence format, and deployment layout must be documented and agreed before those systems are implemented.

## Milestones

### M0 — Repository foundation
- Establish project rules and architecture decisions.
- Keep the working tree minimal.
- No gameplay or renderer code.

### M1 — Minimal 3D proof
- A browser page creates a Three.js renderer.
- The supplied CORE humanoid GLB loads using GLTFLoader and is visibly rendered.
- No substitute geometry, custom avatar reconstruction, or animation system.
- Record the exact asset path, loader path, and any unit conversion.
- Verify in the target browser before proceeding.

### M2 — Character presentation
- Add camera framing and basic input only after M1 is verified.
- Preserve the GLB's authored hierarchy and transforms unless a measured issue requires a documented adjustment.

### M3 — World foundation
- Add a minimal test environment and establish world units/coordinate conventions.
- Validate scale and camera behavior in a small scene before introducing planetary-scale coordinates.

### M4 — Backend connection
- Add PHP APIs and persistence after the client prototype is stable.
- Define and test API contracts independently.

### M5 — Game systems
- Add gameplay systems incrementally, with a testable acceptance criterion for each.

## Current status

M1 implementation is committed:
- Static entry page: `index.html`
- Renderer and direct GLB load: `src/main.js`
- Page styling: `src/styles.css`
- Locally vendored Three.js r170 and its GLTFLoader utility dependency under `assets/vendor/three/0.170.0/`

The model binary is not included yet. The inspected CORE 2.0 candidate and exact copy destination are documented in `assets/models/characters/README.md`. M1 remains pending until the unchanged GLB is copied into place and the page is verified in the target browser.
