# Amble Design

Amble Design is an optional Amble plugin that turns a brief into an editable HTML
design inside a workspace panel. Amble agents and the panel work on the same
artifacts and share one revision history.

It is not included in the Amble installer. Install it from a commit that contains its built
files, and review the source first: plugins run trusted code. [INSTALL.md](INSTALL.md) has the
details.

```bash
amble plugin install github:AmbleCode/amble-design --ref <commit>
```

## What it does

- **Navigation panel.** **Design** sits in the sidebar next to Bots and Schedules.
  It opens a full screen with a workspace picker and the same interface, so the
  design surface is reachable without opening a workspace first. The workspace
  panel stays available for editing in place.
- **Brief to artifact.** You or an agent creates a design artifact: one
  self-contained HTML document with inline styles.
- **The interface.** Your designs, the open design with its preview, files,
  comments and tweaks, in Open CoDesign's layout with Amble's colours. It works
  on desktop and phone browsers.
- **Chat stays in Amble.** There is no chat inside Design. A request, a comment
  or a tools request goes into the workspace's current chat box with **Send to
  chat**, after anything already typed there, and is not sent for you. With no
  agent in the workspace it is copied to the clipboard. The chat that receives it
  opens with the design beside it; a Design tab you have already moved stays where
  you put it.
- **Send all comments.** While a design has pending comments, the preview toolbar
  shows **Send all comments** with their number. It writes every one out in the
  chat box for you to read and send.
- **Start from a chat.** In any agent chat, `/amble-design <what to design>` opens
  Design beside the chat and drafts the request; press send when it reads right.
  `/amble-design` alone only opens Design. It never starts an agent or sends a
  message. (`/design` is left to Claude Code.)
- **Design tools.** The title-bar button opens Amble's tools for the design:
  source editing, element editing, viewports and breakpoints, history, variants,
  design systems, accessibility checks, decks, exports, and the New design
  dialog with starters, templates and markup import.
- **Always current.** The panel re-reads the project when the window regains
  focus and every few seconds while visible, so an agent's edit shows up
  without reselecting the design. If you have unsaved source edits when an
  agent changes the same design, the panel keeps your draft and offers
  **Reload** or **Keep mine**.
- **Edit in place.** Edit the source in Code view, or let an agent rewrite the
  whole document. Either path adds a revision.
- **Edit on the canvas.** With the Edit panel open, click an element in Preview to
  pick it: the frame outlines its margin, padding and content boxes, and a small
  toolbar above the selection edits text in place (double-click also works),
  toggles bold, or sets left, centre or right alignment. Those actions go through
  the same validated patch and revision path as the panel fields.
- **Shared history.** Undo and redo step through panel edits, agent edits,
  renames, deletions and creations in the order they happened.
