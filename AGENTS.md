# AGENTS.md — MACROX RouteDeck

Portable operating contract for any coding agent. Cursor-specific scoping lives in `.cursor/rules/`. Deep standards live in `docs/engineering/`.

Product: **MACROX RouteDeck**. Binary: `route-deck`. Tasks: `RD-*`. Bundle ID (target): `pro.macrox.routedeck`. Module (target): `github.com/macrox-pro/route-deck`. Platform v1: **macOS desktop only**.

## Read order (every session)

Context may be compressed or lost. Prior chat is untrusted. Re-read after long gaps.

1. `AGENTS.md` (this file)
2. `docs/project/STATUS.md`
3. `docs/project/HANDOFF.md`
4. `docs/project/BACKLOG.md` **index only** (status match) — then **one** task file `docs/project/tasks/RD-XXX.md` (same `RD-*` as STATUS)
5. Related ADR under `docs/decisions/` and contracts under `docs/contracts/`
6. `docs/engineering/golang.md`, `testing.md`, `cursor-workflow.md` when touching Go, tests, or agent workflow
7. Matching packet in `docs/prompts/`
8. The code and tests you will change — prefer **Codegraph** (`codegraph_explore`, `projectPath` = this repo root) over a Grep+Read loop when locating symbols, flows, or blast radius. Treat returned source as already read; do not re-open those files unless you need lines outside the returned span. Fall back to Grep/Read when Codegraph is unavailable or the index misses the area.

Then change code. MUST NOT start from chat memory alone. MUST NOT `@` every file under `docs/project/tasks/` in one session. DONE history is `docs/project/COMPLETED.md` (one-liners only; open on owner request).

## Source of truth

When sources conflict, use this order:

1. Real code behavior and command output from this session
2. Accepted ADRs
3. Contracts and architecture docs
4. `CONCEPTION.md`
5. Chat memory (lowest)

If code disagrees with an Accepted ADR: record the gap and propose a new ADR. MUST NOT silently “fix” either side.

## Loop

```text
Recover Context
 -> Select READY Task
 -> Understand Code + Contracts (prefer Codegraph)
 -> Architecture Mode when structure / boundaries / contracts need design (docs only; no product code)
 -> Plan (Plan Mode for implementation when protection / unclear / multi-package; skip for clear bugfixes and small improvements)
 -> Implement (minimal scope)
 -> Verify (tests + golangci-lint + listed commands)
 -> Review (boundaries, fail-open, naming, no one-off helpers)
 -> Update Docs / HANDOFF / STATUS
 -> Prepare owner commit (diff + message)
 -> Next Loop
```

Agents MUST NOT `git commit`, `git push`, or `git commit --amend`. Prepare a diff summary and a suggested message only. The owner commits.

Suggested commit messages MUST be exactly one lowercase sentence: cite the `RD-*` when applicable, state the why, and omit fluff, second paragraphs, and bullet lists.

### Loop Verification Matrix

Run at the end of every Loop. A step without evidence fails the Loop.

| Loop step | MUST have evidence | Fail = |
| --- | --- | --- |
| Recover | STATUS + HANDOFF + task ID read this session; `@` paths used or listed | Starting from chat memory only |
| Select | Task status was READY; dependencies clear | Working a TODO/BLOCKED task without an explicit claim; starting another `RD-*` while `golangci-lint run ./...` is FAIL and the task has no owner waiver |
| Understand | Touched contracts/ADRs named; current vs desired stated | Coding without citing the owner of the behavior |
| Plan | Open questions closed before any plan text; when Plan Mode applies: plan written or accepted with follow-AGENTS.md, maximally segmented todos (no inventable gaps), DoD | Planning while product questions are open; inventing closed lists; architecture / ProxyBridge / protection work with no plan; missing follow-AGENTS.md / coarse or open-ended todos / DoD when Plan Mode applies |
| Implement | Diff matches Scope only; naming and extract rules held | Scope creep, one-off helper sprawl, invented APIs |
| Verify | Exact commands + PASS/FAIL/NOT RUN in HANDOFF | “should work”; unrun lint or tests; a plan whose Verification omits `golangci-lint run ./...`; a recorded lint FAIL treated as a finished loop |
| Review | Explicit check: no Direct fallback; GORM boundaries; secrets; owner-commit rule | Skipping review on protection or network changes |
| Document | STATUS, BACKLOG, HANDOFF share the same `RD-*`; next step is a command or path | Stale STATUS or the word “continue” as the next step |
| Owner commit prep | One lowercase sentence suggested; no agent commit | Agent ran `git commit`; multi-sentence, padded, or capitalized message |

## Definition of Ready (DoR)

A task MUST NOT start until all are true:

