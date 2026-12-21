# CORE — System Architecture 3.0

**Status:** Direction accepted; detailed implementation remains to be proven  
**Effective date:** 2026-12-21

This document updates the original proposed architecture. It does not claim that the architecture has already been implemented.

## 1. Architecture objectives

CORE 3.0 is a browser-based science-fiction sandbox with a modular PHP backend, JSON/flat-file persistence as the initial direction, and a Three.js browser renderer.

The first implementation gate is a working, navigable 3D environment. The architecture must support that proof without prematurely implementing the entire game.

## 2. Technology decisions

- **PHP:** server-side application, domain services, validation, persistence, and authoritative operations.
- **JSON and flat files:** initial data/configuration/persistence direction. Storage contracts, locking, recovery, and concurrency must be verified before shared writes are relied upon.
- **HTML/CSS:** browser structure and presentation, with CSS separated from behavior.
- **JavaScript:** browser interaction and 3D runtime, using cohesive ES modules where compatible with deployment.
- **Three.js:** the only approved 3D renderer. Babylon.js is prohibited.
- **Blender:** installed on the Ubuntu Apache2 host; optional future tool for asset generation, conversion, inspection, or batch processing. Verify version/path/permissions/headless use before relying on it.
- **Multiplayer:** library not yet selected. Candidate evaluation is a separate architecture decision.
- **Tooling:** tools and dependencies must be free to use for the intended personal hobby workflow; prefer open-source options; no paid service or commercial software dependency.

For JavaScript libraries, choose the latest stable compatible versions at implementation time. Verify official release information and compatibility, then pin exact versions in the repository's dependency/lock records. Do not assume a version number from memory.

## 3. Runtime separation

The architecture should keep these responsibilities distinct:

1. **Application entry and routing:** request entry, route selection, response dispatch.
2. **Controllers/HTTP boundary:** parse requests, validate boundary input, invoke application services, format responses.
3. **Application services:** coordinate use cases without embedding unrelated domain rules.
4. **Domain modules:** own game concepts, invariants, and rules.
5. **Persistence infrastructure:** read/write data through explicit repositories or storage contracts; do not expose raw storage files as public APIs.
6. **Browser application shell:** bootstrapping, page lifecycle, and coordination.
7. **3D runtime:** renderer/scene lifecycle, world composition, assets, camera, controls, animation, and disposal.
8. **Player interaction:** input mapping, movement intent, movement/collision, and camera behavior.
9. **Diagnostics:** structured runtime and server diagnostics with non-sensitive context.

These are responsibility boundaries, not a demand to create a separate file for every function. Use focused files and cohesive modules. Do not create monolithic pages or giant JavaScript files.

## 4. First 3D vertical slice

The proof should be a real integrated browser environment, not a detached avatar demonstration.

Minimum stages:

1. Initialize the selected Three.js runtime and renderer.
2. Load a real GLB through a compatible loader and confirm its visible scale, orientation, materials, and position.
3. Create a visible environment with ground/terrain, sky or atmosphere, lighting, and an understandable horizon/surrounding space.
4. Place the player/avatar correctly relative to the ground.
5. Implement a defined camera and input model.
6. Demonstrate movement, ground contact, collision or movement constraints, and navigation.
7. Handle resize, reload, renderer failure, and resource cleanup.
8. Capture diagnostics and performance observations.
9. Complete browser visual and interactive acceptance.

The first slice can use bounded/test terrain and a limited asset set. It must nevertheless be navigable and integrated. Do not broaden it into unrelated game systems.

### Acceptance evidence

The gate passes only after:
- The actual browser runtime shows the GLB and environment correctly.
- The player can move and the camera remains usable.
- Ground interaction is demonstrated.
- Failure states are visible in diagnostics.
- Reinitialization/reload is stable.
- The owner has inspected and accepted the browser behavior.

Static checks and loader success are necessary but insufficient.

## 5. Procedural world architecture

The generator must separate:
- Seed and normalized generation inputs.
- Generator version and configuration.
- Structured world profile (UWP).
- Generated baseline world data.
- Persistent changes made by gameplay or administration.

A generation result must be reproducible for the same supported seed, generator version, configuration, and profile rules. The UWP should influence world characteristics and environmental generation. It must not be treated as the seed or as the unique internal ID.

Generation should use deterministic substreams or equivalent stable partitioning so unrelated generation changes do not unnecessarily perturb all generated content. The exact algorithm and versioning scheme remain to be specified and tested.

## 6. Server and Blender deployment context

The hosting environment is Ubuntu with Apache2. The owner has full CLI access and can provide exact command output for diagnostics.

Blender is installed on the server. Before any automated workflow is adopted, verify:
- Blender version and executable path.
- Whether it runs headlessly under the intended service account.
- File permissions and safe output directories.
- Memory/CPU constraints and execution time.
- How generated files are validated and promoted into approved asset locations.

Do not run untrusted uploaded Blender scripts or allow arbitrary user prompts to execute as server-side code. Any generation service needs input validation, resource limits, isolated execution, and explicit output validation.

## 7. Multiplayer architecture

