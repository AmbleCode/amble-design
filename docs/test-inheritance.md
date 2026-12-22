# Test inheritance from Open CoDesign

**2026-12-21.** What this repository's test suite took from Open CoDesign, what it left out and
why, and what Amble added on its own. Upstream is
[OpenCoworkAI/open-codesign](https://github.com/OpenCoworkAI/open-codesign) (MIT,
Copyright (c) 2026 OpenCoworkAI Contributors), read at the commit this add-on builds its interface
from: `88aaf2aac5741b3b2da0d27fce79a6baa46dde15` (`tools/codesign-ui/upstream.json`, main after
v0.4.0). Licence text: `LICENSE-open-codesign`; attribution: `NOTICE.md`.

## What counts as inheritable

Amble Design uses upstream in two ways, and only one of them leaves code for a test to cover here.

1. **Bundled unchanged.** The interface, the source-edit planner, the design-system library, the
   research store and the check and export engines are built from the pinned upstream tree by
   `tools/codesign-ui/build.mjs` (`core-src/`, `ui-src/`). Upstream's own tests cover that code and
   run in upstream's repository. Copying them here would test a copy of upstream, not Amble. They are
   not inherited. (`server/*` tests that need the built bundle are skipped when it is absent and run
   in CI, which builds it.)
2. **Re-derived or reimplemented by Amble.** `shared/artifact-markup.ts` (a port),
   `shared/tweaks.ts` (the EDITMODE concept), and Amble's own versions of token extraction, DESIGN.md
   validation, HTML to Markdown, ZIP writing and asset inlining. These are the files whose upstream
   tests are worth porting, because they pin behaviour Amble claims to match.

## Inherited (8 files, 167 tests)

Every file carries the upstream path, commit, copyright and MIT notice in its header comment.

| Amble test | Upstream test | Tests | Changes |
| --- | --- | --- | --- |
| `shared/artifact-markup.upstream.test.ts` | `packages/artifacts/src/parser.test.ts` | 19 | Import path only. Amble's parser is a verbatim port, so the whole file is kept. |
| `shared/tweaks.upstream.test.ts` | `packages/shared/src/editmode.test.ts`, `tweak-source.test.ts` | 29 | Same inputs through `parseTweaks`, `replaceTweakValues`; results are a status union, not exceptions. |
| `shared/html-to-markdown.upstream.test.ts` | `packages/exporters/src/markdown.test.ts` | 29 | No frontmatter or `sanitizeUrl` export in Amble; link and image safety is checked through `htmlToMarkdown`. |
| `shared/design-tokens.upstream.test.ts` + `shared/__fixtures__/open-codesign/*` | `packages/core/src/brand/cssVarExtractor.test.ts`, `tailwindExtractor.test.ts`, `dtcgImporter.test.ts` and their fixtures | 26 | One text-in extractor replaces three file readers; names follow Amble's rules. Fixtures are copied unchanged. |
| `shared/design-tokens-color.upstream.test.ts` | `packages/core/src/brand/color.test.ts` | 42 | `toHex` returns `#rrggbb`, `#rrggbbaa` or null instead of `{ ok, hex, clamped }`; alpha is kept. |
| `shared/design-md.upstream.test.ts` | `packages/shared/src/design-md.test.ts` (validation cases) | 6 | Same `VALID_DESIGN_MD` and variants; verdicts read from Amble's `{ ok, findings }`. |
| `shared/zip.upstream.test.ts` | `packages/exporters/src/zip.test.ts` (zip-slip) | 9 | Same four hostile paths against `createZip` and `safeZipPath`. |
| `shared/inline-assets.upstream.test.ts` | `packages/exporters/src/assets.test.ts` | 7 | Amble works on an in-memory file map, not disk paths. |

### Behaviour Amble defines differently (asserted as Amble's, not copied)

- A non-string `placeholder` in a TWEAK-SCHEMA entry is dropped (upstream rejects the entry).
- A duplicate DESIGN.md section is a warning (upstream: error).
- Markdown export writes the link text only for `#anchor` links, writes the alt text for `data:image/*`
  images and keeps `file:` links as text targets; `&colon;` is not decoded. Script schemes
  (`javascript:`, `vbscript:`, encoded forms) are removed or neutralised as upstream does.
- `replaceTweakValues` returns `null` when there is no EDITMODE block (upstream returns the source).
- A `[data-theme]` or `.dark` theme block is recorded in `theme`, not as a `block` field.

## Skipped, and why

