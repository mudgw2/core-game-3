# Code Review Skill

Review the proposed diff independently of the implementation explanation.

Check:

- Does the patch satisfy the stated acceptance criteria?
- Does it follow `AGENTS.md`, `ARCHITECTURE.md`, and `DESIGN.md`?
- Are there undocumented assumptions or architectural changes?
- Are existing interfaces and data formats preserved?
- Have callers and dependent systems been checked?
- Are errors propagated and logged with useful, non-sensitive context?
- Are partial initialization and cleanup handled?
- Are tests meaningful and do they cover regression/failure paths?
- Are tests or diagnostics weakened or removed?
- Are unrelated files, formatting, or behaviors changed?
- Are all claims of verification supported by actual test/runtime evidence?

Classify findings as Blocker, High, Medium, or Low. A Blocker or High finding means the patch is not ready. Do not approve a patch merely because it compiles.
