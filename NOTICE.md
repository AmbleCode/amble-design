# Notice

Amble Design is an Amble add-on downloaded on demand from Settings > Plugins. It can be
disabled or removed, and Amble works unchanged without it.

## Original code

The panel, artifact store, revision history, agent tools, starter templates and
icon are original Amble code.

## Adapted from Open CoDesign (MIT)

Two files adapt material from
[Open CoDesign](https://github.com/OpenCoworkAI/open-codesign), Copyright (c)
2026 OpenCoworkAI Contributors, licensed under the MIT License. The full
upstream licence text is in `LICENSE-open-codesign` beside this file.

- `shared/artifact-markup.ts` is a port of
  `packages/artifacts/src/parser.ts`. The streaming parser algorithm, event
  shapes and edge-case handling are upstream. Amble keeps them unchanged so
  upstream fixes can be re-applied; additions are the `parseArtifactMarkup`
  convenience wrapper and the file header.
- `shared/guide.ts` adapts the design guidance from
  `packages/core/src/prompts/sections/`: identity, workflow, output rules,
  design methodology, pre-flight, anti-slop digest, brand acquisition,
  multi-screen consistency and safety. The text is edited for Amble Design: the
  upstream `done()`, `skill()`, scaffold, `DESIGN.md`, tweak-control and
  JSX-host-runtime rules do not exist here, so those parts are removed or
  restated for stored HTML artifacts.

UI geometry adapted from Open CoDesign (same copyright and MIT licence): the
radius, control-size and tab-text scales from `packages/ui/src/tokens.css`, the button styling of
`Button` and the 56px top-bar layout of `TopBar`, re-expressed in `client/ui/tokens.ts`,
`client/ui/styles.ts` and `client/studio/header.tsx`; the toast placement and 4-second dismissal of
`Toast` in `client/studio/toast.tsx`; and the preview-toolbar control style (`PreviewToolbar`), tweak
rows (`TweakPanel`), comment composer card (`InlineCommentComposer`) and file-tab strip
(`CanvasTabBar`) in `client/ui/controls.tsx`, `client/tweaks/tweaks-panel.tsx`,
`client/comments/comments-panel.tsx` and `client/source/source-editor.tsx`.
No upstream component code, logo, wordmark, font or brand colour is
included, and no upstream package was added as a dependency.

No upstream images, exporters, provider adapters or application shell are
included. The bundled scaffolds are listed in the presets section below.

## Tests adapted from Open CoDesign (MIT)

Test code in this repository is adapted from Open CoDesign (same copyright and MIT
licence as above; full text in `LICENSE-open-codesign`) at commit
`88aaf2aac5741b3b2da0d27fce79a6baa46dde15`. Each adapted file names the upstream
file it came from and carries the licence in a header comment, and `docs/test-inheritance.md`
records what was inherited, what changed and what was left out. The adapted files
are `shared/*.upstream.test.ts` (from `packages/artifacts`, `packages/shared`,
`packages/core/src/brand` and `packages/exporters`) and the four fixtures in
`test-fixtures/open-codesign/`. Tests and fixtures are outside the
published package (not in `package.json` `files`) and test only code that Amble wrote or
re-derived; no upstream test runs against upstream code here.

## Adapted from Design Canvas (MIT)

`client/open.ts` follows how [Design Canvas](https://github.com/961853266hyt/paseo-plugins)
0.6.0 (`plugins/design-canvas`, commit `f77cb9b`) places a design beside an agent's chat. The
ideas for the **Send all comments** button and the chat slash command also come from that
plugin; their code here is Amble's own. Its copyright and permission notice:

```
MIT License

Copyright (c) 2026 961853266hyt

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Bundled presets (OpenDesign, Open CoDesign and the material they carry)

The `presets/` folder bundles reference material. Each preset is one JSON file
(`presets/<kind>/<id>.json`) that is read only when asked for. `presets/index.json`
lists metadata only. `presets/provenance.json` records every file, digest,
licence, skipped item and the reason. Regenerate everything with
`node scripts/import-open-design-presets.mjs --source <open-design checkout> --codesign <open-codesign checkout>`
at the pinned commits, then derive the recorded digests from the resulting files
with `node scripts/stamp-preset-provenance.mjs` (`--check` fails when they are
stale). The importer, the stamp step, the wrapper JSON, the index and the
provenance file are original Amble work.

### Sources and licences

| Source                                                                                                                                                                                                                                                                                                                           | Pinned commit                                                          | Licence                                                         | Where it applies                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [OpenDesign](https://github.com/nexu-io/open-design) (`nexu-io/open-design`), Copyright the OpenDesign contributors                                                                                                                                                                                                              | `12d970eacc8971150e3c76470d2a9afe16dc2ed1` (imported November 2, 2026) | Apache License 2.0, text in `LICENSE-open-design`               | Design systems, craft rulebooks, templates, and skills without their own licence file |
| [Open CoDesign](https://github.com/OpenCoworkAI/open-codesign) (`OpenCoworkAI/open-codesign`), Copyright (c) 2026 OpenCoworkAI Contributors                                                                                                                                                                                      | `8895609c92847365aae88983b121415430072366`                             | MIT, text in `LICENSE-open-codesign`                            | Scaffolds, snippets, method skills and brand references                               |
| Authors named in individual `LICENSE` files                                                                                                                                                                                                                                                                                      | as pinned for OpenDesign                                               | MIT or Apache-2.0; each file is kept inside its preset          | Bundled skills and templates that ship their own licence                              |
| [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md), [bergside/awesome-design-skills](https://github.com/bergside/awesome-design-skills), [Tom-Opencart/tom-modern-html-style-rule](https://github.com/Tom-Opencart/tom-modern-html-style-rule), [cloudflare/kumo](https://github.com/cloudflare/kumo) | not pinned by Amble                                                    | MIT; texts and copyright lines in `LICENSE-open-design-sources` | The design-system library, as described below                                         |

OpenDesign's README says about 70 of its design systems derive from
`VoltAgent/awesome-design-md` (MIT) and 57 come from
`bergside/awesome-design-skills` (MIT). OpenDesign's manifests do not record
which system came from which source, so Amble cannot attribute systems one by
one. The MIT notices for both projects are therefore carried for the whole
design-system library in `LICENSE-open-design-sources`, and the preset index
labels those systems `Apache-2.0` as OpenDesign does. Two systems name their
own origin and are labelled `MIT` in the index: `tom-modern` (from
`Tom-Opencart/tom-modern-html-style-rule`) and `cloudflare-kumo` (an
integration of `cloudflare/kumo`, the `@cloudflare/kumo` package).

Open CoDesign ships a `NOTICE` file. Its text, from the pinned release, is:

```text
open-codesign
Copyright 2026 OpenCoworkAI Contributors

This product includes software developed by:
- The pi-ai project (https://github.com/badlogic/pi-mono) — MIT License
- The Electron project (https://www.electronjs.org/) — MIT License
- The pptxgenjs project (https://github.com/gitbrent/PptxGenJS) — MIT License
- The dom-to-pptx project (https://github.com/atharva9167j/dom-to-pptx) — MIT License
- The esbuild project (https://github.com/evanw/esbuild) — MIT License

Full third-party license texts are bundled in the application under
`resources/THIRD_PARTY_LICENSES.txt` at build time.
```

That list and path describe upstream's own application. What this add-on bundles
is listed below. No `NOTICE` file was found at the root of the other source
repositories.

### What is bundled

- Design systems: all 152 from OpenDesign (`claude`, `linear-app`, `stripe`, `vercel`, `notion`
  and `shadcn` shipped before). Every upstream text file is included:
  `DESIGN.md`, `USAGE.md`, `tokens.css`, `design-tokens.json`, `manifest.json`,
  component and system kits including the dark kit, preview pages, sample
  artifacts, source evidence and localized `DESIGN-<locale>.md` files.
- Craft rulebooks: the 13 Markdown files of OpenDesign's `craft/` folder
  (`kind: craft`).
- Templates: 108 of 115 from OpenDesign. A template is kept when its text files
  total 150 KiB or less, and every text file is kept. The 71 that shipped
  before are unchanged. 37 more come from the Amble Marketplace, described in
  the next section, for 145 templates in all.
- Skills: 27 of 169. Bundled are OpenDesign's own `design-review`,
  `design-brief`, `creative-director` and `design-md` (shipped before), the
  Apache-2.0 `frontend-design` skill, and skills that carry their own MIT
  licence naming a copyright holder: `animate` (Emil Kowalski),
  `emil-design-eng` and `review-animations` (Matt Pocock), the eight `gsap-*`
  skills (GreenSock), `huashu-art-motion` (alchaincyf), and `brandkit`,
  `brutalist-skill`, `gpt-tasteskill`, `image-to-code-skill`,
  `minimalist-skill`, `output-skill`, `redesign-skill`, `soft-skill`,
  `taste-skill` and `taste-skill-v1` (Leonxlnx). Each keeps its `LICENSE` file
  inside the preset.
- Open CoDesign, everything under `apps/desktop/resources/templates/` that
  agents load (MIT, `LICENSE-open-codesign`):
  - Scaffolds: the 36 entries of its `scaffolds/manifest.json` (`kind:
    scaffold`), such as `iphone-frame`, `browser-chrome` and `kanban-board`,
    including the five files of `frames/`. The manifest calls them
    "MIT-internal"; they are covered by its MIT licence. The two video
    scaffolds use the frame runtime (`useFrame`, `Sequence`, `spring`) of
    `packages/runtime`, which is built into the add-on.
  - Component snippets: the 12 JSX files of `design-skills/` (`kind: scaffold`,
    category "Component snippets"). Company names in their sample copy are
    upstream's placeholders; no logo, image or font file is included.
  - Method skills: the 18 files of `skills/` (`kind: skill`), each stored as
    `SKILL.md` beside upstream's `LICENSE`. Those written for upstream's agent
    tools carry a short Amble Design note saying which tools stand in here.
  - Brand references: the 25 files of `brand-refs/` (`kind: system`, ids
    `brand-<name>`), added beside the OpenDesign systems of the same name,
    which are unchanged. Each ends with upstream's footer: inspired by the
    brand, tokens from public brand materials, not affiliated with the owner,
    structure based on `VoltAgent/awesome-design-md` (MIT, text in
    `LICENSE-open-design-sources`).
  - Not copied: its `README.md` (maintainer notes about upstream's own app
    data) and the two `manifest.json` files, whose names and descriptions are
    read into the presets.
- Template licences: a template that ships its own `LICENSE` is MIT and keeps
  that file. The 33 bundled ones are `guizang-ppt` (op7418) and 32
  `html-ppt-zhangzara-*` templates (Zara Zhang). The rest fall under the
  repository's Apache-2.0.

### Amble Marketplace templates

The 37 `marketplace-<id>` templates are the Amble Marketplace app and template
listings (`apps/marketing/public/marketplace/catalog-v4.json`, revision
2026101404), converted by the reviewed Amble recipe pipeline on November 5, 2026. `scripts/import-marketplace-templates.mjs` imports the reviewed bundle of
preset documents, verifies the marketplace contract and re-derives provenance;
the conversion itself needs the marketing catalogue and the network and is not
part of this tree. Each is one self-contained HTML document of at most 300,000
characters. Every upstream file and Amble adapter was checked against the sha256
pinned in the desktop app's reviewed recipes before use, and the commits are in
`presets/provenance.json` (`marketplace.sources`). All are MIT; the upstream
copyright and permission notice sits in an HTML comment at the top of each
document and in the preset's `notice` field.

| Upstream                                                                                                                                                                                                                      | Copyright                                   | Listings                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [StartBootstrap](https://github.com/StartBootstrap) themes `startbootstrap-agency`, `-freelancer`, `-creative`, `-resume`, `-clean-blog`, `-business-frontpage`, `-shop-homepage`, `-sb-admin`, `-landing-page`, `-grayscale` | Copyright (c) 2013-2023 Start Bootstrap LLC | `agency-site`, `freelancer-portfolio`, `creative-site`, `resume-site`, `clean-blog`, `business-frontpage`, `shop-homepage`, `admin-dashboard`, `landing-page`, `grayscale-site`                                                                                                              |
| [sadanandpai/frontend-mini-challenges](https://github.com/sadanandpai/frontend-mini-challenges)                                                                                                                               | Copyright (c) 2023 Sadanand Pai             | 16 mini apps: `basic-calculator`, `bill-splitter`, `finance-tracker`, `countdown-timer`, `text-transformer`, `typing-practice`, `tic-tac-toe`, `connect-four`, `memory-pairs`, `color-spotter`, `pixel-art`, `focus-clock`, `date-picker`, `json-builder`, `number-guess`, `phone-formatter` |
| [bradtraversy/50projects50days](https://github.com/bradtraversy/50projects50days)                                                                                                                                             | Copyright (c) 2022 Brad Traversy            | `todo-list`, `drawing-app`, `web-quiz`, `choice-picker`, `water-tracker`, `keyboard-inspector`                                                                                                                                                                                               |
| [dcode-youtube/kanban-board](https://github.com/dcode-youtube/kanban-board)                                                                                                                                                   | Copyright (c) 2021 Domenic                  | `kanban-board`                                                                                                                                                                                                                                                                               |
| [uideck/play-bootstrap](https://github.com/uideck/play-bootstrap)                                                                                                                                                             | Copyright (c) 2023 UIdeck                   | `play-bootstrap`                                                                                                                                                                                                                                                                             |
| AmbleCode `stockroom`, `project-desk`, `daybook`                                                                                                                                                                              | Copyright (c) 2026 Jonathan Bakhit          | the three original Amble apps                                                                                                                                                                                                                                                                |

Third-party code and artwork carried inside some of these documents:

- Bootstrap 5.2.3 (the CDN bundle, MIT, The Bootstrap Authors) is inlined in ten
  templates. Its own licence header stays in the inlined code. Tabler's and
  Bootstrap's licence texts from the three Amble apps' `vendor/` folder are
  copied into those documents' comment.
- SimpleLightbox 2.1.0 (MIT) is inlined in `creative-site`.
- Font Awesome Free 6.3.0 icons (6 templates) are inlined as SVG. The icon
  artwork is licensed CC BY 4.0, Copyright Fonticons, Inc.
  (<https://fontawesome.com/license/free>). Bootstrap Icons (4 templates, MIT,
  The Bootstrap Authors) are inlined the same way.
- `admin-dashboard` uses a small Amble-written stand-in for Chart.js and
  Simple-DataTables (original Amble Design code, MIT) instead of the libraries.

Changes to the upstream files, also recorded in each preset's `modification`
field: the reviewed Amble adapter is applied (small patches plus Amble-written
overlay files such as placeholder SVG images and sample-form scripts); local
stylesheets, scripts, ES modules and images are inlined (images as data URIs);
CDN script tags are removed; large stylesheets are reduced to the rules the
page uses; and small Amble shims keep the page working inside the sandboxed
preview frame (in-memory storage, an in-page confirm, form submit events, a
`crypto.randomUUID` fallback, removal of `autofocus`). Multi-page sites keep
only the main page: `clean-blog`, `admin-dashboard` and `play-bootstrap` link to
their other pages with inert `#` links. Remote web fonts, where a page uses
them, still load from the network and are optional.

### What is not bundled

- Binary assets (images, fonts, audio, video, archives, PDFs). No OpenDesign
  logo, wordmark or other image is shipped, and no remote image is downloaded.
  Remote image URLs that appear in the HTML of a template are references in the
  template's own markup (for example avatars in `github-dashboard`), not files.
- Templates over the size cap: `aster-atelier`, `html-ppt`, `hyperframes`,
  `last30days`, `live-artifact`, `open-design-landing` and `replit-deck`. A file
  over 300,000 characters is never bundled (`aster-atelier/example.html` is
  567,645).
- 142 skills, each listed with its reason in `presets/provenance.json`
  (`skippedSkills`). Skills with no `LICENSE` file are skipped because
  OpenDesign calls the whole directory Apache-2.0 but does not say who wrote
  each skill, so the licence cannot be verified. Skills with a compatible
  licence that need an external binary, hosted service, image-generation tool
  or run-time download (`hatch-pet`, `oil-motion`, `ui-animation`, `web-clone`,
  `stitch-skill`, `imagegen-frontend-mobile`, `imagegen-frontend-web`,
  `web-design-guidelines`, `writing-guidelines`) are skipped. `motion-lab` is
  skipped because its MIT licence names no copyright holder.
- From Open CoDesign's templates folder: only its maintainer `README.md` and
  manifests (listed above).

### Changes to the copied files

The copied files are not modified, except that Windows line endings (CRLF) in a
working copy are normalised to LF, which is how the upstream git blobs store
them, and that in Open CoDesign resources the upstream product name and sample
copy about that product are replaced (`codesign.local` becomes `amble.local`,
for example) and the Amble Design notes described above are added. Each preset file records this in its `modification` field and its
upstream path in `source`. Binary and oversize files are omitted, not edited.
This is the notice Apache License 2.0 section 4(b) asks for where files differ
from the source.

### Trademarks

Brand and product names in the presets (Claude, Linear, Stripe, Vercel, Notion,
shadcn, Apple, Tesla and others) are trademarks of their owners. The system
documents describe publicly visible styling as design references. VoltAgent's
own README says its documents do not claim ownership of any site's visual
identity. Amble bundles them descriptively and claims no affiliation.

### Legal questions that remain open

These are recorded, not resolved. None of them blocks use of the add-on, but an
owner should decide before treating the catalogue as cleared.

1. Per-system attribution. OpenDesign does not say which systems derive from
   `awesome-design-md` or `awesome-design-skills`, so notices are carried
   catalogue-wide rather than per system.
2. Copyright lines (confirmed November 29, 2026). The four lines in
   `LICENSE-open-design-sources` match the root `LICENSE` file of each repository,
   read verbatim: VoltAgent/awesome-design-md at `fcc70284`,
   bergside/awesome-design-skills at `f631a09b`,
   Tom-Opencart/tom-modern-html-style-rule at `d2bcc20f` and cloudflare/kumo at
   `2217abe5`. Which commit OpenDesign took each system from is still unrecorded,
   apart from `cloudflare-kumo`, whose manifest names kumo `0c583257`.
3. Authorship is taken from the files. Skill and template `LICENSE` files name
   holders such as Matt Pocock or Leonxlnx. Amble carries them as written and did
   not verify that the holder is the true author of the work.
4. Apache-2.0 for items without their own licence. The four OpenDesign skills,
   the templates without a `LICENSE`, the craft rulebooks and the 150 curated
   systems are labelled Apache-2.0 only because OpenDesign's README says so for
   the repository. OpenDesign does not record who wrote each item, and an item
   could include third-party text.
5. Brand-derived design systems. Whether a document that records a company's
   public styling needs permission beyond trademark use is untested.
6. The `tom-modern` and `cloudflare-kumo` licences come from the upstream
   repositories named in OpenDesign's manifests, not from files inside the
   bundled presets.
7. Open CoDesign scaffolds say "MIT-internal" in their manifest. Amble treats
   them as MIT under the repository licence.

## Re-derived from Open CoDesign (MIT): comments and tweaks

`client/comments/overlay-runtime.ts`, `shared/tweaks.ts` and `shared/guide-tweaks.ts` re-implement
concepts from Open CoDesign, Copyright (c) 2026 OpenCoworkAI Contributors, MIT (full text in
`LICENSE-open-codesign`): the in-frame overlay that posts a selected element to the host
(`packages/runtime/src/overlay.ts`), the live tweak update message (`tweaks-bridge.ts`) and the
EDITMODE / TWEAK-SCHEMA marker format and kinds (`packages/shared/src/editmode.ts`). The code was
written fresh for stored HTML designs (shadow-root overlay, nonce-authenticated messages, strict
validation); no upstream logo, branding or UI component is included.

## Re-derived from Open CoDesign 0.4.0 (MIT): in-frame editing

`client/comments/overlay-runtime.ts` (selection box-model HUD, floating quick-edit toolbar and
double-click text editor) and the `edit-text` / `edit-style` message validation in
`client/comments/bridge-protocol.ts` re-implement the HTML-preview half of the element editor
released in Open CoDesign 0.4.0 (reviewed at `c9b36cc9`, same MIT text as
`LICENSE-open-codesign`). No upstream file is copied. The frame keeps its shadow-root overlay and
nonce-authenticated messages; it never changes the document itself. Text and style actions travel
to the host as untrusted data, are validated against the existing allow-lists, and are applied
through `shared/direct-edit.ts` and the same revision path as the panel and agent edits. The
JSX/TSX half and the separate per-file inspector rail are not implemented: this add-on stores one
self-contained HTML document per artifact, so they have no source to edit.

## Runtime and dependencies

The package declares no runtime dependency; the built interface bundles the libraries listed in its
`THIRD-PARTY-NOTICES.txt`. Preview, source editing and download use
browser or Electron platform APIs supplied by the viewing Amble client.
`@amble/plugin`, React and React Native are provided by the host and keep
their own licenses. Development tools (TypeScript, Vitest, Zod types) are
listed as devDependencies and are not distributed with the package.

## Icon

`assets/icon.png` is original Amble artwork generated for this package. It
contains no third-party icon, font or image.

## Terms

The original code in this package is licensed under the Apache License 2.0; see
`LICENSE` (Copyright 2026 Amble Contributors). The MIT notice for adapted
Open CoDesign material is in `LICENSE-open-codesign`; it applies to those
adapted portions and to the bundled scaffolds. The MIT notices for material that
OpenDesign bundles from other projects are in `LICENSE-open-design-sources`.

## Upstream review 2026-11-23 (no content change)

OpenDesign `12d970ea..5fdcc3db`: the only change under `design-systems`, `design-templates`, `skills`
and `craft` is `skills/agent-browser/SKILL.md`, which is not a bundled preset; `LICENSE` is unchanged.
Open CoDesign `5daa34e..ceb22745`: `packages/artifacts` (the `shared/artifact-markup.ts` parser source),
`packages/core/src/prompts` (the `shared/guide.ts` source), the UI tokens, the runtime overlay,
`editmode.ts`, the scaffold templates and `LICENSE` are unchanged, so no fix was re-applied. The
presets, pins and licence files therefore stay as imported. Re-running the importer is not a no-op
here: it also removes the Amble Marketplace templates, which a separate script produces.

## Upstream review 2026-11-29

OpenDesign `5fdcc3db..556ccc52`: no bundled design system, template, skill or craft file changed, and
`LICENSE` is unchanged. One behaviour was adapted: upstream now starts its headless browsers with
`--use-mock-keychain` (commit `6a74a152`, Apache-2.0, text in `LICENSE-open-design`), so a throwaway
profile never opens the macOS keychain. `server/export/render.ts` passes the same Chromium switch for
PNG and PDF exports. No upstream code was copied.

Open CoDesign `e3235d46..c9b36cc9` (0.4.0): `packages/artifacts/src`, `packages/core/src/prompts`,
the UI tokens, `editmode.ts`, the scaffolds and `LICENSE` are unchanged since the import commit
`5daa34e`. The new element-level visual editor and inspector rail were not ported: they rewrite JSX,
TSX or HTML source inside Open CoDesign's workspace files and desktop preview, which this add-on's
stored-HTML artifacts and overlay do not have.

VoltAgent/awesome-design-md and bergside/awesome-design-skills were not imported directly. Design
documents added upstream outside OpenDesign's curation stay out while the brand question above is
open.

## Upstream review 2026-12-03 and tracked snapshots

Both sources are now tracked reference upstreams (ADR-0345): the registry entry is
`docs/architecture/vendored-upstreams.json`, the unmodified snapshots are on `vendor/open-codesign`
and `vendor/open-design`, and the records (baseline, mapping, derived files and generated changes)
are in `docs/architecture/upstreams/open-codesign/` and `docs/architecture/upstreams/open-design/`.
The adaptation base for code is the preset pin of that review: Open CoDesign
`5daa34e6c07103f45a40201a4ffefb5c3855562b` (the Open CoDesign presets have since been read again at
`8895609c92847365aae88983b121415430072366`, which adds the two video scaffolds and the
`motion-video` skill) and OpenDesign
`12d970eacc8971150e3c76470d2a9afe16dc2ed1`.

Open CoDesign `5daa34e6..c9b36cc9` (0.4.0): `packages/artifacts/src/parser.ts`,
`packages/core/src/prompts`, the UI tokens and components, `editmode.ts` and the scaffolds are
unchanged since the import commit, so no fix was re-applied. The element-level editor, hot-swap and
source-edit work (#576, #578) and the desktop inspector rail were reviewed and declined: they
rewrite JSX, TSX or HTML source in Open CoDesign's workspace and need its persistent preview bridge,
which this add-on's stored-HTML artifacts and recreated frame do not have. The upstream tweak-bridge
`resetForSwap` hook is likewise not needed because Amble loads a fresh overlay for every design. No
code was adopted and `LICENSE` is unchanged. Every other file changed in the range falls in the
declined application, package or repository areas; `docs/architecture/upstreams/open-codesign/mapping.json`
records the disposition and evidence for each area.

OpenDesign `12d970ea..38e2182c`: no bundled design system, template, skill or craft file changed, and
`LICENSE` is unchanged. The three changed preset-catalogue files are not bundled: `agent-browser` and `web-clone`
are skipped skills (their reasons are in `presets/provenance.json`), and the `--use-mock-keychain`
behaviour in `web-clone` was already adopted in `server/export/render.ts` on 2026-11-29. The preset
import pin therefore stays `12d970ea` and the presets and provenance were not regenerated. The
reviewed-through pin in `docs/architecture/upstream-dependencies.json` is `38e2182c`. Every other
file changed in the range falls in the declined application, package, plugin, test or repository
areas; `docs/architecture/upstreams/open-design/mapping.json` records the disposition and evidence
for each area.

## The interface, from Open CoDesign

`ui-src/`, `client/codesign/` and `tools/codesign-ui/` are Amble code that mounts the interface of
Open CoDesign (v0.5.1, commit c73d912e1bf3dd4ab9ec89833e6df1e72b626db9, MIT,
Copyright (c) 2026 OpenCoworkAI Contributors) in Amble's colours, type
and control shapes. Upstream's name and logo are not shown, and its chat, model and settings screens
are left out.

Its source is not in this repository. The plugin release fetches the commit recorded in
`tools/codesign-ui/upstream.json` and `tools/codesign-ui/build.mjs` builds it into
`client/codesign/generated/ui.cjs`. That file ships in the released package with the licence texts of
everything bundled in it (MIT, ISC and Apache-2.0) in `THIRD-PARTY-NOTICES.txt` beside it.

The same build turns `core-src/` into `server/codesign/generated/`, the add-on's server side. Those
files bundle Open CoDesign's own logic from that commit (MIT): the element source editor, the
design-system library with its sample generator and 25 reference specimens from
`apps/desktop/resources/templates/brand-refs/` (each `DESIGN.md` and `App.jsx`), the demo packs'
input files, the document previews, the editable PowerPoint writer and the design checks. They ship
with the libraries they bundle, listed in the same `THIRD-PARTY-NOTICES.txt`. PptxGenJS is patched
during the build with the patch Open CoDesign carries for it (`patches/pptxgenjs@4.0.1.patch`). The
reference documents credit the structure of `VoltAgent/awesome-design-md` (MIT, text in
`LICENSE-open-design-sources`). Amble claims no affiliation with the brands. The separately
imported agent presets still use the commit listed above.
The one copy of `@babel/standalone` (MIT) that the interface and the server both use is written to
`shared/codesign/generated/babel.cjs`; its licence is in the same `THIRD-PARTY-NOTICES.txt`.
The existing project link retains the previous bounded scanner in `core-src/legacy/scan-project.ts`, adapted from
Open CoDesign’s `apps/desktop/src/main/design-system.ts` at `88aaf2aac5741b3b2da0d27fce79a6baa46dde15` (MIT).
The v0.5.1 library uses its own token importer. The preview keeps upstream’s weighted text estimator without bundling Pi’s agent runtime.
The research records (sources, evidence, slide links and `sources.md`) use upstream's
`web-research-store` and slide reader; its web search is not included.
Two vendored frame files (`design-canvas.jsx`, `ios-frame.jsx`) are not bundled, because where they
came from is unclear. Amble Design's own files of those names in `ui-src/frames/` define the same
components (`IOSDevice`, `DesignCanvas` and their parts) in their place.

The build changes upstream in these ways, all listed in `build.mjs`: the chat sidebar and agent
stream are removed; requests and comments go to the Amble workspace chat box; settings, models,
updates, permissions and reporting are Amble's; the preview toolbar collapses on narrow panes; the
title bar opens Amble's design tools; upstream's product name is replaced by Amble Design; the files
kept beside a design are written into its preview; workspace folder buttons are removed; a click on a
design that is still loading for the first time lets that load finish, so its page still opens in a
tab; and design
HTML runs in a sandbox without same-origin access. The one exception is the preview of a development
server the person points a design at, which keeps that server's own origin and is never given
Amble's.
