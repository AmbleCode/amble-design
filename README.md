# Amble Design

Amble Design turns a brief into an editable HTML design inside Amble. You and your Amble agents
work on the same designs: you edit in a workspace panel, agents edit through Amble's extension
tools, and both kinds of change land in one shared revision history, so Undo works for both.

Amble Design ships with the Amble desktop app. This repository holds its source, so you can read
it, build it and contribute to it.

![Amble Design gallery with sample landing page, deck and UI-kit designs](assets/demo/panel.png)

_The real Design panel, showing sample designs in a browser test fixture._

## What it does

- **Brief to design.** Start from a template or ask an agent. Each design is one self-contained
  HTML document.
- **Gallery and studio.** Designs open on a thumbnail gallery. An open design has Preview and
  Code views, desktop, tablet and phone viewports, zoom, full screen and Save revision.
- **Shared history.** Panel edits, agent edits, renames, deletions and restores are recorded in
  order. Earlier revisions can be read and restored.
- **Review and refine.** Comments pinned to elements, tweak controls declared by the design,
  variants compared side by side, and a static accessibility check.
- **Design systems and references.** 152 design systems, 13 craft rulebooks, 145 templates,
  27 design skills and 34 scaffolds and device frames ship as read-only presets.
- **Export.** HTML, Markdown, a ZIP with assets and design tokens (CSS, Tailwind v4 or DTCG
  JSON). PNG and PDF export uses Chrome, Edge, Chromium or Brave when the computer has one.

[docs/FEATURES.md](docs/FEATURES.md) describes every feature in detail.

## Upstream projects

Amble Design builds on these projects. Their licences and notices are kept in this repository;
see [NOTICE](NOTICE) and [NOTICE.md](NOTICE.md).