No multiplayer library is approved yet. CORE 2's Colyseus implementation is a candidate for evaluation, not a binding decision.

Evaluate at least:
- Browser client support and current maintenance.
- Server runtime and deployment requirements.
- PHP interoperability and service boundaries.
- Server-authoritative simulation/state.
- Persistence and transaction boundaries.
- Player/world synchronization and message validation.
- Authentication/authorization integration.
- Reconnection, timeouts, and failure recovery.
- Hosting, security, observability, and free licensing/cost.

Do not add the library before the decision is recorded. The first local 3D proof must not depend on multiplayer.

## 8. Asset and dependency policy

Use tools and appropriately licensed assets that are free to use for the intended personal hobby workflow; prefer open-source tools. Record provenance and license information for third-party assets.

Use the latest stable compatible JavaScript library versions at the time of adoption. Pin exact versions. Avoid runtime dependencies on remote CDNs where local reproducible dependencies are practical and consistent with the deployment design.

## 9. Open decisions

- Exact Three.js stable version and package delivery strategy.
- Browser support baseline and build tooling.
- Terrain representation and generation algorithm.
- Camera and movement model.
- Collision/navigation approach.
- GLB asset conventions and validation pipeline.
- UWP field encoding and mappings.
- Generator versioning and deterministic stream design.
- Multiplayer library and topology.
- Persistence concurrency/locking and recovery.
- API boundary and authentication model.

Resolve each decision with evidence from the proof or an explicit owner approval, not by assumption.


## 10. Exception handling, logging, and browser diagnostics

DEC-009 makes exception handling and operational logging mandatory. Use narrow try/catch/finally boundaries around failure-prone operations and lifecycle transitions. Do not wrap every line mechanically, use exceptions for normal validation, swallow errors, or continue with partially initialized state. Preserve error causes/stacks, report actionable context, and guarantee cleanup where possible.

A shared structured logging design must cover server request/service/persistence operations and the browser runtime. Each browser instance creates a correlation ID and records startup stage/timing, app build, browser/platform, viewport/device pixel ratio, WebGL capability, Three.js/renderer initialization, scene/camera/input/world/player subsystem outcomes, critical asset load results, runtime errors, unhandled promise rejections, critical network failures, WebGL context loss/restoration, and cleanup. Browser diagnostics are sent to a protected server endpoint; server-side validation, sanitization, field allowlisting, size/rate limits, and correlation are required before persistence. Persist text or JSON (prefer JSON Lines) in a private /log or /logs directory outside the public document root, with restrictive permissions and rotation/retention. Exclude secrets and unnecessary personal data. Logging must be best-effort and must not stall or crash the browser runtime. Test normal and induced failure paths, including inaccessible log storage.

## 11. Development, testing, staging, and live environments

DEC-010 establishes a four-stage release lifecycle.

### Development
A dedicated browser-accessible URL serves the current selected development commit. It is the place for rapid visual and interactive work on the integrated Three.js environment. The UI and server must report the exact deployed commit SHA, commit message, and deployment timestamp so a Git push is not confused with a successful deployment.

### Testing
A constrained server-side runner executes the required checks against the exact immutable candidate artifact/commit. The initial suite should grow with the codebase and include PHP/JavaScript syntax, unit and integration tests, dependency/version and architecture policy checks (including a prohibition on Babylon.js), logging/security checks, and browser tests where practical. Manual visual/interactive acceptance remains mandatory for the 3D environment gate. A failed or missing required check blocks promotion.

### Staging
Staging hosts the same candidate artifact that passed Testing. It must be isolated from Development and Live in mutable data, credentials, configuration, and logs while remaining as close to Live as practical. The owner reviews the actual browser application here before approval.

### Live
Live receives only an explicitly owner-approved artifact. No automatic promotion is permitted. Retain the last known-good release for code rollback; data/schema changes require separately planned backups and recovery.

### Administration/control interface
The initial administration interface is an operational release dashboard, not yet the complete game administration system. It must show:
- Each environment's URL, status, deployed commit SHA/message, and deployment time.
- Candidate commit/artifact identity and change summary.
- Required test names, status, timestamps, and actionable failure output.
- Current stage, promotion eligibility, owner approval/rejection, and promotion history.
- Deployment/job activity and correlated logs without exposing secrets.

Actions must be authenticated, authorized, CSRF-protected, explicitly confirmed, and audited. The browser-facing PHP application must not execute arbitrary commands. A separate least-privilege runner accepts only allowlisted job types and validated immutable commit/artifact identifiers. The mechanism for receiving pushes and scheduling jobs is intentionally unresolved until the repository and server are inspected.

### Environment isolation and deployment facts
Keep source, build artifacts, per-environment configuration, mutable data, logs, backups, and secrets separate. Development and staging must not share production credentials or writable production data. Keep runtime logs outside the public document root. Do not put environment deployment copies inside the source repository.

The exact development/staging hostnames, Apache virtual hosts, document roots, deployment paths, service users, and job runner are host-specific facts. Inspect and verify them before implementation; never guess them or silently change existing server configuration.

