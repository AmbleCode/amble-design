# Amble Design redesign — retention constraints (2026-11-04)

Companion to `redesign-20261104.md`. Every capability below must remain reachable after the
redesign, with the same accessible name unless the browser test is updated in the same change.

## Selectors the browser tests depend on

From `app/packages/app/src/features/plugin-inventory/extensions/panel-mount.browser.test.tsx` (Design section).

- **Roles:** role=tab is used only by the tab strip. Hub tabs (Recent, Your designs, Examples,
  Design systems) stay role=button with a `selected` state.
- **Gallery:**
  - Card accessible name is `"{title}, {kind}"`. `openDesign()` matches the regex `^{title}, `.
  - On "Your designs" and "Recent", thumbnails are the only iframes: 8 by default, 6 on Recent.
    The New design tile adds no iframe.
  - The first thumbnail iframe has `sandbox=""`.
  - Examples shows 0 iframes while presets are not loaded.
- **Preview iframes:**
  - The preview iframe `title` equals the design title.
  - The kit iframe title is `"{name} kit"`.
  - Tablet viewport sets the iframe `style.width` to `820px`.
- **Tab strip:** tabs `"Designs"` and the design title, both exact.
- **Toolbar and studio controls:**
  - Visible texts include "Preview" and "Export".
  - Viewport menu trigger is named "Desktop"; its item `"Tablet 820x1180"` is role=menuitem.
  - Toolbar buttons use the label alone as the accessible name; no glyph inside it.
  - Exact button names: "Tweaks", "Code", "Reload", "Keep mine", "Save revision",
    "Back to designs", "New design" (first match), "View kit", "Claude", "Recent",
    "Examples", "Design systems", "Your designs", "Dismiss", "Copy request for an agent".
  - Label "Design HTML source" on a textarea.
  - Labels "Search designs" (`aria-label` and `placeholder`) and "Search design systems".
- **Text the tests read:**
  - "Kit: Claude", "revision 4", "changed by an agent"
  - "Slide deck for investors", "Use template", "Linear", "Stripe"
  - "Page", "Deck", "One-pager", "UI kit", "Claude", "Pricing page"
- **Toast:** role=alert containing "Request copied". It closes itself after about 4 s.
- **Layout:** no horizontal overflow with a very long design name
  (`scrollWidth <= clientWidth + 1`).

### At risk before the redesign (pre-existing, uncommitted work)

- `ui/controls.tsx`, `create/create-modal.tsx` and `create/preset-picker.tsx` import `Icon`
  from `@amble/plugin/client/react-native`. The browser test mock exports only `copyText`,
  so it must also export a stub `Icon`.
- The preset picker is collapsed by default. Two tests expect "Claude" and "Pricing page" to
  be visible, and one clicks button "Claude", without expanding it. Either update the tests to
  expand first, or keep the first chips visible while collapsed.

## Capability inventory by surface

Owners in the redesign dispatch are in brackets.

- **Workspace rail** (`design-screen.tsx`) [S]
  - States: loading, error + Retry, no workspaces, choose, no match
  - Find field "Find a workspace"
  - Wide: rows with selected state. Compact: horizontal chips
  - Remembered workspace
- **Header** (`studio/header.tsx`) [S]
  - Title, count/empty caption
  - Undo/Redo with disabled rules
  - StatusLine: error, busy, refresh failed
  - Compact: back button + title
- **Tab strip** (`studio/tab-strip.tsx`) [S]
  - Gallery tab, design tabs with "Close {title}"
  - "+" button named "New design"
  - Kit tab "Kit: {name}" with "Close kit"
  - "All tabs ({count})" menu at 4 or more tabs
  - Tab menu: Duplicate, move left/right, gallery earlier/later, next/previous (with hints),
    Close tab, Close other tabs
  - Ctrl/Cmd+Alt+Left/Right shortcut; auto-scrolls the active tab into view
- **Toast** (`studio/toast.tsx`) [S]: role alert, polite live region, "Dismiss", 4000 ms.
- **Toolbar** (`toolbar/**`) [S]
  - Actions: view-mode, viewport, breakpoints, zoom, comment-mode, panels toggles, deck
    present/notes, fullscreen, export, export-probe (invisible), save
  - Compact inline vs More overflow
