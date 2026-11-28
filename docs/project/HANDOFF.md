# Handoff

Timestamp: 2026-11-28 13:55 UTC
Agent: agent (RD-081)
Task ID: RD-081 (DONE)

## Done
- Capability hints: Go closed IDs (`capability_hints.go`) + `HintDTO` on Snapshot and Profile list
- Six IDs: `proxy_unreachable`, `proxy_auth_failed`, `udp_limited`, `http_udp`, `direct_udp`, `degraded_generic`
- Frontend copy map + `CapabilityHints` on **Dashboard and Profiles only** (Proxies shows health badges; owner dropped page/row hints as redundant)
- Profiles List refresh on health/protection events; checklist overflow fix
- Contract: `docs/contracts/wails-api.md` capability hints section (Proxies excluded)

## Verification
| Command | Result |
| --- | --- |
| `go test ./internal/application/service/ -count=1 -run CapabilityHint` | PASS |
| `go test ./internal/adapter/inbound/... -count=1` | PASS |
| `cd frontend && npm run build` | PASS |
| `golangci-lint run ./...` | PASS (0 issues) |
| Manual UI smoke | NOT RUN (needs owner on macOS) |

## Known limitations
- Editor dialogs do not show capability hints (list pages only).
- Page-level Proxies `degraded_generic` uses a Snapshot read inside List (honest ProtectionState).
- Checklist Guides dialog vertical copy still uses the shortened step labels.

## Exact next step
Owner: smoke Dashboard/Proxies/Profiles with a UDP-limited SOCKS5 + BOTH policy, then `git status` / review diff and commit.

## Suggested commit message
```text
add capability hints and fix checklist overflow for rd-081
```
