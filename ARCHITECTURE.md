# Architecture

MACROX RouteDeck: macOS desktop shell (Wails v3 + React) around a Go core that compiles profiles and drives the official ProxyBridge CLI. React shows snapshots; Go owns policy. Platform v1: **macOS 13+ only**.

Normative decisions: [ADR-0001](docs/decisions/ADR-0001-architecture.md). Depth: [`docs/architecture/`](docs/architecture/). Contracts: [`docs/contracts/`](docs/contracts/).

## 1. System context

```mermaid
flowchart LR
  User([User])
  subgraph Host[macOS]
    RD[route-deck<br/>Wails + Go + React]
    PB[ProxyBridge CLI]
    KC[(Keychain)]
    DB[(SQLite)]
    Apps[Target apps]
  end
  User --> RD
  RD -->|profile JSON stdin| PB
  RD --> KC
  RD --> DB
  PB -->|per-process rules| Apps
```

| Responsibility | Owner |
| --- | --- |
| Config + policy | Go (`internal/application`, `internal/domain`) |
| UI state | React from snapshot / events (not proof of Active) |
| Packet routing | ProxyBridge CLI only |
| Passwords | Keychain; SQLite stores refs |

## 2. Layers

Dependencies point **inward**. Composition root: `main.go` (no `internal/bootstrap` until a READY task needs it).

```mermaid
flowchart TB
  UI[frontend/src<br/>React pages + bindings]
  IN[adapter/inbound<br/>wails · tray · dock]
  APP[application/service<br/>use cases]
  DOM[domain<br/>entities · invariants · RulePlan]
  PORT[application/port<br/>interfaces]
  OUT[adapter/outbound<br/>sqlite · proxybridge · keychain · macos · …]

  UI <-->|RPC + events| IN
  IN --> APP
  APP --> DOM
  APP --> PORT
  OUT -.->|implements| PORT
  OUT --> DOM
```

| Layer | Path | May import | MUST NOT |
| --- | --- | --- | --- |
| Domain | `internal/domain` | stdlib | GORM, Wails, `os/exec` |
| Application | `internal/application` | domain, ports | GORM, Wails, ProxyBridge JSON types |
| Inbound | `internal/adapter/inbound` | services, DTO | `*gorm.DB`, CLI `exec` |
| Outbound | `internal/adapter/outbound` | ports + tech | Wails / cross-adapter leakage |
| UI | `frontend/src` | generated bindings | routing business rules |

## 3. Components

```mermaid
flowchart TB
  subgraph Inbound
    WailsSvc[Wails services<br/>Protection · Catalog · Profiles · Proxies · Settings · …]
    Tray[tray]
    Dock[dock badge]
    Menu[AppMenu]
  end

  subgraph UseCases[application/service]
    Prot[Protection]
    Cat[Catalog]
    Snap[Snapshotter]
    Health[HealthMonitor]
    Set[Settings]
    Act[Activity]
    Auto[AutoApply]
  end

  subgraph DomainPkg[domain]
    Agg[Profile · Policy · ProxyEndpoint<br/>Application · ProcessIdentity]
    Plan[BuildRulePlan]
    Derive[DeriveProtection]
  end

  subgraph Outbound
    SQL[(sqlite.Store)]
    Comp[proxybridge.Compiler]
    Proc[proxybridge.Process]
    Loc[proxybridge.Locator]
    HC[proxyhealth.Checker]
    Key[keychain.Store]
    Mac[macos inspector / discover]
  end

  WailsSvc --> Prot & Cat & Snap & Set & Act
  Tray --> Prot
  Menu --> WailsSvc
  Prot --> Plan
  Prot --> Comp & Proc & Loc
  Prot --> SQL & Key
  Health --> HC & SQL & Key
  Snap --> Derive
  Cat --> Mac & SQL
  Comp --> Key
```

Package map (create empty dirs only when a READY task needs them):

```text
main.go
internal/
  domain/
  application/{service,port}
  adapter/
    inbound/{wails,tray,dock}
    outbound/{persistence/sqlite,proxybridge,proxyhealth,keychain,macos,autostart,logfile}
frontend/src/{pages,components,providers,…}
```

## 4. Apply path

Desired vs applied may differ. RPC success ≠ routing confirmed. No silent Direct fallback.

```mermaid
sequenceDiagram
  participant UI as React
  participant W as ProtectionService
  participant P as Protection
  participant S as Stores and Keychain
  participant C as Compiler
  participant B as BridgeProcess

  UI->>W: Apply
  W->>P: Apply desired profile
  P->>S: load profile proxies identities settings
  P->>C: Compile to profile JSON
  P->>B: Stop if running
  P->>B: Start with profile on stdin
  P->>B: WaitConfirm
  alt confirmed
    P-->>W: applied equals desired
  else confirm fails
    P->>B: rollback to previous JSON once
    P-->>W: error or Unprotected if rollback fails
  end
  W-->>UI: operation id events then snapshot reload
```

## 5. Domain (compact)

```mermaid
erDiagram
  Profile ||--o{ ApplicationPolicy : contains
  ApplicationPolicy }o--|| ProcessIdentity : targets
  ApplicationPolicy }o--o| ProxyEndpoint : proxy_action
  Application ||--o{ ProcessIdentity : has
  Profile {
    string id
    string name
  }
  ApplicationPolicy {
    enum action "Proxy|Direct|Block"
    enum scope "TCP|UDP|BOTH"
  }
  ProxyEndpoint {
    enum type "socks5|http"
    string keychainRef
  }
```

| Aggregate / value | Role |
| --- | --- |
| Profile + ApplicationPolicy | Named rules; at most one applied |
| ProxyEndpoint | Global proxy; password via Keychain ref |
| Application / ProcessIdentity | Catalog; helpers confirmed before rules |
| ProtectionSnapshot | BridgeState + ProxyHealth + ProtectionState + coverage |
| RulePlan | Compile input for ProxyBridge (`processNames`, action, protocol) |

Invariants (full list: [`domain-model.md`](docs/architecture/domain-model.md)): missing proxy ID → typed error, no Apply; never rewrite Proxy→Direct; Active needs bridge ready + confirmed profile + coverage.

## 6. Runtime surfaces

| Surface | Role |
| --- | --- |
| Main window | Catalog / dashboard / settings |
| Editor windows | Profile, proxy, helpers (separate Wails windows) |
| Utility windows | Setup Guides, About |
| Menu bar + tray | Apply / Stop / navigate; process stays after main Hide |
| Dock badge | `!` when applied and not Active |

Wails process lifetime ≠ CLI lifetime. Details: [`lifecycle.md`](docs/architecture/lifecycle.md).

## Detail index

| Doc | Covers |
| --- | --- |
| [`overview.md`](docs/architecture/overview.md) | Layer sketch, runtime truth |
| [`boundaries.md`](docs/architecture/boundaries.md) | Import rules, ports, transactions |
| [`target-layout.md`](docs/architecture/target-layout.md) | Package tree rules |
| [`domain-model.md`](docs/architecture/domain-model.md) | Aggregates, matching, Apply failure |
| [`persistence.md`](docs/architecture/persistence.md) | GORM/SQLite, AutoMigrate, secrets |
| [`lifecycle.md`](docs/architecture/lifecycle.md) | Windows, Quit, CLI stop, Auto Apply |
| [`wails-api.md`](docs/contracts/wails-api.md) / [`events.md`](docs/contracts/events.md) | RPC + events |
| [`proxybridge-*.md`](docs/contracts/) | CLI + profile JSON |
