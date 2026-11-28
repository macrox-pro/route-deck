# Handoff

Timestamp: 2026-11-28 13:50 UTC
Agent: agent (v0.0.3 release prep)
Task ID: none (IDLE) — prep for tag `v0.0.3`

## Done
- RD-082 code + docs (Protection TCP-only + UDP-limited → Active)
- Release notes draft: [`docs/releases/v0.0.3.md`](../releases/v0.0.3.md)
- [`docs/operations/release.md`](../operations/release.md) tag example → `v0.0.3`
- GitHub Release body in `.github/workflows/build-macos.yml` includes fail-open / honesty lines
- Pre-release checks: `go test ./...`, `golangci-lint run ./...`, `frontend npm run build` — all PASS this session

## Verification
| Command | Result |
| --- | --- |
| `go test ./... -count=1` | PASS |
| `golangci-lint run ./...` | PASS (0 issues) |
| `cd frontend && npm run build` | PASS |
| `wails3 task darwin:package:dmg` | NOT RUN (CI packages on tag push) |
| Manual UI smoke | NOT RUN (needs owner) |

## Known limitations
- Version identity comes from the **git tag** (`APP_VERSION`); no hardcoded `0.0.3` in `Info.plist` (Taskfile overwrites at package time).
- Local `darwin:package:dmg` not run; rely on CI for the Release asset.
- Ad-hoc codesign only — not notarized (same as v0.0.1 / v0.0.2).

## Exact next step
Owner commit(s), then:

```bash
git tag v0.0.3
git push origin main
git push origin v0.0.3
```

Optional local package smoke:

```bash
wails3 task darwin:package:dmg APP_VERSION=0.0.3 APP_COMMIT=$(git rev-parse --short=7 HEAD)
```

## Suggested commit messages

RD-082 product fix (current domain/UI/docs for protection):

```text
treat tcp-only udp-limited proxies as active protection for rd-082
```

Release-prep docs / workflow (if committed separately):

```text
prepare v0.0.3 release notes and fail-open release body
```

Or one combined commit if preferred:

```text
ship rd-082 protection fix and prepare v0.0.3 release notes
```
