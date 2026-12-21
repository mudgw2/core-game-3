# CORE 3.0 — Development Roadmap

**Status:** Active planning baseline  
**Effective date:** 2026-12-21  
**Project repository:** mudgw2/core-game-3

This roadmap supersedes the old CORE 0.1.x release sequence and its backend-workbench-first priority for CORE 3.0. The old roadmap remains historical reference material and must not be treated as the current implementation plan.

## Guiding rule

Do not commit to broad game/application implementation until a viable, navigable Three.js environment has been demonstrated and accepted. Each phase has an observable exit gate. Do not mark a phase complete based on plans, code presence, or unverified assumptions.

## Phase 0 — Requirements and architecture reconciliation

**Objective:** Establish a consistent, current specification using the original Obsidian notes as starting material.

Work:
- Preserve the original note hierarchy and historical content.
- Record the current 3.0 direction, decisions, constraints, and unresolved questions.
- Define Three.js as the renderer and prohibit Babylon.js.
- Define the free/open-source tooling requirement and stable dependency policy.
- Define the no-monolithic-pages rule.
- Separate seed, generator version/configuration, UWP, generated baseline, and persistent state.
- Keep multiplayer library selection open pending evaluation.
- Reconcile the repository engineering instructions with the updated notes.

Exit gate:
- Current direction and known unknowns are documented.
- Conflicts with old milestones are explicitly identified.
- No application implementation is started from undocumented assumptions.

## Phase 1 — Three.js environment proof

**Objective:** Prove that CORE can render and navigate a real 3D world in the actual browser/hosting setup.

Scope:
- Select and pin a current stable compatible Three.js version and required free add-ons.
- Establish a small modular browser runtime with explicit lifecycle and cleanup.
- Load a real GLB and verify visible scale, orientation, materials, and placement.
- Render visible terrain/ground, sky or atmosphere, lighting, and a meaningful surrounding environment.
- Place a player/avatar at the correct scale and ground relationship.
- Implement the agreed camera and keyboard/mouse input.
- Demonstrate movement, ground contact, collision or movement constraints, and navigation.
- Add runtime diagnostics and capture a performance baseline.
- Test resize, reload, initialization failure, and cleanup.
- Keep code split into focused modules; no giant game.js or monolithic page.
- Keep multiplayer and unrelated gameplay systems out of scope.

Exit gate:
- The owner can load the actual browser experience and visibly inspect the environment.
- The player can move through it with usable camera behavior.
- Ground contact and collision/navigation behavior are demonstrated.
- GLB rendering is correct in the integrated scene.
- Reload/reinitialization and failure reporting are acceptable.
- Known performance limits and test environment are recorded.
- The owner explicitly accepts the result.

A model viewer, avatar-only screen, successful loader callback, static geometry check, or unit tests alone do not satisfy this phase.

## Phase 2 — Seed and UWP-driven world generation

**Objective:** Establish a deterministic world-generation pipeline that connects world profiles to visible environments.

Scope:
- Define seed normalization and generation identity.
- Record generator version and configuration.
- Define the Traveller-style UWP schema and supported extensions.
- Define deterministic mappings from UWP fields to world/environment parameters.
- Generate reproducible world baseline data.
- Keep generated baseline separate from persistent changes.
- Test same-input reproducibility and controlled variation across different inputs.
- Extend the environment proof to demonstrate that changing seed/UWP inputs changes the generated world in explainable, reproducible ways.

Exit gate:
- UWP schema and field mappings are documented and validated.
- Reproducibility tests pass for the declared generator version/configuration.
- Visible environment outcomes correspond to generated parameters.
- Persistent state is not overwritten by regeneration.

## Phase 3 — Multiplayer architecture decision

**Objective:** Select a suitable free/open-source multiplayer approach before implementing networked gameplay.

Evaluate:
- Colyseus (used in CORE 2) and other credible maintained candidates.
- Browser client support and licensing.
- Server runtime and deployment complexity.
- PHP integration and service boundaries.
- Authoritative state and validation.
- Synchronization granularity and update rates.
- Persistence and transaction behavior.
- Authentication, authorization, and abuse resistance.
- Reconnection and failure handling.
- Observability, maintenance, and resource needs on the available server.

Exit gate:
- A written comparison and recommendation exists.
- The selected option is approved and recorded in DECISIONS.md.
- Any required additional runtime/service is understood.
- No multiplayer dependency is added before the decision.

## Phase 4 — Backend and persistence foundation

**Objective:** Implement the modular PHP application and persistent domain foundation using the reconciled design.

