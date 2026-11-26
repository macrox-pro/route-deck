# Architecture Mode packet

Use when the work is **architecture, not code**: layers, package boundaries, domain aggregates, Apply/lifecycle semantics, contract or ADR drafts, maps in `ARCHITECTURE.md` / `docs/architecture/`.

MUST NOT change Go, React, generated bindings, or other product code in this mode. Implementation is a later Plan Mode / Agent loop after the owner accepts.

## Gate

If a product word, closed list, state mapping, or boundary choice is missing from `CONCEPTION.md`, an Accepted ADR, a contract, or the READY task: **stop**. Ask the owner. List open questions explicitly. MUST NOT invent answers inside diagrams or draft ADRs.

Prefer Codegraph (`codegraph_explore`, repo root as `projectPath`) to recover the current shape before proposing changes.

```text
Goal: (one line — what architectural question this closes)

Context:
Current architecture: (paths + ADR/contracts cited)
Desired architecture:

In scope (docs only):
- ARCHITECTURE.md / docs/architecture/* / docs/contracts/* / docs/decisions/ADR-*

Out of scope:
- Product code (Go, React, bindings, vendor)
- Implementation Plan Mode / READY coding tasks (separate loop)

Open questions for owner:
- [ ] …

Proposed outputs:
- [ ] Diagram or section updates (name the file)
- [ ] Draft ADR id/title (if needed)
- [ ] Contract diff summary (if needed)

Constraints:
- Follow AGENTS.md (source of truth, hard bans, no silent Direct fallback)
- Draft ≠ Accepted; MUST NOT edit an Accepted ADR body — add a new ADR
- MUST NOT invent Wails, GORM, or ProxyBridge APIs
- English docs only

Definition of Done (Architecture Mode):
- [ ] Open questions listed or closed with owner answers
- [ ] Doc/ADR/contract proposals ready for owner review
- [ ] No product code changed
- [ ] Next step named: owner accept → Plan Mode / READY task path, or more questions

Related ADR / contracts / ARCHITECTURE.md:

Assumptions (non-blocking engineering only; empty if none):

Task ID: (RD-* or none)
```

After owner acceptance: use `docs/prompts/plan-mode.md` or a READY `RD-*` for code. Single decisions may use `docs/prompts/adr.md`.
