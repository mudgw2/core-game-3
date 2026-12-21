# CORE 3.0 — Project Status

**Last updated:** 2026-12-21  
**Latest implementation commit:** `873b734281cbb6eeff4e270bc248e66011102530`
**Documentation baseline:** 3.0 direction addenda committed to `main`  
**Verification environment:** Ubuntu server running Apache2; Blender is installed on the same host (owner-reported; version, executable path, permissions, and runtime invocation remain unverified).

Only record facts that have been inspected or tested. Separate implemented, partially implemented, planned, broken, and unverified functionality.

## Current application state

The asset browser now scans approved avatars exclusively from `public/assets/models/avatars/`; it no longer scans the whole `models/` tree. Candidate GLBs remain isolated in `public/assets/model-candidates/` and appear only in the Candidates filter. The default runtime avatar is selected dynamically from the approved avatar directory; there is no candidate or external-project fallback. If no approved avatar exists, startup reports that condition rather than silently loading an unapproved model.

CORE 3.0 asset isolation is enforced in configuration: asset source filesystem paths are rooted at this repository, CORE 2.0 is no longer registered as an asset source, and the workbench bootstrap avatar points to the existing CORE 3.0 `model-candidates/Elf_Male.glb` because `models/avatars/` is currently empty. This candidate remains unapproved; it is used only to allow the development workbench to initialize while approved avatar assets are prepared. A regression test checks configured asset roots and URLs for cross-project references.

A minimal PHP/Three.js development test workbench is present in source. It includes a bounded test environment, GLB asset catalog, player/avatar loading, camera, locomotion controller, animation controller, and browser/server diagnostics. The integrated browser experience has not yet been accepted.

## Current web UI state

A minimal model/avatar workbench and asset library are implemented in source. Candidate models have a separate workbench category and diagnostic report; category buttons now display discovered asset counts so candidate availability is visible without opening the filter. The rendered UI has not been browser-verified against the no-borders design rule.

## Current rendering state

A bounded Three.js model/avatar test environment is implemented in source. The controller uses local -Z as forward; the configured default and candidate avatar import path now rotates +Z-authored GLBs by 180 degrees during loading. A/D rotate the player and W/S move along the player's facing direction; camera orbit remains independent. The game canvas suppresses the browser context menu so right-button camera use does not open the native image/context menu; browser behavior still requires owner verification. Orientation mapping has unit-test coverage but still requires visual verification in the actual browser. The environment is not yet an accepted Phase 1 baseline.

## Available server tooling

- The hosting server runs Ubuntu with Apache2.
- Blender is installed on that same server.
- Blender may be useful later for server-side procedural asset generation, conversion, validation, or batch processing. No CORE 3.0 Blender workflow has been selected or tested.
- Still to verify before relying on Blender: installed version, executable path, service-user permissions, headless operation, resource limits, and safe output locations.
- The owner has full CLI access and can provide exact command output for environment inspection and runtime verification.

## Implemented in source (runtime acceptance pending)

- PHP front controller, game page, and structured server/browser diagnostics.
- Three.js bounded test environment with avatar loading, object preview, follow camera, and resize/cleanup handling.
- GLB asset catalog for CORE 3 approved models and CORE 2 read-only reference models.
- Separate unapproved candidate folder at `public/assets/model-candidates/`; candidate binaries are Git-ignored and served to the development workbench.
- Candidate GLB inspection for meshes/geometry, skeletons/bone regions, sampled skin weights, animation tracks/targets, materials/textures, dimensions, and basic compatibility heuristics.
- Player control baseline: A/D character turning; W/S movement relative to character facing; independent mouse camera orbit; walk/run/crouch/crawl/jump states.
- Unit/regression tests for player turning/movement, animation state, avatar forward-axis normalization, and asset catalog classification.

These are source-code implementation claims, not claims of successful deployment or browser acceptance.

## Known limitations and defects

- Candidate diagnostics are heuristic and cannot prove correct skin deformation, retargeting, or animation quality.
- Candidate files are intentionally web-accessible to the development workbench; do not store confidential or restricted assets there.
- Candidate preview is selected automatically as an avatar when basic skeletal heuristics pass, otherwise as an object. No conversion or retargeting is performed.
- Avatar forward-axis configuration currently defaults to +Z for the default and candidate GLBs; assets authored facing -Z need an explicit `forwardAxis: 'negative-z'` override when asset metadata support is added. The actual facing direction must still be visually checked. Turn-in-place animation clips are not mapped as a separate state.
- The workbench's integrated 3D behavior, model orientation, collision/navigation, performance, and cleanup still require browser acceptance.

## Unverified areas

- Actual browser rendering and interactive acceptance of the Three.js environment.
- Actual browser verification of character turning, locomotion, animation, avatar forward orientation, and candidate previews.
- Terrain/world generation and UWP-driven environmental generation.
- Blender availability and suitability for any future server-side workflow.
- Multiplayer library and network architecture.
- Application/backend implementation and persistence contracts.
- Actual server PHP/Node/browser dependency versions and deployment configuration.

## Current development task

Phase 0 documentation reconciliation has an initial 3.0 direction baseline. The immediate target remains Phase 1 acceptance: test the movement baseline and candidate inspection in the actual browser, fix observed issues, and only then consider the integrated environment proof complete.

Before implementation, inspect the current CORE 3.0 repository and confirm the server/runtime environment. Do not expand into unrelated game systems.

## Last known good checkpoint

- Git branch: `main`
- What was actually verified: The candidate directory, catalog integration, GLB inspection module, revised movement controller, and regression tests are committed to `main`.
- Automated tests: The owner ran `php tests/run.php` immediately before the latest context-menu patch; PHP syntax checks (9 files), the asset catalog test, 14 JavaScript tests, and JavaScript syntax checks (11 files) all passed. The latest context-menu patch itself has not yet been retested.
- Known limitations: No actual browser acceptance or deployment verification has been completed.

## Release workflow status

**Decision:** DEC-010 is accepted. CORE 3.0 is to use Development → Testing → Staging → Live with a protected administration/control interface and explicit owner approval for promotion.

**Implementation status:** Not implemented or verified. No development URL, staging deployment, deployment runner, test-job interface, or release administration UI is currently claimed to exist.

**Next infrastructure work:**
- Inspect the repository's actual source/build structure and current GitHub workflow capabilities.
- Inspect Ubuntu/Apache virtual hosts, document roots, DNS/available hostnames, PHP/runtime versions, service accounts, permissions, and existing deployment directories.
- Agree the development URL and deployment roots from verified host facts.
- Design isolated environment configuration/data/log paths and a least-privilege runner.
- Implement a small administration control surface and automated checks, then verify a real browser session at the development URL.
- Keep the Phase 1 integrated Three.js environment proof as the first game-runtime acceptance gate.

Do not infer that a pushed commit is deployed merely because it exists on GitHub. Display and verify the exact deployed commit SHA in each environment. Do not use production data or credentials in development/staging.

