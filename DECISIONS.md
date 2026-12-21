# CORE 3.0 — Architecture and Engineering Decisions

Record decisions that have been explicitly approved. Do not turn suggestions or experiments into permanent decisions.

## Decision record format

### DEC-XXX — Short title

- **Status:** Proposed / Accepted / Superseded / Rejected
- **Date:**
- **Decision owner:**
- **Context:**
- **Decision:**
- **Alternatives considered:**
- **Consequences:**
- **Evidence or source notes:**

---

## DEC-001 — Three.js renderer

- **Status:** Accepted
- **Decision:** CORE 3.0 uses Three.js for 3D rendering. Babylon.js must not be introduced.
- **Context:** Explicit project direction from the owner.
- **Consequences:** Dependencies, implementation, tests, and documentation must remain consistent with Three.js.

## DEC-002 — Free and open-source tooling only

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decision:** Use free/open-source development tools, libraries, and dependencies. CORE 3.0 is a personal hobby project with no budget for commercial tooling. Do not make paid subscriptions, commercial SDKs, paid asset pipelines, or paid service tiers required for development or operation.
- **Context:** Explicit project direction from the owner.
- **Consequences:** Evaluate licensing and actual costs before adoption. A free tier that imposes a critical paid upgrade for the intended workflow is not an acceptable foundational dependency. Prefer self-hostable tools where practical.

## DEC-003 — Current stable JavaScript library versions

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decision:** Prefer the latest stable release of each JavaScript library that is compatible with the project runtime and the rest of the dependency set.
- **Context:** Explicit project direction from the owner.
- **Consequences:** Check official release information when selecting/upgrading dependencies; avoid prereleases and nightly builds unless separately approved for a specific experiment; record exact versions and use lockfiles or equivalent reproducible version records. Do not upgrade blindly when a newer major release is incompatible or introduces an unacceptable migration risk.

## DEC-004 — Modular code; no monolithic pages

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decision:** Keep application code split into focused, cohesive files and modules. Do not put unrelated page, domain, persistence, rendering, input, networking, and UI responsibilities into giant PHP or JavaScript files.
- **Context:** Explicit project direction from the owner, including the need to limit broad AI-generated changes and hallucinated cross-cutting edits.
- **Consequences:** Entry points and pages may coordinate components but must not contain entire feature implementations. Define clear responsibility and contracts; avoid arbitrary micro-file fragmentation.

## DEC-005 — 3D environment proof before wider game commitment

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decision:** Establish and demonstrate a viable, navigable Three.js 3D environment before committing to broader application and gameplay implementation.
- **Context:** The owner requires evidence that a playable world environment can be built, due to unresolved environment/rendering failures in prior CORE versions.
- **Consequences:** The first implementation milestone must have observable browser acceptance criteria, including real asset display, visible world/terrain, player movement, camera behavior, and ground interaction. Static checks or successful asset loading alone do not pass this gate. Broader gameplay work must not be used to obscure or bypass the proof.

## DEC-006 — Seed-driven world generation and UWP

- **Status:** Accepted in principle; detailed semantics to be reconciled with source notes
- **Date:** 2026-12-21
- **Decision:** Treat seed values and UWP as important, explicit parts of world generation and world data. Keep the seed's deterministic-generation role distinct from the UWP's role as a structured description/profile of a world. The exact UWP definition and field mappings must be confirmed against the owner's design notes before implementation.
- **Context:** Explicit project direction from the owner. Existing source notes also establish deterministic seeded universe identity and generation.
- **Consequences:** Generation should be reproducible for a given seed, generator version, and configuration. Persisted world profiles and changes must remain compatible and separately versioned. Do not silently assume field semantics or treat a UWP as a substitute for a seed.

## DEC-007 — Server and development workflow

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decision:** The primary development workflow uses Visual Studio Code and Git, with the application hosted on an Ubuntu Apache2 server to which the owner has full CLI access. Blender is installed on that server.
- **Context:** Environment details supplied by the owner.
- **Consequences:** Prefer reproducible commands and repository-visible changes. Request exact CLI output when host inspection is required. Verify Blender's version, path, permissions, and headless behavior before designing a workflow around it. Blender is a potential future tool for asset generation/processing, not yet an adopted runtime dependency.

## DEC-008 — Multiplayer library remains undecided

