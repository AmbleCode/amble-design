# Open CoDesign UI port: status and retention map

**2026-12-14:** the owner approved the built upstream interface (`ui-src/`, `tools/codesign-ui/`) as
the only Design screen. The React Native gallery, tab strip and switch described below are removed;
its stage and side panels remain as the **Design tools** view. Sections below are history.

**2026-12-14, files, design systems and checks:** the built interface now has the Files view and
dev-server preview, demo input files, a design system library (create, import, edit, export),
element edits written straight to the source, editable PowerPoint export, and the
`check_design` / UI-kit agent tools. `tools/codesign-ui/build.mjs` also bundles `core-src/` into
`server/codesign/generated/`; a release build must run it before packaging. Phone layouts are out
of scope. There is still no chat panel, model or provider setup: Amble agents do that work.

Owner decision (2026-11-03): the Design UI should feel like Open CoDesign, recoloured to the Amble
host theme, with no upstream logo, wordmark, fonts or brand colours. Upstream is DOM/Tailwind;
this plugin renders React Native primitives, so geometry and structure are ported, not code.

## Done (phases 1 and 2, partial)

| Upstream                                                                                            | Amble location                               | State                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/ui/src/tokens.css` radius (6/10/14), control sizes (30/32/40), titlebar 56, 12px tab text | `client/ui/tokens.ts` (`RADIUS`, `CONTROL`)  | ported                                                                                                                                                                                                                                                                                                                                                         |
| `Button` (10px radius, 32px high, secondary hairline border)                                        | `client/ui/styles.ts` `button/primary/ghost` | ported                                                                                                                                                                                                                                                                                                                                                         |
| Segmented / chips (10px, not pill)                                                                  | `styles.segmented`, `styles.chip`            | ported                                                                                                                                                                                                                                                                                                                                                         |
| `CanvasTabBar` (flat 12px tabs, accent rule under the active tab)                                   | `client/studio/tab-strip.tsx`, `styles.tab*` | ported                                                                                                                                                                                                                                                                                                                                                         |
| `TopBar` (56px bar, bottom hairline)                                                                | `client/studio/header.tsx`, `styles.topbar`  | structure only; no wordmark, no model/language/theme switchers                                                                                                                                                                                                                                                                                                 |
| `--color-accent-tint/-soft`, surface hover (CSS `color-mix`)                                        | `client/ui/tint.ts` (`mix`), `styles.tints`  | computed from host theme colours; tinted active tab, chip and menu item                                                                                                                                                                                                                                                                                        |
| `HubView` tabs Recent / All / Examples / Resources                                                  | `client/gallery/hub.tsx`, `gallery.tsx`      | Recent = latest 6 edited; All = existing search and kind filters; Examples = catalogue templates, "Use template" creates a design; Design systems = catalogue systems, "View kit" opens the kit tab. Tabs sit in the gallery, not the top bar, to avoid session-state edits. Exposed as selected buttons, not `role=tab` (the design tab strip owns that role) |
| Dialog chrome (`NewDesignDialog` etc.)                                                              | `Modal` in `client/ui/controls.tsx`          | 14px card, shadow, icon close button (same accessible name)                                                                                                                                                                                                                                                                                                    |
| `Toast`                                                                                             | `client/studio/toast.tsx`                    | notices show as a bottom-centre toast, 4s auto-dismiss, dismiss button; errors stay inline                                                                                                                                                                                                                                                                     |
| Side panel header                                                                                   | `client/panels/side-panel.tsx`               | spacing only                                                                                                                                                                                                                                                                                                                                                   |
| Preview toolbar                                                                                     | `client/toolbar/toolbar.tsx`                 | surface background plus the new button/segmented styles; our toolbar is text buttons, upstream's is icons                                                                                                                                                                                                                                                      |

Colours: the host supplies 11 theme colours (`PluginTheme`), so upstream's terracotta/cream
palette is replaced by those. Tints are computed in code (`client/ui/tint.ts`).

## Not done or different

- Sidebar chat (`Sidebar`, `ChatSidebarFrame`): Amble has no in-panel chat; Amble agents supply the AI. Not ported.
- `FilesPanel` (project file tree, workspace folder, preview detection) has no counterpart: a Amble design is one stored HTML artifact, so only the single-file strip exists. Upstream's floating Tweaks pill and floating comment composer were kept as side-panel content.
- Upstream's top-bar brand, model picker, language and theme toggles are not ported (host owns them).
- PhoneFrame and any compact layout work (out of scope).
- Compared against a running upstream build (Vite dev server with a mocked Electron API, headless Chromium, 1600 and 1100 wide) and our panel in the repo's browser test harness (1280 and 1100; the harness window clips above 1280). Upstream's own workspace with a real generated design, its Tweaks panel and its dialogs were not rendered.

## Capabilities Amble has that upstream lacks (kept)

Revisions browser and restore, deck mode, multi-design tabs with reorder and duplicate, the 152-system
catalogue, export registry, DESIGN.md baton. Nothing was removed.

## Design kit export (owner parity request, 2026-11-04)

Upstream design systems are projects: a project stores a `designSystemId`, the daemon injects the
system's `DESIGN.md`, usage guide, `tokens.css`, component manifest and fixture into the agent
prompt, and a user system can be downloaded as a ZIP of its directory. Amble designs are single HTML
artifacts, so the System panel now exposes the kit directly instead of leaving it read-only:

- **Save as design** creates an editable `ui-kit` artifact from the selected light or dark kit, so
  the normal Export menu can hand it to a project. It also appears in the composer's Design
  attachment source, where it can be attached to an agent by reference.
- **Use in this workspace** stores the system's `DESIGN.md` as the workspace baton, with the preset
  id as its source, so later agents in the project read it and can fetch the matching kit.
- **Copy reference** puts a short agent prompt on the clipboard that names the preset and the kit,
  token and DESIGN.md files to read.
- **Copy kit HTML** puts the selected kit on the clipboard.
- **Download kit ZIP** (web) writes the kit, light/dark variants, `tokens.css`, token files, manifest
  and `DESIGN.md`/`USAGE.md` plus a README. It reads only bundled preset files and downloads no
  remote assets.
- `get_design_guide` now tells agents to read `system/kit.html` or `components.html` when reusing a
  system's components, and to check the workspace DESIGN.md baton first.

The pure path selection and ZIP assembly live in `shared/kit-export.ts`.

## Layout fix found while comparing

With a side panel open the preview frame, sized from the measured stage, held the stage open and the
studio grew by the panel width (1420px in a 1100px window). The desktop frame is now absolutely
positioned inside the stage (`client/preview/preview-stage.tsx`) and the studio containers carry
`minWidth: 0`.
