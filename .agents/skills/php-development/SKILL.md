# PHP Development Skill

Use this procedure for PHP changes.

1. Read root `AGENTS.md` and the relevant architecture/design sections.
2. Inspect the target implementation, callers, services, persistence access, authorization checks, and tests.
3. Confirm the PHP version and project conventions from repository configuration.
4. Make a focused change; do not introduce a framework or pattern not established by the project.
5. Validate inputs and enforce authorization at the correct boundary.
6. Handle failures explicitly. Log useful context without secrets; preserve the original exception.
7. Add focused unit and integration/regression tests.
8. Run the confirmed project checks from `TESTING.md`.
9. Review the diff for unrelated changes and compatibility impacts.
10. Report exact verification results and anything not tested.

Do not invent routes, schemas, service APIs, or persistence formats.
