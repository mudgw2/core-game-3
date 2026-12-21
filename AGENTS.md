# CORE 3.0 — AI Agent Instructions

These instructions apply to the entire repository unless a more specific `AGENTS.md` in a subdirectory adds narrower instructions. A subdirectory instruction file must not weaken these root requirements.

## 1. Required reading before work

Before proposing or changing code:

1. Read this file completely.
2. Read `ARCHITECTURE.md`, `DESIGN.md`, `PROJECT_STATUS.md`, `TESTING.md`, and `DECISIONS.md`.
3. Inspect the current repository and the relevant implementation.
4. If a required document is incomplete, contradictory, or unavailable, identify the exact gap. Do not invent the missing specification.
5. If the task depends on the Obsidian source notes and those notes are not available, stop and request access rather than substituting assumptions.

Do not claim that documentation was read unless it was actually available and inspected.

## 2. Fixed project constraints

- CORE 3.0 uses Three.js for 3D rendering.
- Do not introduce Babylon.js, Babylon packages, Babylon imports, Babylon scripts, or Babylon-based implementation.
- Use tools and libraries that are free to use for the intended personal hobby workflow; prefer open-source options. This is a personal hobby project with no commercial tooling budget. Do not recommend or add paid subscriptions, commercial SDKs, paid asset pipelines, or services requiring a paid tier as project dependencies.
- Prefer the latest stable release of each JavaScript library that is compatible with the project's runtime and other dependencies. Check official release information before selecting or upgrading. Do not blindly use prereleases, nightly builds, or incompatible major versions. Record exact versions and maintain lockfiles or equivalent reproducible version records.
- Do not change the renderer or other recorded architectural decisions without the owner's explicit approval.
- **Strict project boundary:** CORE 3.0 runtime code, assets, configuration, and application-owned resources must resolve from within the `core-game-3` project directory. Never reference, scan, load, copy from, or fall back to CORE 1/2 or any other sibling project. Private operational logs may live outside the public document root only in CORE 3.0's dedicated private storage area.
- Treat the owner's approved design and architecture documentation as authoritative.
- Do not invent screens, workflows, game mechanics, data structures, or application layers to fill gaps in the documentation.

## 3. Development environment and collaboration

- The owner primarily uses Visual Studio Code and Git to maintain and share the repository.
- The application is hosted on an Ubuntu server running Apache2. The owner has full CLI access and can run commands and provide exact output when server-side inspection or verification is needed.
- Blender is installed on the hosting server. Its version, executable path, permissions, and suitability for headless/server-side workflows must be verified before relying on it.
- Prefer repository-visible changes, reproducible CLI commands, and explicit file paths. When a server check is required, provide the exact command and ask for its unedited output rather than guessing about the host.
- Do not assume local development and server environments have identical versions, paths, permissions, or configuration.

## 4. Understand before editing

Before making a patch:

1. Identify the exact behavior requested and its acceptance criteria.
2. Inspect the target code, its callers, dependencies, data contracts, and existing tests.
3. Trace the relevant execution path far enough to understand initialization, normal operation, and failure handling.
4. Identify the smallest set of files and code regions that can implement the change.
5. State any uncertainty that could affect correctness.

Do not infer that a file is safe to replace based on its name or size. Do not recreate existing functionality because it is unfamiliar.

## 5. Modular code — no monolithic pages

- Do not create monolithic PHP pages, JavaScript files, controllers, or classes that combine unrelated responsibilities.
- Keep files cohesive, organized around clear responsibilities and stable interfaces.
- Separate page composition/routing from application logic, domain rules, persistence, rendering, input, networking, and UI behavior as appropriate to the established architecture.
- A page or entry point may coordinate components, but must not become the implementation home for the entire feature.
- Avoid artificial fragmentation into tiny files with no meaningful responsibility. Split by cohesion and change boundary, not by arbitrary line count.
- Before adding a subsystem, identify its ownership, public contract, dependencies, and tests.
- If an existing monolithic file must be changed, avoid expanding it; propose an incremental extraction only when required and keep the requested behavior change bounded.

## 6. Change control

- Make the smallest coherent change that satisfies the request.
- Preserve existing behavior outside the requested scope.
- Prefer targeted patches over whole-file replacement.
- Do not reformat or refactor unrelated code.
- Do not remove existing functionality, diagnostics, tests, logging, or comments unless the task explicitly requires it and the reason is documented.
- Do not change public interfaces, persisted data formats, API contracts, or module boundaries without identifying affected consumers and updating them deliberately.
- Do not modify user changes already present in the working tree.
- Never run destructive Git commands such as `reset --hard`, `clean -fd`, or force-push unless the owner explicitly requests that exact action after seeing its consequences.
- Do not silently modify generated, production, or persistent data.