| Project | Licence | What Amble uses | Pinned revision |
| --- | --- | --- | --- |
| [Open CoDesign](https://github.com/OpenCoworkAI/open-codesign) | MIT | Streaming artifact parser, design guidance, interface geometry, scaffolds and device frames | [`e3235d46`](https://github.com/OpenCoworkAI/open-codesign/tree/e3235d46ca1b8c4766dcf717de3ae4a39d7d27de) (presets imported at [`5daa34e6`](https://github.com/OpenCoworkAI/open-codesign/tree/5daa34e6c07103f45a40201a4ffefb5c3855562b)) |
| [OpenDesign](https://github.com/nexu-io/open-design) | Apache-2.0 | Design systems, craft rulebooks, templates and skills | [`5fdcc3db`](https://github.com/nexu-io/open-design/tree/5fdcc3db1e31bd4fa70f673041b78e87977507c3) (presets imported at [`12d970ea`](https://github.com/nexu-io/open-design/tree/12d970eacc8971150e3c76470d2a9afe16dc2ed1)) |
| [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md), [bergside/awesome-design-skills](https://github.com/bergside/awesome-design-skills) | MIT | Origin of many OpenDesign design systems | carried through OpenDesign |
| Start Bootstrap, frontend-mini-challenges, 50projects50days, kanban-board, Play Bootstrap | MIT | 37 starter templates converted from Amble Marketplace listings | listed in [presets/provenance.json](presets/provenance.json) |

## How Amble changes it

Amble Design is not a copy of an upstream application. Amble kept the upstream parser, guidance,
layout geometry and reference material, and built the rest so that the design surface works
natively inside Amble.

### Tool calls for Amble agents

Every agent in a workspace can discover the design tools with `list_extensions` and run them with
`call_extension`. No separate AI editor, chat or MCP server entry is needed: your Amble agents
provide the AI, and the tools run under the same owner permissions as the rest of the workspace.
Each operation declares its input and output schema, and writes check an expected revision, so an
agent cannot overwrite a change it has not seen.

| Operation | What it does |
| --- | --- |
| `get_design_guide` | Read the Amble Design guide |
| `list_design_artifacts` | List design artifacts |
| `read_design_artifact` | Read a design artifact |
| `create_design_artifact` | Create a design artifact |
| `update_design_artifact` | Update a design artifact |
| `patch_design_elements` | Edit elements of a design in place |
| `rename_design_artifact` | Rename a design artifact |
| `delete_design_artifact` | Delete a design artifact |
| `duplicate_design_artifact` | Duplicate a design artifact |
| `reorder_design_artifacts` | Reorder design artifacts |
| `undo_design_edit` | Undo the last design change |
| `redo_design_edit` | Redo the next design change |
| `list_design_revisions` | List design revisions |
| `read_design_revision` | Read a design revision |
| `restore_design_revision` | Restore a design revision |
| `import_design_markup` | Import artifact markup |
| `list_design_presets` | List design presets |
| `get_design_preset` | Read a design preset |
| `add_design_comment` | Add a design comment |
| `list_design_comments` | List design comments |
| `resolve_design_comment` | Resolve a design comment |
| `read_design_tweaks` | Read a design's tweaks |
| `get_design_slide_notes` | Read deck slides and speaker notes |
| `set_design_slide_notes` | Set a slide's speaker notes |
| `get_workspace_design_system` | Read the workspace DESIGN.md |
| `set_workspace_design_system` | Set the workspace DESIGN.md |
| `validate_design_md` | Validate a DESIGN.md |
| `extract_design_tokens` | Extract design tokens |
| `export_design_tokens` | Export design tokens |
| `create_design_variant` | Create a design variant |
| `adopt_design_variant` | Use a variant as the original |
| `check_design_accessibility` | Check design accessibility |

The operations are declared in [`shared/actions/`](shared/actions) and handled in
[`server/actions/`](server/actions).

### Amble design system and theming

The interface is written in React Native primitives and takes its colours from the Amble host
theme, so it follows light and dark mode and the rest of the app. Open CoDesign's radius,
control-size and tab-text scales were re-expressed as Amble tokens in `client/ui/tokens.ts`. No
upstream logo, wordmark, font or brand colour is included.

### Native panel integration

- A **Design** item in the Amble sidebar opens a full-screen studio with a workspace picker.
- An **Amble Design** workspace panel can be docked beside the conversation or in the Explorer.
- **Open Amble Design** is available from Command Center.
- A design can be attached to an agent message from the composer.
- Designs are stored per project and workspace in the add-on's data directory on the host
  computer, not in your project files.
- The live preview runs in a sandboxed frame that cannot read Amble, its storage or your
  session.

### Files adapted from upstream

Everything not listed here is original Amble code.

| File | Adapted from (Open CoDesign unless noted) |
| --- | --- |
| `shared/artifact-markup.ts` | `packages/artifacts/src/parser.ts`, kept unchanged apart from a wrapper and header so upstream fixes can be re-applied |
| `shared/guide.ts` | `packages/core/src/prompts/sections/`, edited for stored HTML artifacts |
| `client/ui/tokens.ts`, `client/ui/styles.ts` | `packages/ui/src/tokens.css`, `Button`, `CanvasTabBar` |
| `client/studio/header.tsx`, `client/studio/tab-strip.tsx` | `TopBar`, `CanvasTabBar` |
| `client/studio/toast.tsx` | `Toast` placement and dismissal |
| `client/gallery/hub.tsx`, `client/gallery/gallery.tsx` | `HubView` tab arrangement |
| `client/gallery/design-card.tsx`, `client/gallery/new-design-tile.tsx` | Hub card and new-design tile |
| `client/ui/controls.tsx` | `PreviewToolbar` control style |
| `client/tweaks/tweaks-panel.tsx` | `TweakPanel` rows |
| `client/comments/comments-panel.tsx` | `InlineCommentComposer` card |
| `client/source/source-editor.tsx` | `CanvasTabBar` file tabs |
| `presets/**` | OpenDesign and Open CoDesign material, imported by `scripts/import-open-design-presets.mjs`. Each preset's `modification` field and [presets/provenance.json](presets/provenance.json) record any change |

[docs/open-codesign-ui-port.md](docs/open-codesign-ui-port.md) records the interface port in
detail.

## Install

Amble Design is bundled with the Amble desktop app. It is listed under **Settings > Plugins**;
enable it there if it is off, then open **Design** from the sidebar. Plugins run trusted code with the host user's access, so
review the source before you enable one.

To run a build from this repository instead, place the folder on the computer that runs the
Amble host and install it from **Settings > Plugins** by entering the folder path.
[INSTALL.md](INSTALL.md) covers older Amble releases and uninstalling.

Requirements are in [`amble-plugin.json`](amble-plugin.json). The live preview needs Amble
desktop or a browser; phones show an availability state.

## Build and test

The add-on imports the Amble plugin SDK (`@amble/plugin`), which is developed in the Amble
repository and is not yet published to npm. Check this repository out at
`app/extensions/amble-design` inside an Amble checkout, install that workspace's dependencies,
then run:

```bash
npx tsc --noEmit -p tsconfig.json   # type check
npx vitest run                      # unit tests
```

The host loads the TypeScript sources directly; there is no separate build step. To refresh the
presets from upstream, run
`node scripts/import-open-design-presets.mjs --source <open-design checkout> --codesign <open-codesign checkout>`
at the pinned commits and review the provenance diff.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues privately as described in
[SECURITY.md](SECURITY.md).

## Licence

Amble's code in this repository is released under the [MIT License](LICENSE). Material from
upstream projects keeps its own licence: Open CoDesign (MIT, [LICENSE-open-codesign](LICENSE-open-codesign)),
OpenDesign (Apache-2.0, [LICENSE-open-design](LICENSE-open-design)), the design-system sources
([LICENSE-open-design-sources](LICENSE-open-design-sources)) and the licence files kept inside
individual presets. [NOTICE](NOTICE) summarises them and [NOTICE.md](NOTICE.md) gives the full
detail.