Scope and exact order must be confirmed against the source notes and CORE 2 reference audit. Likely concerns include bootstrap, configuration, logging, module contracts, validation, IDs, account/security boundaries, universe identity, repositories/storage, schema versioning, safe writes, backup/recovery, and API boundaries.

Exit gate:
- The implemented architecture matches documented responsibilities.
- Tests cover critical contracts, security boundaries, persistence, and failure cases.
- No monolithic pages or all-in-one service classes are introduced.
- Existing data is protected; no CORE 1/2 data is modified.

## Phase 5 — Player and gameplay systems

**Objective:** Introduce game systems incrementally after the environment and foundation gates pass.

Potential systems are drawn from the original design and CORE 2 audit: accounts, characters, universe navigation, star systems/worlds, exploration, scanning, resources, mining, inventory, crafting, equipment, ships, businesses, economy, factions, missions, and conflict.

This is not an authorization to implement every listed system. Prioritize only from the approved game design and dependency analysis.

Exit gate:
- Each system has defined responsibilities, data contracts, permissions, persistence behavior, tests, and integrated acceptance.
- Systems do not embed unrelated game rules or duplicate authoritative state.

## Phase 6 — Shared universe and multiplayer implementation

**Objective:** Implement shared world interaction using the approved multiplayer architecture.

Scope:
- Authoritative world/player state.
- Validated messages and actions.
- Identity, membership, and permissions.
- Persistence coordination and concurrency controls.
- Reconnection and failure recovery.
- Load/performance testing.

Exit gate:
- Multiple clients can interact safely with the same authorized universe.
- Shared state remains consistent and persistent.
- Security and failure cases are tested.

## Phase 7 — External API and expansion

Build the planned JSON API and integrations only after stable application services and authorization contracts exist. API operations must use the same domain/application rules as the browser.

## Cross-phase engineering rules

- Tools and libraries must be free to use for the intended personal hobby workflow; prefer open-source options.
- Latest stable compatible JavaScript library versions, pinned exactly.
- Three.js only; Babylon.js prohibited.
- Modular, cohesive code; no monolithic PHP pages or JavaScript files.
- No speculative UI or gameplay features.
- Inspect before editing; make bounded changes.
- Run relevant tests and report exact results.
- Browser visual/interactive acceptance is required for 3D claims.
- Use the Ubuntu server CLI for verified environment checks; do not guess server configuration.
- Blender is available on the server as a potential future asset tool, but must be verified before use in automation.

## Current phase

**Phase 0 — Requirements and architecture reconciliation.**

The initial documentation baseline is being updated. The next implementation phase is the 3D environment proof, not a broad application or UI rebuild.

## Phase 0.5 — Development and release pipeline foundation

**Objective:** Establish a safe, observable browser-based development workflow before expanding the game implementation.

Stages:
1. **Development:** a dedicated URL serves the explicitly selected/pushed development commit so the owner can inspect the actual browser application.
2. **Testing:** required automated checks run against that exact immutable commit/artifact. Results are visible and failures block promotion.
3. **Staging:** the same tested artifact is deployed to an isolated release-candidate environment with separate data, credentials, and logs.
4. **Live:** only an explicitly owner-approved artifact is promoted. Automatic live deployment is prohibited.

A protected, modular administration/control interface is the beginning of the administration area. Initially it should show environment URLs and status, deployed commit SHA/message, deployment time, test results, current stage, and promotion history. It should support only the essential controlled actions: deploy/refresh development, run the required test suite, deploy a passing candidate to staging, approve/reject the candidate, and promote an approved candidate to live.

Security and reliability requirements:
- Server-side deployment/test runner with least privilege and an allowlist of job types; never expose arbitrary shell execution through PHP/browser requests.
- Authentication, authorization, CSRF protection, explicit confirmation, and audit logging for every state-changing action.
- Separate environment configuration, secrets, persistent data, logs, and backups. Development/staging must never access or mutate live data.
- Promote the same immutable artifact/commit between stages.
- Keep the last known-good release available for code rollback; treat data migrations separately.
- Do not assume hostnames, Apache vhosts, filesystem paths, or runner details. Inspect the server and confirm the URL before changing configuration.

Exit gate:
- The owner can open the development URL and identify the exact deployed commit.
- Required tests can be run and their results inspected.
- A passing candidate can be deployed to isolated staging and explicitly approved/rejected.
- Live promotion is gated by explicit owner approval.
- Failure, authorization, logging, and rollback paths have been tested.
- Environment separation is demonstrated; no shared mutable live data or secrets.

This infrastructure must remain lightweight and must not replace the Phase 1 integrated Three.js environment proof.