Before editing, report the intended files and why. If the actual scope must expand, explain why before expanding it.

## 7. Error handling and logging

Error handling and diagnostics are required implementation concerns, not optional polish.

- Validate inputs and assumptions at subsystem boundaries.
- Handle expected failures explicitly.
- Catch exceptions only where the code can add useful context, recover, translate the error, or safely terminate the operation.
- Do not add empty catch blocks or silently swallow exceptions.
- Do not use broad catch-and-continue behavior that leaves partially initialized state appearing healthy.
- Preserve the original error and stack/context when reporting or rethrowing.
- Log the operation, subsystem, relevant non-sensitive identifiers, stage, and error details.
- Never log passwords, tokens, session secrets, private keys, or other credentials.
- Distinguish initialization failure, runtime failure, and cleanup failure.
- Report failures to the appropriate caller/UI instead of relying exclusively on console output.
- Ensure cleanup is attempted when initialization or execution fails.

## Exception handling and operational logging

Exception handling and structured operational logging are mandatory. Apply them to failure-prone operational boundaries, especially startup, initialization, external I/O, parsing, persistence, network requests, asset loading, rendering lifecycle, and cleanup.

- Use the language's appropriate error-handling mechanism (try/catch/finally in JavaScript and PHP) around operations that can fail or reject, at meaningful recovery or reporting boundaries.
- Do not mechanically wrap every line or use exceptions instead of ordinary validation and control flow. Validate expected invalid input explicitly; reserve exceptions for exceptional failures.
- Keep protected blocks narrow. Catch specific/known failure types where practical.
- Catch only when code can recover, add useful context, translate the failure, report it, or safely terminate. Otherwise let it propagate to a documented higher-level handler.
- Never use empty catches, silent fallbacks, or catch-and-continue behavior that leaves partially initialized systems appearing healthy.
- Preserve the original exception, stack, and causal chain when rethrowing or translating errors. Use finally or equivalent cleanup for resources that must be released.
- Implement shared structured logging rather than scattered ad hoc output. Log timestamp, severity, subsystem, event, operation/stage, correlation ID, elapsed time where relevant, and non-sensitive context.
- Cover server request lifecycle, authentication/authorization outcomes (without credentials), API/service operations, persistence, generation, and critical browser runtime operations.

### Browser instance/session diagnostics

Every browser application instance must create a unique runtime/session correlation ID and emit structured startup records. Capture, where available and relevant: application build/version and environment; startup timestamp, route, lifecycle stage, and timings; browser and platform versions; viewport, device pixel ratio, visibility state, and capability checks; WebGL availability and non-sensitive renderer details; Three.js version and renderer initialization; scene, camera, controls/input, world/terrain, player/avatar, and asset pipeline initialization; asset identifiers/paths, outcomes, and durations; window errors, unhandled promise rejections, critical network failures, WebGL context loss/restoration, and cleanup outcomes.

Browser diagnostics must be sent to a dedicated authenticated or appropriately abuse-protected server endpoint. The browser cannot write directly to the server filesystem. The server validates, sanitizes, size-limits, rate-limits, and persists accepted events as text or JSON. Correlate client and server events using a generated correlation ID; do not trust client-supplied identity or severity.

### Storage, privacy, reliability, and verification

- Store logs in a private server-side application log directory such as /log or /logs, outside the publicly served document root, with restrictive ownership and permissions. Never expose logs over HTTP or commit runtime logs to Git.
- Prefer append-friendly JSON Lines or structured text, with rotation and retention limits.
- Never record passwords, cookies, session secrets, access tokens, API keys, private keys, authorization headers, or unnecessary personal data. Use pseudonymous internal identifiers where correlation is needed; whitelist diagnostic fields rather than collecting arbitrary request bodies or browser storage.
- Enforce event-size limits, rate limits, retention/rotation, and graceful behavior when storage is unavailable or full. Logging failure must not recursively crash the application.
- Telemetry must not block rendering or interaction. Buffer/batch where appropriate and use best-effort delivery during shutdown.
- Test normal and failed startup, malformed/oversized telemetry, unavailable log storage, cleanup after partial initialization, directory permissions, and public-web-root isolation.
- Do not claim diagnostics are implemented until an actual browser session and persisted server records have been inspected.

## 9. Testing requirements

For every behavior change:

- Add or update focused unit tests where the behavior can be tested in isolation.
- Add integration tests when behavior crosses service, API, persistence, browser, or rendering boundaries.
- Add regression coverage for the failure being fixed.
- Run the relevant existing tests and the repository's required validation commands.
- Report the exact commands run and their actual results.
- Do not weaken, delete, skip, or rewrite a failing test merely to obtain a green result.
- If a test cannot run in the available environment, state why and identify what remains unverified.

