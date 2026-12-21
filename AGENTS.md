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
- Do not change the renderer or other recorded architectural decisions without the owner's explicit approval.
- Treat the owner's approved design and architecture documentation as authoritative.
- Do not invent screens, workflows, game mechanics, data structures, or application layers to fill gaps in the documentation.

## 3. Understand before editing

Before making a patch:

1. Identify the exact behavior requested and its acceptance criteria.
2. Inspect the target code, its callers, dependencies, data contracts, and existing tests.
3. Trace the relevant execution path far enough to understand initialization, normal operation, and failure handling.
4. Identify the smallest set of files and code regions that can implement the change.
5. State any uncertainty that could affect correctness.

Do not infer that a file is safe to replace based on its name or size. Do not recreate existing functionality because it is unfamiliar.

## 4. Change control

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

## 5. Error handling and logging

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

Do not claim that logging or exception handling is complete merely because a `try/catch` exists.

## 6. Testing requirements

For every behavior change:

- Add or update focused unit tests where the behavior can be tested in isolation.
- Add integration tests when behavior crosses service, API, persistence, browser, or rendering boundaries.
- Add regression coverage for the failure being fixed.
- Run the relevant existing tests and the repository's required validation commands.
- Report the exact commands run and their actual results.
- Do not weaken, delete, skip, or rewrite a failing test merely to obtain a green result.
- If a test cannot run in the available environment, state why and identify what remains unverified.

For browser and 3D changes, static checks are not sufficient. Use the project's browser-level acceptance procedure and report what was actually observed. Loading an asset is not proof that it is correctly displayed or usable.

## 7. Three.js and rendering changes

- Use the existing Three.js version, module conventions, and renderer lifecycle established by the repository.
- Inspect scene ownership, coordinate conventions, camera transforms, asset scale/orientation, materials, animation setup, resize handling, and cleanup before changing rendering behavior.
- Do not create a second renderer, scene, camera, or animation loop unless the architecture explicitly requires it.
- Do not change avatar, terrain, camera, world, or input interfaces without tracing their consumers.
- Keep rendering diagnostics specific enough to identify the failing stage.
- Test the actual integrated player experience, not only an isolated model preview.

## 8. Completion report

A change is not complete until the response reports:

1. What changed.
2. Exact files changed.
3. Why each file needed changing.
4. Tests and checks actually run, with results.
5. Browser/runtime behavior actually verified.
6. Known limitations and anything not verified.
7. Any data or interface compatibility implications.

Never say "fixed", "working", "tested", or "verified" unless the corresponding evidence exists.

## 9. Stop conditions

Stop and ask for clarification instead of guessing when:

- Authoritative design or architecture information is missing or contradictory.
- The requested change requires an undocumented product decision.
- The current implementation cannot be understood sufficiently to make a safe patch.
- A change would require broad rewrites outside the requested scope.
- Existing tests expose an unrelated failure that makes the requested change unsafe.
- Required tools, assets, services, or runtime access are unavailable.

Do not substitute a prototype, mock screen, or isolated demo for the requested integrated application behavior.
