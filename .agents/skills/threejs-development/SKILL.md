# Three.js Development Skill

Use this procedure for rendering changes.

1. Read root `AGENTS.md` and the relevant architecture/design sections.
2. Inspect the existing renderer, scene lifecycle, imports, asset paths, and callers.
3. Confirm the project's installed Three.js version and module conventions.
4. Trace initialization and teardown before changing renderer, scene, camera, terrain, avatar, animation, or input code.
5. Identify coordinate systems, parent transforms, model scale/orientation, camera transforms, material setup, and animation ownership relevant to the defect.
6. Make the smallest targeted change. Do not create duplicate render loops or duplicate scene/camera ownership.
7. Add diagnostics that identify the failing stage and retain useful error context.
8. Add/update tests, then perform browser-level verification using the project's actual integrated game.
9. Distinguish asset fetch, GLTF parse, scene attachment, visibility, animation, and interaction. One does not prove the others.
10. Review the diff and report what was and was not verified.

Three.js is mandatory. Babylon.js is prohibited.