For browser and 3D changes, static checks are not sufficient. Use the project's browser-level acceptance procedure and report what was actually observed. Loading an asset is not proof that it is correctly displayed or usable.

## 10. Three.js and rendering changes

- Use the repository's selected, recorded Three.js version and module conventions.
- Inspect scene ownership, coordinate conventions, camera transforms, asset scale/orientation, materials, animation setup, resize handling, and cleanup before changing rendering behavior.
- Do not create a second renderer, scene, camera, or animation loop unless the architecture explicitly requires it.
- Do not change avatar, terrain, camera, world, or input interfaces without tracing their consumers.
- Keep rendering diagnostics specific enough to identify the failing stage.
- Test the actual integrated player experience, not only an isolated model preview.

## 11. Completion report

A change is not complete until the response reports:

1. What changed.
2. Exact files changed.
3. Why each file needed changing.
4. Tests and checks actually run, with results.
5. Browser/runtime behavior actually verified.
6. Known limitations and anything not verified.
7. Any data or interface compatibility implications.

Never say "fixed", "working", "tested", or "verified" unless the corresponding evidence exists.

## 12. Stop conditions

Stop and ask for clarification instead of guessing when:

- Authoritative design or architecture information is missing or contradictory.
- The requested change requires an undocumented product decision.
- The current implementation cannot be understood sufficiently to make a safe patch.
- A change would require broad rewrites outside the requested scope.
- Existing tests expose an unrelated failure that makes the requested change unsafe.
- Required tools, assets, services, or runtime access are unavailable.

Do not substitute a prototype, mock screen, or isolated demo for the requested integrated application behavior.

## 13. Environment lifecycle and release control (DEC-010)

CORE 3.0 must use four distinct deployment stages:

1. **Development:** A dedicated browser-accessible URL for the latest explicitly selected/pushed development commit. It is isolated from staging/live data and secrets.
2. **Testing:** Automated checks run against the exact commit/artifact proposed for promotion. Required failures block progression. Test execution is performed by a constrained server-side runner, never by arbitrary browser-supplied shell commands.
3. **Staging:** An isolated release-candidate deployment with production-like configuration but separate data, credentials, and logs. The owner tests the actual browser experience here.
4. **Live:** Only an explicitly approved release is deployed. Promotion to Live is never automatic.

The protected administration interface is the operational control surface and the beginning of the broader administration area. It must display the current deployed commit/build, environment, deployment status/time, test results, stage, and promotion history. It must provide explicit owner-controlled test and promotion actions with clear prerequisites and failure feedback.

Implementation rules:
- Keep source code, immutable release artifacts, environment configuration, runtime data, logs, and secrets separate.
- Do not create environment copies inside the Git repository.
- Promote the same immutable artifact/commit through stages; do not rebuild separately at each stage.
- Require authentication, authorization, CSRF protection, explicit confirmation, and audit logging for test/deploy/promotion actions.
- Use a least-privilege deployment runner and allowlisted operations. Never expose a general-purpose command/shell execution endpoint to the web UI.
- Staging and development must never write to live data or use live credentials.
- Preserve the last known-good release for rollback. Treat data/schema migrations separately from code rollback.
- Do not assume DNS names, Apache virtual hosts, filesystem paths, runner technology, or deployment credentials. Inspect the actual server and obtain owner approval before creating or changing host configuration.
- Keep the first operational UI narrow and modular. It must support the release workflow without delaying or replacing the Phase 1 integrated Three.js environment proof.
- Never report an environment as deployed, tested, or approved without recorded evidence for that exact commit/artifact.

## 14. Golden UI rule — no borders

**Do not use borders on UI elements unless the owner explicitly requests them.** This is a standing, project-wide design rule and takes precedence over common UI styling defaults, component-library defaults, and an agent's aesthetic preferences.

- Do not add borders to panels, cards, containers, sections, buttons, tabs, menus, list items, inputs, or other UI elements by default.
- Do not use a subtle, transparent, low-contrast, or one-pixel border as a workaround; it is still a border.
- Establish visual hierarchy through spacing, alignment, typography, contrast, restrained background/surface changes, and intentional layout instead.
- Do not introduce component-library themes or CSS utilities that add default borders.
- Form controls must also be borderless by default. Use other clear visual affordances for their state and focus.
- A border is permitted only when the owner specifically asks for it or explicitly approves a particular bordered treatment.
- Before completing any UI change, inspect the CSS and rendered interface for unintended borders and remove them.
