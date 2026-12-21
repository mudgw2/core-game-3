# CORE 3.0 — Project Status

**Last updated:** 2026-12-21  
**Documentation baseline:** 3.0 direction addenda committed to `main`  
**Verification environment:** Ubuntu server running Apache2; Blender is installed on the same host (owner-reported; version, executable path, permissions, and runtime invocation remain unverified).

Only record facts that have been inspected or tested. Separate implemented, partially implemented, planned, broken, and unverified functionality.

## Current application state

The repository contains the engineering framework and source Obsidian notes, with a new CORE 3.0 direction/architecture/roadmap documentation layer. A complete application implementation and runtime have not yet been audited or established.

## Current web UI state

Not yet implemented or audited.

## Current rendering state

Not yet demonstrated. A viable, navigable Three.js environment is the first implementation proof-of-concept and a gate before broader application/gameplay development.

## Available server tooling

- The hosting server runs Ubuntu with Apache2.
- Blender is installed on that same server.
- Blender may be useful later for server-side procedural asset generation, conversion, validation, or batch processing. No CORE 3.0 Blender workflow has been selected or tested.
- Still to verify before relying on Blender: installed version, executable path, service-user permissions, headless operation, resource limits, and safe output locations.
- The owner has full CLI access and can provide exact command output for environment inspection and runtime verification.

## Implemented subsystems

No application subsystem is currently claimed as implemented or verified by this status record. Documentation and repository engineering instructions are present.

## Known defects

No CORE 3.0 runtime defects have been audited yet. This is not a claim that the runtime is defect-free.

## Unverified areas

- Three.js environment viability and browser/runtime behavior.
- GLB asset loading and integrated display.
- Terrain/world generation and UWP-driven environmental generation.
- Blender availability and suitability for any future server-side workflow.
- Multiplayer library and network architecture.
- Application/backend implementation and persistence contracts.
- Actual server PHP/Node/browser dependency versions and deployment configuration.

## Current development task

Phase 0 documentation reconciliation has an initial 3.0 direction baseline. The next implementation target is Phase 1: the narrow Three.js environment proof described in `docs/obsidian/CORE - Development Roadmap/CORE 3.0 Development Roadmap.md`.

Before implementation, inspect the current CORE 3.0 repository and confirm the server/runtime environment. Do not expand into unrelated game systems.

## Last known good checkpoint

- Git branch: `main`
- What was actually verified: Documentation files and Obsidian source notes were committed to the repository.
- Known limitations: No viable 3D world environment has been demonstrated; no application/runtime acceptance has been completed.
