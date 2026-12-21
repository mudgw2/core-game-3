# CORE 3.0 AI Development Framework

This is a starter governance pack for the CORE 3.0 repository.

## Installation

1. Extract the contents into the root of `core-game-3`.
2. Keep the existing application files and data untouched.
3. Review `AGENTS.md` first.
4. Fill in the `TODO` sections in the documentation only after inspecting the actual repository and the authoritative Obsidian notes.
5. Commit these files to Git once reviewed.

This pack deliberately does **not** invent CORE's application architecture, UI design, gameplay design, directory layout, test commands, or implementation status. Those must come from the existing code and the owner's specifications.

## Files

- `AGENTS.md` — repository-wide instructions for AI coding agents.
- `ARCHITECTURE.md` — authoritative technical architecture record.
- `DESIGN.md` — authoritative product, UI, and gameplay requirements.
- `PROJECT_STATUS.md` — verified implementation and outstanding work.
- `TESTING.md` — actual test commands, coverage, and acceptance procedures.
- `DECISIONS.md` — recorded architectural decisions and rationale.
- `CHANGELOG.md` — meaningful project changes.
- `.agents/skills/` — repeatable procedures for implementation, testing, and review.

## Important

`AGENTS.md` is the primary agent instruction file. Supporting documents are not automatically enforced just because they exist; `AGENTS.md` explicitly requires the agent to read them.

The framework cannot guarantee that an AI will never make a mistake. Automated checks, repository permissions, tests, and review are still needed to enforce requirements.
