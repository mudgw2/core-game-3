# CORE 3.0 — Project Direction and Scope

**Status:** Current project direction  
**Effective date:** 2026-12-21  
**Supersedes:** Conflicting initial-priority statements in the earlier CORE Project Overview and roadmap. Earlier notes remain historical design inputs and should not be deleted.

## 1. Project purpose

CORE is a personal, browser-based science-fiction sandbox game. It draws on the established inspirations in the original project notes, including EVE Online, Astrox Imperium, Starfinder 1st Edition, and Traveller.

CORE 3.0 is a clean rebuild. CORE 1 and CORE 2 are reference projects only. Their existing features, assets, data models, and behavior may be inspected and selectively reused when justified, but their implementation must not be copied blindly. Existing projects and their persistent data must not be modified as part of CORE 3.0 work.

The goal remains a modular, extensible game with procedural universes, persistent world state, characters, and future shared-universe capabilities.

## 2. First priority: prove a viable 3D environment

The first implementation milestone is not a backend workbench or a static avatar preview. It is a demonstrably viable, navigable 3D environment in the browser.

This is an explicit proof gate. Broader game/application implementation should not proceed on the assumption that the environment problem has been solved until the proof is demonstrated and accepted.

The proof must use Three.js and should establish, in an integrated browser experience:

- Three.js initializes reliably using the selected stable library version.
- A real GLB asset loads and is visibly rendered with correct scale, orientation, materials, and placement.
- A visible world environment exists, including terrain/ground, sky or atmosphere, lighting, and a meaningful horizon or surrounding space.
- The player/avatar is visible at a believable scale and is positioned in relation to the ground correctly.
- The player can move through the environment using the agreed controls.
- Camera behavior keeps the player and environment usable and does not lose or incorrectly clip the subject.
- Ground contact, movement constraints, and collision/navigation behavior are demonstrated rather than assumed.
- Reload and reinitialization do not create duplicate render loops or obvious resource leaks.
- Diagnostics make failures observable.
- Browser testing includes actual visual and interactive acceptance, not only syntax checks or successful asset requests.

A successful model-loader callback, a valid mesh buffer, or a static screenshot of an avatar alone does not pass this gate.

## 3. Technology direction

| Area | Direction |
|---|---|
| Server-side application | PHP, with modular object-oriented design |
| Persistent/configuration data | JSON and flat-file storage as the initial direction; actual contracts must be verified and documented |
| Browser structure | HTML |
| Styling | CSS, kept separate from application logic |
| Browser behavior | JavaScript using ES modules where supported by the selected deployment/runtime |
| 3D rendering | Three.js only; Babylon.js is prohibited |
| 3D asset authoring/processing | Blender is available on the Ubuntu hosting server; use is optional and must be justified |
| Multiplayer | Not selected yet; evaluate candidates before adopting a library |
| Version control/development | Git and Visual Studio Code |

Use tools and libraries that are free to use for the intended personal hobby workflow; prefer open-source options. CORE is a personal hobby project with no budget for commercial tools. Do not introduce paid subscriptions, commercial SDKs, paid asset pipelines, or dependencies whose intended use requires a paid tier.

For JavaScript libraries, prefer the latest stable version that is compatible with the project runtime and dependency set. Verify official release information before adoption or upgrade. Do not blindly use nightly, prerelease, or incompatible releases. Record exact versions and keep dependency versions reproducible.

## 4. Development and hosting environment

The owner primarily uses Visual Studio Code and Git to maintain the project and make repository contents available for inspection.

The project is hosted on an Ubuntu server running Apache2. The owner has full CLI access and can run diagnostic or validation commands and provide their exact output. Server-specific assumptions must be verified from command output rather than guessed.

Blender is installed on the hosting server. It may later be useful for headless procedural asset generation, GLB conversion, validation, or batch processing. Its version, executable path, service-user permissions, and headless behavior must be verified before a workflow depends on it.

## 5. Modular implementation rule

CORE must not be built as monolithic PHP pages or giant JavaScript files.

Each file and module should have a cohesive responsibility and a clear interface. Page entry points may coordinate components but must not contain the entire implementation of unrelated features. Separate concerns such as routing, domain rules, persistence, rendering, player input, camera behavior, networking, and UI behavior.

Avoid both giant files and arbitrary micro-file fragmentation. Split code according to responsibility, cohesion, and change boundaries. This rule is intended to limit accidental cross-system changes and make implementation and review reliable.

## 6. Seeds and UWP

Seeds and UWP are both first-class world-generation concepts, but they have different jobs.

- A **seed** is an input to deterministic generation and universe/world identity resolution. Reproduction also depends on generator version and relevant configuration.
- **UWP** is treated provisionally as the Traveller-style Universal World Profile: a structured description of a world and its characteristics. It is not a seed and does not replace generation identity.

The UWP should influence generated world properties and environmental rules. Candidate dimensions include world size, atmosphere, hydrographics, population, government, law level, and technology level. Exact field interpretation, encoding, allowed values, and mapping to terrain/atmosphere/environment must be specified before implementation.

The generator should be able to produce a reproducible world baseline from its seed, generator version, configuration, and applicable world-profile rules. Persistent gameplay changes must remain separate from that generated baseline.

## 7. Multiplayer direction

The long-term design retains the possibility of shared universes and multiplayer interaction. The networking library is not yet selected.

CORE 2 used Colyseus, which may be evaluated as a candidate but is not automatically approved for CORE 3.0. Candidate evaluation must include browser compatibility, server-authoritative state, PHP integration, deployment requirements, persistence, reconnection, security, operational complexity, and cost.

The initial 3D environment proof should be independently testable without multiplayer. Do not introduce a networking dependency merely to complete the local environment proof.

## 8. Scope protection

The 3D proof is a gate, not permission to invent a new game design. Existing Obsidian notes remain the starting design reference, but they are acknowledged as incomplete and may be revised deliberately. Where old notes conflict with this 3.0 direction, this document and the newer approved decision records take precedence.

Do not invent screens, game mechanics, UI flows, or data contracts to fill gaps. Identify unresolved decisions and obtain approval before implementation.

## 9. Related notes

- [[CORE - Design Principles 3.0]]
- [[CORE - System Architecture 3.0]]
- [[CORE - Seeds and UWP]]
- [[CORE - Persistence and Saves 3.0]]
- [[CORE 3.0 Development Roadmap]]