- [ ] One-line `Goal` present
- [ ] `Context` / `Current behavior` / `Desired behavior` filled
- [ ] `Scope` and `Out of scope` explicit
- [ ] Dependencies closed or listed as non-blocking
- [ ] Acceptance criteria are checkboxes and machine-checkable
- [ ] `Constraints` include MUST NOT (files, APIs, behaviors)
- [ ] `Verification` lists exact commands
- [ ] Related ADR/contracts linked
- [ ] No blocking open ADR for this change
- [ ] Task fits one Loop (else decompose first)
- [ ] Reviewer or owner named when the change is product-sensitive

If any box fails, status stays `TODO` or `BLOCKED`, not `READY`.

## Definition of Done (DoD)

### Code

- [ ] Matches Goal, Scope, architecture boundaries, and Accepted ADRs
- [ ] Names reflect the thing they are; no vague `Util` / `Helper` / `Manager` packages
- [ ] No one-off helper extracted without a second call site or a real testability need
- [ ] Errors wrapped with `%w`; not swallowed; no silent Direct fallback
- [ ] Contexts and goroutines have an owner and a stop path
- [ ] No secrets in code, logs, SQLite, or fixtures
- [ ] GORM only inside the persistence adapter; no `*gorm.DB` returned outward
- [ ] Public contracts unchanged unless the task allows it

### Verification (record in HANDOFF)

- [ ] Table-driven unit tests added or updated when logic changed
- [ ] `go test` for affected packages: command + PASS/FAIL
- [ ] `golangci-lint run ./...` with repo `.golangci.yml` is PASS (command + output). `NOT RUN` only when the READY task contains an owner waiver that names this command. A recorded FAIL blocks DONE
- [ ] Affected build recorded when relevant (`wails3 build` or `wails3 task`)
- [ ] macOS-only checks: result on macOS, or `NOT RUN` with a reason
- [ ] Any unrun required check, or a required check that FAILed, blocks DONE (status stays `REVIEW` at most)

### Docs and handoff

- [ ] STATUS, BACKLOG, and HANDOFF updated for the same `RD-*`
- [ ] Contracts or ADR updated if behavior changed
- [ ] Known limitations listed
- [ ] Exact next step is a command or file path
- [ ] Diff and one lowercase-sentence suggested commit message prepared; agent did not commit

## Hard bans

- Silent Direct fallback when a proxy is missing, unresolved, or dead
- Showing `Unknown` as `Active` / protected
- Claiming tests, lint, or build passed without command output from this turn
- Inventing Wails, GORM, or ProxyBridge APIs or CLI flags
- Planning or writing backlog closed lists while product or contract questions are still open
- Inventing answers in a plan to cover missing owner decisions
- Expanding scope beyond the READY task
- Changing an Accepted ADR without a new ADR
- Secrets in logs, SQLite, or domain aggregates
- Creating empty packages “for later”
- Non-English docs or code comments
- Using any ORM other than GORM
- Implementing without Goal and acceptance criteria
- `git commit`, `git push`, amend, or force-push
- One-off helper sprawl and vague names
- Promising a kill switch or leak-free failure of ProxyBridge (v1 does not guarantee it)
- Adding ESLint as a required gate (not in v1; do not add it)
- Introducing goose or golang-migrate (schema is GORM `AutoMigrate`)
- Gitignoring or deleting committed `vendor/` (ADR-0006)
- Deferring a `golangci-lint run ./...` FAIL to a later task, or starting the next `RD-*` while that command is FAIL, unless the READY task quotes an owner waiver for that command

## Stack rules (short)

| Topic | Rule |
| --- | --- |
| Go | 1.26+ (Wails v3.0.0). Details: `docs/engineering/golang.md` |
| Vendor | Commit `vendor/` (`go mod vendor`). Refresh after dependency changes. See ADR-0006 |
| Tests | Table-driven by default. Details: `docs/engineering/testing.md` |
| Lint | `golangci-lint run ./...` using `.golangci.yml`. FAIL blocks DONE |
| DB | SQLite via GORM only (`gorm.io/gorm`) + `gorm.io/driver/sqlite` (CGO) |
| Schema | GORM `AutoMigrate` at controlled startup. No separate migration tool in v1 |
| GORM boundary | Models and `*gorm.DB` stay in the persistence adapter |
| Secrets | macOS Keychain. SQLite stores references only |
| UI | React has no routing business rules. After an action, request a snapshot |
| ProxyBridge | Official CLI only. Profile via stdin `--profile -`. Human text is not a stable API |
| Platform | macOS 13+ desktop. Scaffold folders for other OSes are not product scope |

Verify library APIs against **`vendor/`** (then installed module docs) before use. MUST NOT invent them.

## Modes

| Mode | When |
| --- | --- |
| Architecture Mode | Design or revise structure, boundaries, domain model, contracts, or ADRs — **docs and decisions only**, no product code |
| Plan Mode | Implementation plan after decisions are closed: ProxyBridge / protection / unclear multi-package code work |
| Agent | Execute an accepted plan or a READY `RD-*`; also clear bug fixes and small improvements without a prior plan |
| Inline edit | Single-file fix after the task is understood |

