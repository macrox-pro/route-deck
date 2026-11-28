# ADR-0022: Editor windows use native chrome, not macOS sheets

Status: Accepted
Date: 2026-11-26
Owners: MACROX RouteDeck

## Context

ADR-0014 opens profile/proxy/helpers editors as separate native-frame windows and calls `AttachModal` on the parent so the editor is modal. On macOS, Wails `AttachModal` uses `beginSheet`, which presents a sheet without standard traffic-light buttons. Owners still close via Cancel / Esc / dirty Discard, but the missing system chrome is confusing and breaks platform expectations for a titled window.

## Decision

- Editor windows (`profile`, `proxy`, `helpers`) remain separate native-frame windows (`Frameless` false) with `MacTitleBarDefault` (title + traffic lights).
- Parent main window stays disabled with `SetEnabled(false)` while any editor is open, and is re-enabled when the last editor closes (unchanged).
- **Do not** call `AttachModal` for editor windows. This supersedes the “`AttachModal` is also called” clause of [ADR-0014](ADR-0014-editor-dialogs-helper-groups.md).
- Utility windows (`guides`, `about`) are unchanged (ADR-0020): they never disabled the parent and never used `AttachModal`.

## Alternatives

- Keep `AttachModal` sheets and add a custom close control in React. Rejected: duplicates system chrome and fights AppKit sheet UX.
- Frameless editors with drawn traffic lights. Rejected: ADR-0014 already rejected Frameless.

## Consequences

- Editors float as normal windows above a disabled main window; macOS close/minimize/zoom buttons appear.
- Dirty close still uses `WindowClosing` + `Dialog.Question` ("Discard changes?").
- Docs: `docs/contracts/wails-api.md`, `docs/engineering/desktop-ux.md`.