- **Export.** The Export menu downloads HTML, Markdown (a text outline) or a ZIP (HTML, the
  design's files, DESIGN.md, manifest), and opens the browser print dialog for PDF. When the computer running Amble has
  Chrome, Edge, Chromium or Brave it also offers a PNG and a PDF file. See the stream D section below.
- **System page.** The System panel shows a design system's brand card, tokens, light and dark kit,
  preview pages, sample artifacts and translations, and can start a design from it. The kit can be
  saved as an editable UI-kit design, used as this workspace's DESIGN.md, copied as an agent
  reference or HTML, or downloaded as a ZIP with its tokens, docs and README.
- **Import markup.** Paste `<artifact identifier type title>` blocks, or one
  HTML document, from another design tool and keep them as Amble designs.
- **Design systems.** All 152 OpenDesign systems ship with reference docs, token
  stylesheets, component and system kits (light and dark), preview pages and
  localized translations. 25 short brand references (`brand-<name>`, from Open CoDesign) sit beside
  them under the category "Brand references". Search them, narrow by category and preview one
  before you create a design; its tokens are copied into the starter. Or save the
  kit as a UI-kit design, use it as the workspace DESIGN.md, copy an agent reference,
  or download it as a ZIP for another project.
- **Templates.** 145 templates ship as read-only presets: 108 from the Apache-2.0 collection
  and 37 converted from the Amble Marketplace app and template listings (ids
  start with `marketplace-`). Most are self-contained HTML that can seed a new
  design directly. The marketplace ones are MIT, each one HTML document that
  runs in the sandboxed preview frame; see the NOTICE for sources and changes.
- **Skills, craft rules and scaffolds.** Agents can read 27 licence-checked
  design skills, 18 method skills, 13 craft rulebooks (typography, colour, motion,
  accessibility) and 48 MIT-licensed scaffolds, device frames and JSX component
  snippets through `list_design_presets` and `get_design_preset`. The two video
  scaffolds and the `motion-video` skill play in the preview with upstream's frame
  runtime.
- **Starting points.** Blank page, landing page, deck and dashboard starters
  ship with the package. They are ordinary HTML you can replace.

## Screen sizes and touch

The studio chooses its arrangement from its own measured size (`client/ui/size.ts`), not only the
window's. Under 640 wide it uses the phone arrangement; under 480 high the back bar shares a row
with the toolbar, the side panel opens beside the stage instead of under it, and the New design
buttons scroll with the form. A finger as the primary pointer gets 44px targets at any width.
Open tabs, view mode and side panel are remembered for the running app, with unsaved source, so
they return if the host remounts the panel when a phone rotates.

## Requirements

- Foundation SDK `>=0.11.2 <0.12.0` and Amble `>=0.1.9 <0.3.0`.
- Owner access to the selected computer, with the Plugins execution switch on.
- Agent tools need a host that advertises Amble extension tools.
- Amble Design is for Amble desktop and the browser. The phone app does not show it;
  agent tools on the host still work.

## Install

```bash
npm install
npm run typecheck
amble-foundation plugin install /absolute/path/to/amble-design
```

Then enable it on that computer and open **Amble Design** from workspace panels
or **Open Amble Design** in Command Center.

## Use

1. Open **Design** from the sidebar, or the Amble Design workspace panel, and
   choose the workspace that should own the designs.
2. Press **New design**, pick a type (Page, Deck, One-pager, UI kit), a starter,
   template or design system, then **Create**, or ask an agent to
   create a design. Agents in the chosen workspace discover the tools
   automatically; there is no per-agent setup.
3. Open the design and review the preview. Describe a change, or leave
   comments, and **Send to chat**; then press send in the chat.
4. **Design tools** has **Code** (edit the source, **Save revision**) and
   **Export > Download HTML** for hand-off.

To hand a design to an agent, open the attachment menu in the agent composer and
choose **Design**. It lists the designs of the composer's workspace; the selected
design is attached as text with its id, revision and current HTML (designs over
64 KiB are attached by reference). Each attachment carries a `amble-design://`
reference, which identifies the artifact and is not a link anyone can open. The
search runs as an ordinary plugin RPC, so it has the same owner authorization as
the panel, and the project always comes from the host's workspace record.

A design system kit becomes attachable this way after **Save as design**. The System
panel's **Copy reference** and **Use in this workspace** actions are the kit
equivalents when you do not want a new design.

**Import markup** accepts work from another design tool. Use it for
`<artifact>` blocks, or for a bare HTML document, then keep editing in Amble.
Titles come from the block's `title` or `identifier`; deck, one-pager and UI-kit
kinds are inferred from those words.

## Agent tools

| Method                                                   | Purpose                                                                                                                                            |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_design_guide`                                       | Authoring rules, formats and the revision workflow.                                                                                                |
| `list_design_artifacts`                                  | Snapshot revision, artifact metadata, undo/redo availability.                                                                                      |
| `read_design_artifact`                                   | One artifact's stored HTML and metadata.                                                                                                           |
| `create_design_artifact`                                 | Create one artifact from complete HTML.                                                                                                            |
| `update_design_artifact`                                 | Replace one artifact's HTML with a complete document.                                                                                              |
| `rename_design_artifact`                                 | Change the display title.                                                                                                                          |
| `delete_design_artifact`                                 | Remove an artifact.                                                                                                                                |
| `undo_design_edit` / `redo_design_edit`                  | Step through the shared history.                                                                                                                   |
| `import_design_markup`                                   | Import `<artifact>` blocks or one HTML document.                                                                                                   |
| `list_design_presets`                                    | List bundled systems, skills and templates (or `craft` / `scaffold` with `kind`); optional `query`, `category`, and `limit` with `cursor` to page. |
| `get_design_preset`                                      | Read one preset, or one named file from it.                                                                                                        |
| `list_design_revisions` / `read_design_revision`         | Stored revisions of one design (time, size, origin, current) and one revision's HTML.                                                              |
| `restore_design_revision`                                | Copy an older revision forward as a new one (with expectedRevision).                                                                               |
| `duplicate_design_artifact` / `reorder_design_artifacts` | Copy a design; set the gallery order.                                                                                                              |
| `get_design_slide_notes` / `set_design_slide_notes`      | Slides and speaker notes of a deck; set one slide's notes.                                                                                         |
| `get_workspace_design_system`                            | Read the workspace DESIGN.md baton.                                                                                                                |
| `set_workspace_design_system`                            | Store it (with expectedRevision).                                                                                                                  |
| `validate_design_md`                                     | Structured findings for DESIGN.md text or the stored file.                                                                                         |
| `extract_design_tokens`                                  | Normalise CSS, Tailwind or DTCG token text for DESIGN.md.                                                                                          |

Every mutation takes `expectedRevision` from the last snapshot or state call. A
conflict means the panel changed the project; read it again before retrying.

## Storage and limits

Artifacts live under the plugin's own host data directory, scoped by project and
workspace. They are not written into project files and are retained when the
plugin is disabled or removed.

- 120 artifacts per workspace.
- 2 MiB per document.
- 40 retained revisions per artifact.
- 30 shared history steps.

Removing an artifact keeps its stored revisions so undo can restore it.

The bundled presets are read-only package data, not project files. Each preset
is one JSON file under `presets/<kind>/`, read only when asked for;
`presets/index.json` holds the metadata the lists use. The host reports the
add-on's install directory so the server can find them. On an older host set
`LYRE_DESIGN_PRESETS_DIRECTORY` to the `presets` folder.
`scripts/import-open-design-presets.mjs` regenerates them from pinned
source checkouts.

## Security

The preview frame uses `sandbox="allow-scripts"` with no same-origin grant, so a
design cannot read the Amble app, its storage or your session. Designs may load
remote images and fonts; the package makes no network request of its own. The optional PNG and PDF
export starts a local browser that runs the design's scripts with no network access (see stream D below).

Panel source editing and agent tools are ordinary plugin RPC under the existing
host permission boundary. Neither the panel nor the agent gains filesystem or
project access from this add-on.

## Status

Not released. CI installs it from Git into the released desktop app on Linux, Windows and macOS.
In that app, scripts inside design previews are blocked (see [INSTALL.md](INSTALL.md)).

## Attribution

The panel, store, history, templates, preset wrapper and icon are original Amble
code.

Two parts include MIT-licensed work
(MIT, Copyright (c) 2026 OpenCoworkAI Contributors):

- `shared/artifact-markup.ts` ports its streaming `<artifact>` parser.
- `shared/guide.ts` adapts its design prompt sections for Amble's tool workflow.

The MIT text is in `LICENSE-open-codesign`; provenance is in
`NOTICE.md`. No upstream images, exporters or app shell are included.

The bundled presets are Apache-2.0 material by the OpenDesign contributors,
plus MIT-licensed scaffolds,
component snippets, method skills and brand references from Open CoDesign
(see `NOTICE.md`). 152 design systems (every text file, including
previews, kits and translations), 27 skills with verified licences, 108
templates (text up to 150 KiB each) and 13 craft rulebooks are copied into
`presets/`. A further 37 templates are retained from the former MIT-licensed
Amble Marketplace listings; the Marketplace importer has been removed, and
`import-open-design-presets.mjs` still rebuilds `presets/template`. Skills and templates that ship their own MIT `LICENSE` keep it
inside the preset. Provenance, skipped items and reasons are in
`presets/provenance.json`; the licences are in `LICENSE-open-design`,
`LICENSE-open-design-sources` and `NOTICE.md`, which also lists the open legal
questions.

## Code layout

The panel is split into modules, each with one job. Streams that add features
extend registries instead of editing these modules; see `PARALLEL-WORK.md`.

| Path                       | Responsibility                                                       |
| -------------------------- | -------------------------------------------------------------------- |
| `client/panel.tsx`         | Workspace panel entry; resolves the project and hosts the interface. |
| `client/design-screen.tsx` | Sidebar screen: workspace picker around the same interface.          |
| `client/codesign/`         | Mounts the built interface and answers it with Amble's operations.   |
| `client/chat/`             | Puts requests in the workspace chat box.                             |
| `client/studio/`           | The design tools view and its stage.                                 |
| `client/state/`            | Queries, refresh loop, drafts, session (viewport, zoom), actions.    |
| `client/create/`           | New design dialog, preset pickers, markup import, create plan.       |
| `client/preview/`          | Preview frame, stage sizing, viewport and zoom model.                |
| `client/source/`           | Code view.                                                           |
| `client/inspector/`        | Rename, delete and stored metadata.                                  |
| `client/toolbar/`          | Toolbar and its action registry.                                     |
| `client/panels/`           | Side panel host and registry.                                        |
| `client/export/`           | Export menu, format registry, formats, capability probe, print.      |
| `client/system/`           | System side panel: brand card, tokens, kits, locales, baton.         |
| `server/export/`           | Local-browser discovery and PNG/PDF rendering.                       |
| `server/system/`           | Workspace DESIGN.md store.                                           |
| `client/i18n.ts`           | `t()` and the English strings; `client/locales/` holds other tables. |
| `shared/actions.ts`        | Aggregates `shared/actions/<feature>.ts` RPC contracts.              |
| `shared/kit-export.ts`     | Kit file selection, README and ZIP for the System panel and kit tab. |
| `server/actions.ts`        | Aggregates `server/actions/<feature>.ts` RPC handlers.               |
| `server/presets/`          | Lazy file-backed `DesignPresetStore` over `presets/`.                |

## Comment mode and tweaks (stream B)

**Bridge spike.** The preview iframe is sandboxed with `allow-scripts` only, so it has an opaque
origin and the panel cannot read its document; it can only `postMessage` to the frame and receive
messages from it. The only safe route is a script that runs inside the frame. The preview srcdoc
now starts with a small runtime (`client/comments/overlay-runtime.ts`) injected at the top of
`<head>` by `previewDocumentWithBridge` in `client/frames.ts`, and `useDomFrame` registers each
interactive frame with the hub in `client/comments/bridge.ts`. Findings:

- `DomFrame.contentWindow` is the real iframe window once the frame is attached. It is read lazily,
  used for `postMessage(message, "*")` (the target origin of a sandboxed frame is the opaque
  `"null"`, so `"*"` is the only value that delivers) and for identifying senders.
- The panel accepts a message only when `event.source === frame.contentWindow`, `event.origin ===
"null"`, the envelope carries the frame's 128-bit nonce and the type is one of five known
  messages; every field is length-bounded and type-checked (`bridge-protocol.ts`). The frame accepts
  a message only from `window.parent` with the same nonce. Each frame has its own nonce.
- The nonce is embedded in the injected script, which removes its own element and captures
  `postMessage` before any design script runs. The design's own script lives in the same frame, so
  the panel still treats everything the frame sends as untrusted data and never renders it as HTML.
- Thumbnails keep an empty sandbox and never receive the runtime. The preview sandbox is unchanged.
- Pins, the hover outline and the pick are drawn in a shadow root owned by the runtime, so the
  design's styles and queries do not see them and its own styles are not modified.

**Comments.** Toolbar `Comment` toggles comment mode and opens the `comments` panel. A click picks
an element (CSS path, tag, text snippet, click position) and the panel saves a comment with
`add_design_comment`. Files live in `<data>/<project>/<workspace>/comments/<design>.json` (atomic
writes, 200 comments of 2000 characters at most, strict validation, never project files). Mutations
take the comments revision from the last list as `expectedRevision`. Agents see
`list_design_comments`, `resolve_design_comment` and `add_design_comment`; edit and delete are
panel-only. The host SDK can start an agent, but only with a provider the panel does not know, so
there is no Send to agent button; `Copy comment brief` copies the open comments and the tool names.

**Tweaks.** A design declares values in `/*EDITMODE-BEGIN*/{...}/*EDITMODE-END*/` (optional
`TWEAK-SCHEMA` block for ranges, enums and labels; see `shared/tweaks.ts` and the Tweaks section of
`get_design_guide`). The `tweaks` panel shows controls, applies edits live (sets `--tweak-<kebab>`
custom properties and fires a `amble-tweaks` event in the frame) and `Save as revision` calls
`patch_design_tweaks`, which rewrites only the marker JSON through the normal update path, so it is
a revision in the shared undo history. `read_design_tweaks` is agent-visible.

## Exports, system page and DESIGN.md baton (stream D)

### Export formats

| Menu entry                           | Where it runs | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Export to Amble                      | client        | Copies an agent prompt (`shared/amble-export-prompt.ts`) naming the design's project, workspace and artifact ids. The agent reads it with `read_design_artifact` and builds it into the project in the project's own framework; the prompt holds no HTML, so it stays short and picks up later edits. Needs only the clipboard, so every client lists it. The host SDK cannot start an agent with the person's provider, so the person pastes it. |
| Download HTML | host computer | One file that runs on its own: the design's files are written into it and a JSX source is wrapped with its runtime (upstream's standalone document). Built from the source on screen. |
| Download Markdown                    | client        | `shared/html-to-markdown.ts`: headings, text, lists, links, tables, code, quotes. A text outline, not a visual copy; data: images become `*[image: alt]*`. Decks put `---` between slides.                                                                                                                                                                                                                                                        |
| Download ZIP | host computer | `index.html`, the design's own files at their paths, `DESIGN.md` (the design's, else the workspace's), `source/`, `manifest.json`, `data:` assets moved to `assets/`, and `README.txt`. Remote images, fonts and scripts stay linked; the archive makes no request. |
| Print or save as PDF                 | client        | Loads the design in an off-screen frame (`sandbox="allow-scripts allow-modals"`, no same-origin) and calls `print()`: the browser shows its own print dialog and the person chooses Save as PDF. It is not a silent export.                                                                                                                                                                                                                       |
| Download PNG / PDF file / PowerPoint | host computer | Only listed when the host has a Chromium-family browser (see the spike below).                                                                                                                                                                                                                                                                                                                                                                    |

Agents get the same HTML, ZIP, PDF, PNG, PowerPoint and Markdown exports from the `export_design_file`
tool. It returns the path of the file kept under the plugin data directory, not its bytes, and writes
nothing into the project.

Every format but Export to Amble is hidden unless the client has a DOM (native phone clients list nothing). Server
formats are also hidden until `get_export_capabilities` reports a browser. Download PowerPoint (one picture per slide) follows the same rule.

### Feasibility spike: server-rendered PNG, PDF and PPTX

The two sources disagree only on the surface. `docs/plugins.md` says plugins are "trusted,
unsandboxed code" that run with the daemon user's access; `docs/implementation/amble-design-addon-20261101.md`
says the exporters "cannot be installed or launched" by a plugin subprocess. Reading
`app/packages/server/src/server/plugins/runtime.ts` settles it: the plugin server is a plain
`child_process.fork` of Node with the daemon's environment, no permission model and a 30 second
request timeout (`REQUEST_TIMEOUT_MS`). It can spawn processes and write files. What it cannot do is install a dependency tree or bundle a Chrome. The
earlier verdict is right about those exporters (they depend on `@open-codesign/runtime`,
a browser driver package and pptxgenjs) and wrong as a statement about what a plugin may spawn.

The first version ran the browser from the command line with scripts blocked and captured only the
first screen. Exports now run the design's scripts and use upstream's own PNG and PDF exporters, driven
over a DevTools pipe by the same isolated browser as the design checks (`server/checks/browser.ts`): no
network at all (including loopback), a throwaway profile, the Chrome sandbox on, downloads refused.
The design's files are written into the page first, so nothing is read from disk. **Remote images, styles
and fonts therefore do not appear in PNG, PDF or PowerPoint files**; keep them beside the design.

- PNG is the whole page at twice the stage width's scale, with a one-slide-at-a-time deck stacked in order.
- PDF keeps the design's print CSS, and a deck gets one page per slide.

Implemented in `server/export/`: discovery (`LYRE_DESIGN_BROWSER` first, then the standard Chrome, Edge,
Chromium and Brave locations, or `PATH` on Linux), one render at a time, a 22 second deadline that kills
the browser, a 16 MiB output cap for PNG and PDF, scratch folder removed afterwards, the kept copy under
`<dataDirectory>/exports` (newest 20, none older than two days), never project files. The panel-only RPCs
`get_export_capabilities` and `export_design { artifactId, format: "png" | "pdf", viewport? }` read the
saved revision (no `expectedRevision`; unsaved edits are not rendered) and re-check the workspace scope.
`export_design_document { artifactId, format: "html" | "zip", source? }` builds the HTML and ZIP files and
needs no browser.
Error codes: `LYRE_DESIGN_EXPORT_NO_BROWSER`, `_BROWSER_FAILED`, `_TIMEOUT`, `_FAILED`, `_TOO_LARGE`.
Limits: a page that opens a dialog such as `alert()` while loading times out; running as root on Linux
fails because `--no-sandbox` is deliberately not passed. A real-browser smoke test exists but is off by
default: `LYRE_DESIGN_BROWSER_TESTS=1 npx vitest run server/export/export.test.ts`.

PPTX is picture-per-slide. `export_design_pptx` (panel only) renders each slide of a saved deck through the
same isolated browser (`deckSlideDocument(..., "isolate")` at the deck's canvas size), the slide elements of a
rendered JSX deck, or the first screen as one slide when no slides are detected, and `shared/pptx.ts` packages the PNGs with the ZIP writer. No dependency is
added. Slides are not editable shapes, fonts are not embedded and speaker notes are not written; the result is
capped at 24 MiB.

### Accessibility check

`check_design_accessibility` (agent tool) and the **Accessibility** side panel run `shared/a11y.ts`, a static
check of the source: image alt text, link, button and field names, `lang`, title, heading order, duplicate ids,
zoom-blocking viewports and text contrast resolved from `<style>` rules with a single simple selector, inline
styles, `var()` and inheritance. It cannot see rendered layout, focus order, media queries, scripts or image
contents, and always returns a `limits` statement. It does not include axe-core, so no MPL-2.0 code ships.
Colour-blindness previews and turning a finding into a comment are not built.

### System page

The `system` side panel (toolbar button **System**) reads systems only through `list_design_presets`
and `get_design_preset`. For the selected system it shows the brand card (name, summary, licence and
source line); colour, type, radius and spacing tokens parsed from `tokens.css` (falling back to
`design-tokens.json`) with a light and dark switch when the file has dark values; the kit
(`system/kit.html`, `system/kit.dark.html`); preview pages from the manifest or `preview/*.html`;
`system/artifacts/*.html` samples; a language picker for `DESIGN-<locale>.md`; and **Use this system for a
new design** (the normal create flow). Frames use an empty sandbox: no script runs and they take no
input. A system with only `DESIGN.md` shows empty states for the missing parts. Opening a design built
with a system selects that system.

### Workspace DESIGN.md baton, validator and token extraction

- `get_workspace_design_system` and `set_workspace_design_system` keep one DESIGN.md per workspace in
  `<data>/<project>/<workspace>/system/` (plugin data, never project files). `set` takes
  `expectedRevision` (0 when none), rejects content with validation errors
  (`LYRE_DESIGN_MD_INVALID`), and an empty string clears it. Up to 200,000 characters.
- `validate_design_md` returns `{ ok, findings[{severity, code, path, line?, message}], summary }`. It is
  re-derived from the design-system package guide (at least seven substantive H2 sections, topic coverage,
  copyable colour values) and the YAML frontmatter layout used by Google's DESIGN.md spec and Open
  CoDesign (`name`, `colors`, `typography`, `rounded`, `spacing`, `components`). It also rejects
  script, iframe and `javascript:` content, because agents read the file as instructions. Run against
  the 151 bundled DESIGN.md files, none produced an error (string font weights are a
  warning).
- `extract_design_tokens { source, format? }` turns CSS custom properties (including Tailwind v4
  `@theme`), a Tailwind config object literal or DTCG JSON into colours, type, spacing, radii and
  shadows, with ready-to-merge `designMdFrontmatter`. The config is parsed, never evaluated; computed
  values become warnings. No URL is fetched. Input is capped at 512,000 characters and 2,000 tokens.

Original Amble code throughout; nothing is ported for these features, so
NOTICE.md is unchanged. The validator's rules follow their public conventions only.

### Revisions, order and deck mode

- **Revisions.** The store keeps the newest 40 revisions of each design (and the 30-step shared undo).
  The **Revisions** side panel lists them (time, size, origin: created, edited, restored from rN,
  imported, duplicated; who made an edit is not recorded because the host does not tell the
  plugin whether the panel or an agent called). Preview shows an earlier revision in the stage,
  read-only. Diff is a line diff (own Myers implementation in `shared/line-diff.ts`, bounded: past
  an edit distance of 1,000 or 40,000 lines it shows one removed and one added block) against the current
  revision or any other. Restore adds a new revision; nothing is deleted and Undo steps back over it.
  Origins live in `artifacts/<id>/revisions.json` beside the revision files; a missing or damaged
  file falls back to the files' own timestamps.
- **Duplicate and order.** Duplicate is on the design's menu in the interface. Order is an optional
  `order` number on each artifact, set by agents with `reorder_design_artifacts`.
- **Deck convention** (`shared/deck.ts`). For designs of kind `deck`, slides are the outermost elements
  with class `slide`, `deck-slide`, `ppt-slide` or `slide-frame`; else top-level `<section>`s; else
  elements with `data-screen-label`. Speaker notes come from `data-notes` on the slide, an
  `<aside class="notes">` (or `.notes`, `.speaker-notes`) inside it, or entry N of
  `<script type="application/json" id="speaker-notes">`. `<deck-stage width height>` sets
  the canvas (default 1280x720).
- **No script bridge for slides.** The stage and presenter show the deck's own HTML with every other slide
  hidden by an injected style (`data-amble-slide` markers and the usual `active` classes on the shown one);
  moving slides only swaps the frame's `srcdoc`. Rail thumbnails carry just their slide and run in an
  empty sandbox. The frame ignores pointer input so keyboard focus stays with the studio.
- **Presenter.** Full-viewport layer (browser fullscreen when allowed), arrows/Space/Page keys, Home/End,
  `N` notes, `F` fullscreen, `Esc` leaves. `set_design_slide_notes` writes to the notes source the slide
  already uses, or a new `data-notes` attribute, checks that the result reads back exactly, and otherwise
  fails with `LYRE_DESIGN_NOTES_UNSAFE`.

## Files, design systems and checks

- **Files beside a design.** A design keeps its page (`index.html`, revisioned) and supporting files
  such as `DESIGN.md`, data and images. They are listed under Files, written into the preview, and
  readable and writable by your agents. Demo packs add their input files to a new design.
- **Development server preview.** A design can show a server running on the computer that runs Amble
  instead of its own page. That address only loads where the browser can reach it, so not from
  another device.
- **Design systems.** Create, import, copy, edit (with your agent), check, rename, delete and export
  your own systems, and start a design from one.
- **Designs as project files.** Save a design into a folder of your project, edit the files with
  anything, and load them back. A folder holding other files is never overwritten.
- **Project design system.** Colours, fonts and spacing are read from the project's own style and
  theme files, when you link them on the Settings screen or ask an agent to.
- **Questions and memory.** An agent can show you a short questionnaire in the Design screen, and
  keeps notes about the project and your taste that you can read, edit and clear.
- **Research.** Agents keep the sources they read and the evidence drawn from them, link evidence to
  slides and write `sources.md`. Searching the web uses the agent's own tools.
- **Your own skills and snippets.** Files in `design-presets/<kind>/` of a project join the bundled
  catalogue there, and replace a bundled entry with the same id.
- **Element editing** changes the page's source directly, with undo and redo.
- **Editable PowerPoint** and the rendered checks use Chrome or Edge on the computer that runs Amble, or the headless Chromium that Amble 0.2.10 or newer downloads with the add-on.

## The interface build

The screens in `client/codesign/generated/` and the server logic in `server/codesign/generated/` are
built from Open CoDesign (MIT) and are not committed.
CI builds them from the commit in `tools/codesign-ui/upstream.json` before packaging.
To run the add-on from a checkout, build them once:

```
cd tools/codesign-ui && npm install --ignore-scripts
cd ../.. && node tools/codesign-ui/build.mjs --upstream <checkout of that commit> --esbuild <esbuild main.js>
```
