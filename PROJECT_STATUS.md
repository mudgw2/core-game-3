# CORE 3.0 — Project Status

**Last verified:** 2026-12-21  
**Verified against commit:** documentation baseline; application runtime not yet audited  
**Verification environment:** Ubuntu server running Apache2; Blender is installed on the same host (owner-reported; version, executable path, permissions, and runtime invocation still to be verified).

Only record facts that have been inspected or tested. Separate implemented, partially implemented, planned, broken, and unverified functionality.

## Current application state

The CORE 3.0 repository currently contains its initial engineering/documentation framework and Obsidian source notes. A complete application implementation has not yet been audited or established.

## Current web UI state

Not yet implemented or audited.

## Current rendering state

Not yet demonstrated. A viable, navigable Three.js environment is the first implementation proof-of-concept and a gate before broader application/gameplay development.

## Available server tooling

- The hosting server runs Ubuntu with Apache2.
- Blender is installed on that same server.
- Blender may be useful later for server-side procedural asset generation, conversion, validation, or batch processing. No CORE 3.0 Blender workflow has been selected or tested.
- Still to verify before relying on Blender: installed version, executable path, service-user permissions, headless operation, resource limits, and safe output locations.

## Implemented subsystems

TODO: Include evidence such as file paths, tests, or observed workflows.

## Known defects

| ID | Defect | Reproduction | Impact | Relevant files | Status |
|---|---|---|---|---|---|
| TODO | | | | | |

## Unverified areas

- Three.js environment viability and browser/runtime behavior.
- GLB asset loading and integrated display.
- Terrain/world generation and UWP-driven environmental generation.
- Blender availability and suitability for any future server-side workflow.
- Multiplayer library and network architecture.
- Application/backend implementation and persistence contracts.

## Current development task

Reconcile the source design notes and update the architecture/decision records. Then define and execute a narrow Three.js environment proof-of-concept before committing to the wider game rebuild.

## Last known good checkpoint

- Git commit/tag: TODO
- What was actually verified: Repository documentation scaffold and Obsidian notes are present on `main`.
- Known limitations at that checkpoint: No viable 3D world environment has been demonstrated; no application/runtime acceptance has been completed.