- **Status:** Proposed
- **Date:** 2026-12-21
- **Decision:** Select a multiplayer networking library only after evaluating candidates against CORE's browser client, PHP backend, server-authoritative state needs, persistence, deployment, security, reconnection, and hosting constraints. CORE 2's prior use of Colyseus is evidence to inspect, not automatic approval for CORE 3.0.
- **Context:** The owner requires the multiplayer library to be defined, but no candidate has yet been approved.
- **Consequences:** Do not introduce a multiplayer dependency until the evaluation and decision are recorded. The initial 3D environment proof should remain independently testable without multiplayer unless the owner explicitly changes its acceptance scope.

## DEC-009 — Exception handling and operational logging are mandatory

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decision:** Operational code must use deliberate exception/error handling and structured logging wherever failures can occur and meaningful context or recovery can be provided. Every browser application instance must create correlated startup/diagnostic records, and critical runtime events and failures must be sent to the server and persisted as text or JSON in a private application log directory outside the public document root.
- **Context:** Explicit owner requirement, informed by the supplied GeeksforGeeks try/catch reference.
- **Consequences:** Implement shared PHP and browser logging facilities; add a validated, abuse-protected telemetry endpoint; correlate browser and server events; capture startup stages, environment/capability details, critical subsystem initialization, asset outcomes, runtime exceptions/rejections, WebGL failures, and cleanup. Protect secrets and personal data, limit event size/rate/retention, rotate logs, and ensure logging failure does not crash the application. Do not add try/catch mechanically around every line: validate expected conditions normally and catch exceptions at meaningful recovery/reporting boundaries. See AGENTS.md and the architecture notes.
- **Evidence or source notes:** https://www.geeksforgeeks.org/software-engineering/try-catch-block-in-programming/ (specific exception handling, narrow try blocks, avoid empty catches, cleanup, and logging practices).

## DEC-010 — Controlled development, testing, staging, and live promotion

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decision:** CORE 3.0 will use a controlled four-stage release workflow: Development, Testing, Staging, and Live. Development must be available at a dedicated browser-accessible URL. A protected administration interface will show the deployed commit/build and environment state, allow authorized test execution, display test results, and require explicit owner approval before promotion to the next environment. No build is promoted to Live automatically.
- **Context:** The owner wants a safe, visible way to test this browser-based game and prevent untested or unapproved changes from reaching the live environment. The administration interface is intended to become the initial foundation of CORE's broader administration area.
- **Consequences:**
  - Keep source control, build artifacts, and deployed environments distinct. Do not create duplicate environment copies inside the source repository.
  - Development tracks a clearly identified pushed commit and is isolated from staging/live data and secrets.
  - Testing runs automated checks against the exact commit/artifact under review. Failed or missing required checks block promotion.
  - Staging is an isolated release candidate environment, close to Live in configuration but using separate data and credentials.
  - Promote the same immutable artifact/commit through Testing, Staging, and Live; do not rebuild different artifacts at each promotion.
  - The administration interface must show environment URL/state, commit SHA and message, deployment time/status, test suite results, promotion history, and actionable failure details.
  - Promotion actions require authentication, authorization, CSRF protection, audit records, and explicit confirmation. The browser must never execute arbitrary shell commands; deployment/test execution belongs to a narrowly scoped server-side runner with an allowlisted job interface.
  - Keep runtime logs, secrets, mutable data, and backups outside the public document root and out of Git. Environments must not share mutable data or production credentials.
  - Rollback means redeploying a previously approved artifact; data/schema rollback requires a separate backup and migration plan.
  - Begin with a simple, modular operational interface and controlled runner. Do not build a large administration suite before the environment proof.
- **Alternatives considered:** Directly editing the live deployment; relying only on manual CLI deployment; automatic promotion after tests. These provide insufficient visibility or approval control for this project.
- **Evidence or source notes:** Explicit owner approval in the CORE 3.0 development conversation dated 2026-12-21.



## DEC-011 — CORE 3.0 project isolation

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decision:** CORE 3.0 runtime code, assets, configuration, and application-owned resources must be self-contained within the CORE 3.0 project directory. It must never reference, scan, load, or fall back to files in CORE 1, CORE 2, SwarmLord, or another sibling project.
- **Context:** The owner explicitly requires CORE 3.0 to use its own directory structure and nothing from outside it.
- **Consequences:** Asset source paths must be rooted at the CORE 3.0 project directory; public asset URLs must remain under the CORE 3.0 application path; automated regression tests must reject cross-project asset paths. Private operational logs may remain outside the public document root only in a dedicated CORE 3.0 private storage directory.
- **Evidence:** Explicit owner instruction in the CORE 3.0 development conversation dated 2026-12-21.