- **Side panel host** (`panels/side-panel.tsx`) [S]
  - Titled region with "Close"
  - Wide column, compact strip below the stage
- **Meta footer** (`inspector/meta-footer.tsx`) [S]
  - "Rename design" field + Rename
  - Delete → Confirm delete / Cancel
  - meta.unsaved / meta.stored ("revision n")
- **Stages** (`studio/stage.tsx`, `preview/**`) [S]
  - Error + Retry, loading
  - Agent conflict banner with Reload / Keep mine
  - Routing between revision, code, compare, deck, breakpoints and preview
  - KitStage: header, Close kit, Save as design, Use in this workspace, Copy reference,
    Copy kit HTML, Download kit ZIP (web)
- **Gallery** (`gallery/**`, `revisions/card-actions.tsx`) [G]
  - Hub nav; "New design" primary
  - Search, kind chips, Show more
  - Recent (6)
  - Empty and no-match states
  - Cards: thumbnail, title, meta, variant
  - CardActions: Duplicate / Move earlier / Move later, with accessible names
    "Duplicate {title}" and "Move {title} earlier|later"
  - New design tile "Start a new design" (wide only)
  - Examples: Use template, paging
  - Design systems: search, View kit
  - Preset thumbnails (web only; nothing shown on error)
- **Create** (`create/**`) [G]
  - Design title field
  - Type cards with selected state
  - Starter layout chips + summary
  - Two preset pickers: search over 8, category chips, None, paging, preview toggle
    "Preview {name}" / "Hide preview {name}", meta line
  - Footer: Copy agent brief, Import markup toggle, View kit, busy text, primary Create
  - Import: "Artifact markup" field + Import
- **Panels** [P]
  - **Comments:** mode toggle, note on whole design, composer, filters, brief copy, rows with
    show / edit / resolve / reopen / delete-confirm, missing state
  - **Edit:** pick-gating buttons; text, colors, font size, weight, align, spacing, radius,
    opacity, attributes; Apply / Reset / Remove element
  - **Tweaks:** none/invalid + copy request; number / boolean / color / enum / string
    controls; Save as revision / Reset; live preview and restore on close
  - **Variants:** New variant, Compare side by side / Stop comparing, member Open /
    Use this variant
  - **A11y:** Check accessibility / Check again, stale state, summary header, coverage,
    finding cards, truncated note
  - **System:** picker (search, chips, paging); summary + Use this system
  - **System tokens:** light/dark, swatches "{name} {hex}", type, radii, spacing
  - **System kit actions:** Save as design, Use in this workspace, Copy reference,
    Copy kit HTML, Download kit ZIP, Open full kit
  - **System pages and samples:** collapsible preview pages and samples, language chips
  - **System baton:** Use as workspace DESIGN.md, Validate
  - **Revisions:** rows with Preview / Diff / Restore (and replace-confirm), and the states
    error + Retry, loading, unsaved, not on web
- **Stages, secondary** [P]
  - **Deck stage:** keyboard nav, Previous / Next, slide counter, compact Present
  - **Thumbnail rail:** virtualised
  - **Notes drawer:** Save notes, locked state
  - **Presenter:** fullscreen, click zones, notes, Exit, keys
  - **Revision stage:** Preview/Diff, Compare with, Restore / Replace my edits / Cancel,
    Back to current
  - **Diff view:** counts, paging
  - **Compare stage:** Stop comparing
  - **Source editor:** file strip, saved/unsaved
  - **Export menu:** html, markdown, zip, pdf, pdf-file, png, pptx, tokens-css,
    tokens-tailwind, tokens-dtcg, with availability gates and notices
- **Hard-coded colours to replace with theme-derived ones** [P]
  - `deck/presenter.tsx` (keep a dark presenter; derive the dark colours from the theme,
    or keep black only for the slide backdrop)
  - `revisions/diff-view.tsx`: use statusSuccess / statusDanger mixed into the surface
  - The design canvas white `#ffffff` stays: it is the document background, not chrome.

Owner key: S = shell worker, G = gallery/create worker, P = panels/stages worker.
