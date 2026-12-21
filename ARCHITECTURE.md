# CORE 3.0 — Technical Architecture

**Status:** Current architecture direction; implementation not yet proven  
**Last reconciled:** 2026-12-21

## Authority and source notes

The original Obsidian notes remain the historical design starting point. CORE 3.0 updates and clarifications are recorded in:

- `docs/obsidian/CORE - Project Overview/CORE 3.0 Direction and Scope.md`
- `docs/obsidian/CORE - Design Principles/CORE - Design Principles 3.0.md`
- `docs/obsidian/CORE - System Architecture/CORE - System Architecture 3.0.md`
- `docs/obsidian/CORE - Data Architecture/CORE - Seeds and UWP.md`
- `docs/obsidian/CORE - Persistence and Saves/CORE - Persistence and Saves 3.0.md`
- `docs/obsidian/CORE - Development Roadmap/CORE 3.0 Development Roadmap.md`

Where earlier notes conflict with these 3.0 updates, the 3.0 updates and accepted records in `DECISIONS.md` take precedence. The original notes are retained as context and are not silently rewritten.

## Confirmed project constraints

- Three.js is the 3D renderer. Babylon.js is prohibited.
- Free/open-source tools and dependencies only; CORE is a personal hobby project with no commercial tooling budget.
- Prefer the latest stable compatible JavaScript library releases. Verify official release information and pin exact versions; do not blindly adopt incompatible major versions or prereleases.
- Code must be modular and cohesive. No monolithic PHP pages or giant JavaScript files.
- The first implementation gate is a viable, navigable Three.js environment, demonstrated in the actual browser and accepted by the owner.
- Seeds, generator version/configuration, UWP, generated baseline, and persistent state are distinct concepts.
- Multiplayer library selection remains open pending evaluation and approval.
- Ubuntu/Apache2 hosting, owner CLI access, Visual Studio Code, Git, and server-installed Blender are the known development context. Verify server-specific facts before relying on them.

## First implementation gate: 3D environment proof

The first runtime milestone must demonstrate an integrated browser environment with:

- A real GLB correctly displayed in Three.js.
- Visible terrain/ground, sky or atmosphere, lighting, and surrounding environment.
- A correctly scaled player/avatar positioned relative to the ground.
- Usable camera and input.
- Demonstrated movement, ground contact, and collision/navigation constraints.
- Stable initialization, resize, reload, cleanup, and useful diagnostics.
- Browser-level visual and interactive acceptance.

A static avatar, isolated model preview, successful GLB request, or geometry-buffer test is insufficient.

## Application architecture

The intended server-side foundation remains modular object-oriented PHP, with JSON/flat-file storage as the initial direction. Exact implementation details must be established from inspected code and tested contracts.

Keep responsibilities separate:
- HTTP entry/routing and controllers.
- Application services/use cases.
- Domain modules and rules.
- Persistence interfaces and infrastructure.
- Browser application shell and page composition.
- Three.js runtime, world/terrain, assets, camera, player input/movement, and diagnostics.
- Networking, only after the multiplayer decision is approved.

Pages and entry points may coordinate components but must not contain entire feature implementations. Split by cohesion and responsibility, not arbitrary line counts.

## World generation and data

Generation identity must account for seed, generator version, configuration, and applicable world-generation rules. UWP is provisionally the Traveller-style Universal World Profile and must be formally specified before implementing its schema or field mappings.

Keep separate:
- Seed and generation inputs.
- Generator version/configuration.
- UWP/profile schema and values.
- Stable universe/world IDs.
- Generated baseline data.
- Persistent changes.

The same supported generation inputs should produce equivalent baseline output. Regeneration must not silently erase persistent state.

## Multiplayer

No library is selected. Evaluate Colyseus (used by CORE 2) and alternatives against browser support, server runtime, PHP integration, authoritative state, persistence, synchronization, security, reconnection, deployment, maintenance, and cost. Record the final choice in `DECISIONS.md` before adding a dependency. The first local 3D proof does not depend on multiplayer.

## Hosting and Blender

The application is hosted on Ubuntu with Apache2. The owner has full CLI access and can supply exact command output. Blender is installed on the server and may be useful for future headless asset generation or processing. Verify its version, path, permissions, headless behavior, resource limits, and output validation before designing automation around it.

## Open decisions

See the 3.0 system architecture note for the complete list. Key items include exact Three.js version/delivery, browser baseline, terrain and movement algorithms, UWP schema/mappings, generator versioning, multiplayer topology, and persistence concurrency/recovery.


## Exception handling and operational observability

Exception handling and structured logging are mandatory engineering requirements (DEC-009). Failure-prone boundaries—including request handling, service operations, persistence, generation, asset loading, browser initialization, network calls, and cleanup—must have deliberate error propagation, recovery, and diagnostics. Do not mechanically wrap every line; use narrow try/catch blocks at meaningful boundaries, preserve stack/cause, avoid swallowed errors, and guarantee cleanup where required.

Each browser instance must generate a correlation ID and report startup milestones, browser/runtime capabilities, Three.js/renderer initialization, critical subsystem initialization, asset outcomes, runtime errors and unhandled rejections, network failures, WebGL context events, and cleanup. A server endpoint validates and sanitizes these events and writes structured text/JSON records under a private application log directory such as /log or /logs, outside the public document root. Apply authentication or abuse protection, field allowlists, size/rate limits, rotation/retention, and strict secret/PII exclusions. The browser sends telemetry; it cannot write directly to the server filesystem. Logging must be best-effort and must not block or crash the game.