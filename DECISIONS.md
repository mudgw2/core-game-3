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