| Upstream area | Files | Reason |
| --- | --- | --- |
| `apps/desktop` | 231 | Electron main process and renderer. The renderer is built unchanged from upstream (bundled, see above); the main process is not in this add-on. |
| `packages/core` agent, context, memory, prompts, skills, tools (`done`, `scaffold`, `text-editor`, `preview`, `skill`, `ask`, UI-kit parity and decompose tools) | about 40 | Upstream's agent runtime. Amble agents do that work; Amble's agent tools have their own tests below. `tools/tweaks.test.ts` and `comment-anchor.test.ts` cover a tool and a comment model Amble does not have. |
| `packages/core/src/brand/designFields.test.ts` | 1 | Upstream's DESIGN.md frontmatter reader. Amble's validator is a separate implementation with different outputs; its cases were ported through `validateDesignMd`. |
| `packages/exporters`: `html`, `pdf`, `png*`, `pptx*`, `rendered-html`, `chrome-discovery`, `node-consumer` | 12 | Drive Chrome (puppeteer) or the editable PowerPoint writer that is bundled unchanged. Amble's own export code is covered with the browser mocked. |
| `packages/shared`: config, base-url, diagnostics, model-discovery, proxy presets, web-search, usage-budget, snapshot, recovery, fingerprint, litellm hints, generate payload, ask, artifact, workspace file lock, active messages, error codes | 17 | Provider and workspace plumbing Amble does not include. |
| `packages/shared/src/source-edits.test.ts`, `resource-manifest.test.ts`, `comment-content.test.ts` | 3 | The planner is bundled unchanged; the manifest and comment-content models do not exist in Amble. |
| `packages/providers`, `packages/runtime`, `apps/cli` | 28 | Not part of this add-on (runtime is bundled unchanged). |
| `packages/i18n`, `packages/templates` (87 curated examples) | 3 | Upstream's locale files and gallery, not bundled; Amble's English table has its own tests. |
| `packages/ui` `Tooltip`, `Wordmark` | 2 | Components and brand not included (NOTICE.md). |

## Bugs found while porting (fixed, with the tests above as regression tests)

All are small and in Amble code; none change a documented behaviour.

1. `shared/design-tokens.ts` `classifyToken`: camelCase DTCG names such as `typography.fontSize.sm`
   fell through to the `size` rule and were written to DESIGN.md as **spacing**. Names are now split on
   case before matching.
2. `classifyToken`: Tailwind v4 sub-properties like `--font-sans--font-feature-settings` were taken as
   font families. Names containing `--` now count as "other".
3. `shared/design-tokens.ts` `THEME_SELECTOR`: `:root[data-theme=dark]`, `html[data-theme=dark]` and
   the matching `[class]` forms were dropped. They are now theme blocks.
4. `shared/design-tokens.ts` `toHex`: `hsl()` ignored `turn`, `grad` and `rad` units, accepted
   saturation and lightness without `%`, and `rgb(1deg 2 3)` parsed. Units are now honoured and the
   invalid forms return null.
5. `shared/html-tree.ts` `closeImplicit`: a `<tr>` that follows an open `<td>` closed only the cell, so
   the next row nested inside the previous one (wrong element positions for direct edits and checks).
   It now closes down to the outermost open cell or row inside the table.

## New tests for Amble-first features

Found by listing every source file with no direct test, then reading the thinly covered ones.

- **Shared schemas and helpers** (`shared/`): the studio-state, checks, research, scope and
  source-edit action schemas; `file-kind`, `bytes`, `guide-tweaks`; extra coverage for `guide`,
  `export-assets`, `attachments` and `html-tree`.
- **Server actions and services** (`server/`): agent-tool handlers for studio state, checks, research,
  source edits, artifacts, files, presets, preview, project, design systems, a11y and the guide; the
  variants and direct-edit services; export documents and native PowerPoint; the files store, research
  service, source-edit service, project folder and state store (extra coverage); preview detection and
  check design files.
- **Client models** (`client/`): revision formatting, tweaks and comments models, export
  capabilities, registry, print and the HTML, PDF, PowerPoint, ZIP, rendered and Amble formats,
  visibility, kind tags, style tables, deck DOM helpers, edit targets and English-table consistency.

## Known gaps

- `client/codesign/bundle.ts` needs a browser `document` once built, `types.ts` holds only types, and
  the React hooks (`use-*`, `system-data`, `focus-visible`) need a React renderer. None of these run in
  the node test environment; the browser tests cover them.
- `server/design-systems/service.ts` and the success paths of `seed_design_demo`,
  `preview_design_file` and design-system linking need the generated bundle, so they run only where it
  is built (CI builds it).
- Real-browser export tests stay behind `LYRE_DESIGN_BROWSER_TESTS=1`.
- The existing `server/contracts.test.ts` "design systems" test runs close to vitest's 5-second default
  on a slow Windows disk with the bundle built; it passes with a larger timeout.
