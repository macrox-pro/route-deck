# ADR-0021: SOCKS5 proxy health uses TCP CONNECT

Status: Accepted
Date: 2026-11-26
Owners: MACROX RouteDeck

## Context

ADR-0008 SOCKS5 health stopped at greeting, RFC1929 auth, and UDP ASSOCIATE. That left TCP forwarding unproven: auth plus UDP success could report `Available` without a successful CONNECT. The owner chose CONNECT parity with ADR-0012. RFC 1928 makes the TCP session the data channel after CONNECT, so UDP ASSOCIATE requires a second TCP dial to the proxy.

## Decision

- SOCKS5 health uses two TCP dials to the proxy.
- Dial 1: greeting/auth (existing rules) then CMD CONNECT to domain `example.com` port 443; read the reply only; no TLS and no body.
- Dial 2: greeting/auth then UDP ASSOCIATE (existing request bytes and success criterion).
- Shared probe authority string with HTTP: `example.com:443`.
- Health mapping:
  - `ctx.Err()` non-nil before or between dials → empty health with wrapped error.
  - Dial 1 TCP fail → `Unavailable` (nil error).
  - Dial 1 handshake method `0xFF` or user/pass reject → `AuthenticationFailed` (nil error).
  - Dial 1 handshake bad VER / short read / write fail / unknown method → `Unavailable` (nil error).
  - Dial 1 CONNECT REP != 0, short read, bad VER/ATYP, write fail, or deadline → `Unavailable` (nil error).
  - Dial 2 TCP fail → `Unavailable` (nil error).
  - Dial 2 handshake auth fail → `AuthenticationFailed` (nil error).
  - Dial 2 handshake other fail → `Unavailable` (nil error).
  - Dial 2 UDP ASSOCIATE success (existing criterion) → `Available` (nil error).
  - Dial 2 UDP ASSOCIATE fail (existing criterion) → `TCPAvailableUDPUnavailable` (nil error).
- Checker errors that are not mapped health stay for `HealthMonitor` → `Unknown` (unchanged monitor rule); mapped outcomes return nil error from the checker.
- Implementation comments in `proxyhealth` cite RFC 1928 for CONNECT, UDP ASSOCIATE, and the two-dial requirement.

This supersedes the ADR-0008 SOCKS5 health path that treated auth plus UDP ASSOCIATE alone as enough for `Available`.

## Alternatives

- Single dial CONNECT-only (drops the UDP dimension). Rejected.
- E2E GET/TLS through the tunnel. Rejected for v1.
- New `ProxyHealth` tokens. Rejected: closed list unchanged.
- Resolve `example.com` locally to IPv4 ATYP. Rejected: send ATYP DOMAINNAME.

## Consequences

- Recheck opens a real SOCKS5 CONNECT through the proxy to `example.com:443`, then a second dial for UDP ASSOCIATE, on the existing triggers (startup, save, before Apply, Recheck, 30s ticker).
- A proxy that refuses that host can show `Unavailable` while still accepting other targets (same tradeoff as ADR-0012).
- Two dials slightly increase Recheck cost.

## Follow-up

None required for v1.

## Open decisions (owner)

None.
