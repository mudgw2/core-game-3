# CORE — Design Principles 3.0

**Status:** Current project direction  
**Effective date:** 2026-12-21

This note supplements the original CORE Design Principles. Where the earlier note describes a server-backbone-first priority or leaves the renderer open, this 3.0 update takes precedence.

## 1. Prove the environment before expanding the game

The first major implementation objective is a real, navigable Three.js environment. The project must demonstrate that the browser can render a world, display a real GLB correctly, place and move a player in relation to terrain, and maintain usable camera and collision behavior.

Do not treat an avatar-only screen, isolated model viewer, mesh diagnostics, or successful file loading as proof of a playable environment.

## 2. Modular code, not monolithic pages

Every subsystem should have a clear responsibility and a defined boundary. Avoid giant PHP pages, giant JavaScript files, and classes that combine unrelated concerns.

Keep routing/page composition, application services, domain logic, persistence, rendering, player controls, camera, networking, and UI behavior separate where those are distinct responsibilities.

A page may coordinate components, but it must not contain the entire feature. Split by cohesion and change boundaries, not arbitrary line counts. Avoid unnecessary one-function files.

## 3. Free and open-source tooling

CORE is a personal hobby project with no commercial tooling budget. Use tools and libraries that are free to use for the intended personal hobby workflow; prefer open-source options. Do not make paid subscriptions, commercial SDKs, paid asset pipelines, or paid service tiers required dependencies.

Check the license and practical cost of tools and assets before adoption. A nominally free tier is not suitable as a foundational dependency if the required workflow depends on a paid upgrade.

## 4. Current stable JavaScript dependencies

Prefer the latest stable release of each JavaScript library that is compatible with the project's runtime and the rest of the dependency set. Verify official release information before adoption or upgrades.

Do not blindly select a newer major version if it breaks compatibility, and do not use nightly or prerelease builds as production foundations without explicit approval. Record exact versions and use lockfiles or equivalent reproducible version records.

## 5. Three.js renderer

Three.js is the selected 3D renderer. Babylon.js is prohibited in CORE 3.0.

Use the current stable compatible Three.js release and its compatible loaders/add-ons. Keep renderer lifecycle, scene ownership, camera, controls, asset loading, animation, resize handling, and cleanup explicit and testable.

## 6. Deterministic generation

A seed is a generation input, not an entity ID, access credential, or substitute for a world profile. Reproducibility must account for generator version and configuration.

UWP is a structured world profile and should influence generated world characteristics. Exact semantics and mappings must be documented before they are encoded into generation logic.

## 7. Server authority and browser presentation

The server remains authoritative for account, permissions, persistent data, and game rules where those rules affect shared or durable state. The browser is responsible for presentation and responsive player interaction. The exact division of simulation responsibilities must be documented, especially before multiplayer is introduced.

## 8. Evidence before claims

Static analysis, unit tests, integration tests, browser tests, and visual acceptance are different forms of evidence. Report what was actually run and observed.

Do not claim an asset renders correctly because it loaded. Do not claim terrain is usable because geometry buffers exist. Do not claim a feature is complete without exercising the integrated behavior.

## 9. Controlled reuse

CORE 1 and CORE 2 are references, not codebases to overwrite or blindly transplant. Inspect their implementation and data contracts before reuse. Do not modify their projects or persistent data during CORE 3.0 development.

## 10. Documentation and decisions

Keep proposed, accepted, implemented, tested, and verified states distinct. Record significant technology and architecture decisions with their reasons and consequences. Update this note as the design evolves.

## 11. Deliberate exception handling and operational logging

Operational error handling and diagnostics are mandatory, not optional polish. Use narrow, meaningful try/catch/finally boundaries around operations that can fail, especially initialization, network and file I/O, parsing, persistence, asset loading, and cleanup. Validate expected invalid input directly rather than using exceptions for ordinary control flow. Catch only when recovery, contextual reporting, translation, or safe termination is possible; never swallow errors or leave partial initialization looking successful. Preserve stack/cause and clean up resources reliably.

Use shared structured logging throughout operational code. Every browser instance must create a correlation ID and report startup stages, browser/runtime capabilities, Three.js renderer setup, critical subsystem initialization, asset load results, unhandled errors/rejections, network failures, WebGL context events, and cleanup. Send whitelisted, sanitized diagnostics to a protected server endpoint; persist JSON/text logs in a private server directory outside the public web root. Never log credentials or unnecessary personal data. Enforce size/rate limits and rotation/retention, and ensure telemetry failure cannot break gameplay.

## 12. Golden UI rule — no borders

**Do not use borders on UI elements unless the owner explicitly requests them.** This is a standing, project-wide design rule.

Do not add borders to panels, cards, containers, sections, buttons, tabs, menus, list items, form controls, or other UI elements by default. A subtle, transparent, low-contrast, or one-pixel border is still a border and is not an exception.

Use spacing, alignment, typography, contrast, and restrained background/surface differences to establish visual hierarchy. Form controls must also be borderless by default; make focus and interaction states clear without adding borders. Before completing any UI change, inspect the CSS and rendered interface for unintended borders.

A border is permitted only when the owner specifically requests or explicitly approves that bordered treatment.