### Architecture Mode

Use when the work is **architecture, not code**: layering, package boundaries, aggregates, Apply/lifecycle semantics, contract or ADR drafts, maps in `ARCHITECTURE.md` / `docs/architecture/`.

- Prefer Codegraph to recover the current shape before proposing changes.
- Output: open questions for the owner, proposed diagrams/doc diffs, draft ADRs or contract edits. MUST NOT invent closed lists or product words while questions are open.
- MUST NOT change Go, React, generated bindings, or other product code in this mode. Implementation is a later Plan Mode / Agent loop after the owner accepts.
- Draft ≠ Accepted. An Accepted ADR or contract still wins over chat. Changing an Accepted ADR requires a **new** ADR.
- Packet: `docs/prompts/architecture-mode.md`.

Order when structure is unclear: **clarify → Architecture Mode → owner accepts → Plan Mode (if coding) → implement**.

### Skip Plan Mode

Skip Plan Mode when all of the following hold:

- Bug fix or small improvement (including modest multi-file edits)
- Goal and desired behavior are clear from the owner, READY task, or an obvious defect
- No open product or contract questions
- Change does not alter architecture, ProxyBridge semantics, or protection / fail-open behavior

Still use Plan Mode for ProxyBridge, protection, or when implementation scope or blast radius is unclear. Prefer Codegraph before editing. If the **design** itself is unclear, use Architecture Mode first — do not paper over it inside a Plan Mode implementation plan.

### Plan gate (before any plan text)

If anything needed for Scope, Acceptance, Constraints, closed lists, or behavior is missing from `CONCEPTION.md`, an Accepted ADR, a contract, or the READY task: **stop**. Ask the owner. Close every open question. **Then** write the plan.

MUST NOT:

- Start Plan Mode while product or contract questions are still open
- Invent answers, field lists, error names, or mappings to “fill gaps” in the plan
- Treat Assumptions as a substitute for owner decisions on product behavior
- Write backlog or plan text that papers over unresolved ambiguity

Assumptions in a plan are only for non-blocking, reversible engineering choices the owner can reject. Product words, closed lists, and state mappings need owner answers first.

### Plan requirements

Every Plan Mode plan MUST include:

1. **Follow `AGENTS.md`** — an explicit plan item or DoD checkbox that execution follows `AGENTS.md` (source of truth, hard bans, owner-commit, verification evidence). MUST NOT be implied only.
2. **Maximally segmented todos** — decompose until an executing agent has **no room to invent**. One todo = one concrete action with named paths, symbols, commands, or acceptance checks. MUST NOT leave open-ended steps such as “implement the feature”, “wire it up”, “handle edge cases”, “update as needed”, or “fix related issues”. MUST NOT collapse the loop into two coarse buckets such as “run checks” and “update docs”. If a todo still requires inventing names, mappings, APIs, or behavior, it is not ready — ask the owner or split further. Prefer an over-segmented checklist the owner can track step by step over a short list that invites improvisation.
3. **Definition of Done (DoD)** — an explicit section stating what evidence closes the loop (acceptance boxes, commands + PASS/FAIL/NOT RUN, docs updated, no commit unless the owner asked).
4. **Lint gate** — Verification lists `golangci-lint run ./...` and one todo runs that command. If the command is already FAIL, clearing those findings is in this plan. A recorded FAIL does not close the plan. Omit the command only when the READY task contains an owner waiver that names it.

Packet: `docs/prompts/plan-mode.md`.

## Ambiguity

Order is fixed: **clarify → owner answers → (Architecture Mode if structure) → plan → implement**.

If a decision is not in `CONCEPTION.md`, an Accepted ADR, a contract, or the READY task: **stop and ask the owner before planning**. Do not draft a plan, backlog task body, or closed list until the answer exists. Coding under open ambiguity is also forbidden. Structural ambiguity belongs in Architecture Mode (docs), not in an implementation plan that invents boundaries.

Assumptions may appear in a plan only after product decisions are closed, and only for non-blocking engineering choices.

## Parallel work

- Prefer one git worktree per `RD-*`. See `docs/operations/parallel.md`.
- Two agents MUST NOT edit the same file.
- Cloud agents get the same READY task, contracts, verification commands, and DoD.
- MUST NOT use “Run Everything” auto-run against machines that hold secrets.

## Report

Use `docs/templates/AGENT-REPORT.md`. Forbidden phrases without evidence: “done”, “should work”, “tests pass”, “protection is active”.

## Correct vs forbidden

Correct: unresolved proxy ID returns a typed error and does not start the ProxyBridge process.

Forbidden: missing proxy ID is rewritten to action Direct so the profile still applies.
