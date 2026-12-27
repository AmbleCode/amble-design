# Amble Design against Open CoDesign

Compared with upstream `OpenCoworkAI/open-codesign` `main` at commit `88aaf2a` (2026-12-18, past
v0.4.0, including unreleased video features). The add-on keeps upstream's interface and runs it on
Amble's own host bridge; there is no upstream chat panel, provider setup, paid generation, cloud
service, telemetry or logo (owner decision, 2026-12-14).

States:

- **Desktop app**: exercised in the packaged Amble desktop app, on Windows, Linux and macOS.
- **Browser only**: exercised in a browser or on the server, in CI, not in the desktop app.
- **Not proven**: built, but no check in CI looks at it.
- **Left out**: deliberately not part of Amble Design.

Evidence names where to look. `desktop` is `.github/desktop/run.mjs` (the add-on installed from Git
into an Amble desktop app with an isolated home and port); `tour` is `.github/tour/tour.spec.ts`
(Playwright against the add-on's own interface, Linux); `unit` is a vitest file. All of it runs in
the CI workflow `ci.yml`. Run numbers are at the end.

| Upstream feature | State | Evidence |
| --- | --- | --- |
| **Hub** | | |
| Hub with Recent, All designs, Examples and Design systems tabs | Browser only | `tour` step 01-hub and the design system steps. `desktop` only opens a design from its hub card |
| Card thumbnails of the real design | Browser only | `tour` step 01-hub screenshot |
| Card menu (rename, delete, more actions) | Not proven | The button exists; no check uses it |
| Search and filter | Not proven | |
| Examples: prompt packs and input packs | Browser only | `tour` step 09-demo-pack |
| New design dialog (kind, starter, template, system, import) | Browser only | `tour` step 08-new-design, including the validation error fix |
| **Studio** | | |
| Preview pane, viewports (desktop, tablet, phone), zoom, fullscreen | Not proven | Opening the studio is proven; the controls are not driven |
| Source (code) view and Save revision | Not proven | `unit` covers the store, not the control |
| Files tab: several files per design, add, delete, preview a file | Browser only | `tour` "files beside a design" and `unit`; includes a 5 MB attachment |
| Development server preview (Connected URL) | Desktop app | `desktop` `devServer`: the address is typed into the Preview setting and the served page is shown, then changed from outside while the studio is open and followed; also `tour` 03-dev-server |
| Design's own scripts run in the preview | Desktop app | `desktop` `designScripts` |
| Install from a Git source | Desktop app | `desktop` `gitInstall`, with the app's own `plugin install` |
| Comment mode: pin, note, save | Desktop app | `desktop` comment step (saved comment read back) |
| Tweaks (`EDITMODE` values): live and saved | Desktop app | `desktop` tweaks step |
| Element inspector and edit-and-save | Desktop app | `desktop` element edit (the saved source holds the edit) |
| Canvas inline text edit and floating toolbar | Not proven | |
| Undo and redo of edits | Not proven | `unit` only |
| Runtime error bar | Not proven | |
| Returning to an open design keeps its own file tab | Browser only | `tour` step 07b-return-to-design |
| One notice per repeated error, and none over a full-screen preview | Not proven | Upstream's own tests cover it; no check here drives it |
| Ask-the-person dialog (agent questions) | Browser only | `tour` step 10-question |
| Memory and local diagnostics settings | Browser only | `tour` step 12-settings |
| Keyboard shortcuts | Not proven | |
| Light and dark themes | Not proven | `unit` (`theme.test.ts`) covers the tables |
| Interface languages (en, es, pt-BR, zh-CN) | Not proven | Tables are bundled (`ui-src/text.ts`); the switch is not driven |
| **Design systems** | | |
| Open a bundled design system (the crash fix) | Browser only | `tour` step 13-bundled-system |
| Design systems tab, detail page, create, validate, apply, export `DESIGN.md` | Browser only | `tour` "design systems" and steps 06 and 07 |
| Design system from the project's own style files | Browser only | `tour` "design system from the project" |
| **Export** | | |
| HTML, Markdown, ZIP | Browser only | `unit` and `tour` step 04-export. The desktop HTML export call runs only in the `git-install` mode, which CI does not use |
| PDF and PNG (rendered by Chrome or Edge on the computer) | Browser only | `unit` with a real browser (`export.test.ts`), Linux |
| Editable PowerPoint with real text, several slides | Desktop app | `desktop` `pptxText`: a three-slide deck, each slide's own text found in its slide file and none from another |
| Playable video in an exported page | Browser only | `tour` "video plays in an exported page" |
| Research records and `sources.md` next to an export | Browser only | `tour` "research behind a deck" |
| **Agent tools** | | |
| Self-check with a screenshot and interaction steps | Desktop app | `desktop` `selfCheck` (the steps option is `unit` only) |
| Decompose to a UI kit and the parity judge | Browser only | `tour` "self-check and UI kit" |
| Bundled skills, scaffolds, templates, brand references and video presets | Browser only | `unit` (`catalogue.test.ts`) and `tour` |
| Device and canvas frame components | Browser only | `tour` "device frame and canvas components" (Amble's own versions, not upstream's files) |
| Design files in the project folder (save and load) | Browser only | `tour` "design files in the project folder" |
| **Left out** | | |
| Chat panel, composer, queue and steer, working card, collapsible chat | Left out | Amble agents drive the add-on |
| Model switcher, providers, API keys, ChatGPT sign-in, CLIProxyAPI import | Left out | Owner decision |
| AI image generation and any paid service | Left out | Owner decision |
| Token counter, generation cancellation | Left out | Belong to the chat panel |
| Web search for slides (needs a search provider) | Left out | The records and export are built; the search itself is an agent's job |
| Auto-update, telemetry, upstream cloud, logos | Left out | Owner decision |
| Phone | Left out | Desktop and browser only (2026-12-14) |

## Upstream changes from `8895609` to `88aaf2a`

| Upstream commit | Decision | Why |
| --- | --- | --- |
| `1f233a84` theme tokens in the wordmark and title bar (#605) | Title bar adopted, wordmark left out | Upstream's title bar now uses the tokens Amble maps to the host theme, so two build-time colour replacements were removed. The wordmark is not shown |
| `ec6bfaea` repeated errors and full-screen notices (#595) | Adopted | Built from upstream unchanged |
| `325049b8` file tab and late loads on design switch (#599) | Adopted; usage part unused | Built from upstream unchanged. Token usage belongs to the chat panel |
| `88aaf2aa` live token usage and cancelled runs (#596) | Left out | Generation runs and the token counter are not part of Amble Design |
| `713cbeed` provider connection retries (#604) | Left out | No providers |
| `984a508b` agent context pruning (#603) | Left out | No upstream agent runtime |
| `2b313aa4` vite update (#602) | Not needed | The add-on does not build with vite |
| `f15dc192` upstream's review bot (#608) | Not needed | Upstream's own repository automation |

The licence, bundled presets, runtime, exporters, shared code and pptxgenjs patch did not change in
this range, so the preset import pin stays at `8895609`.

## v0.5.1 intake

The build now targets Open CoDesign v0.5.1, commit `c73d912e1bf3dd4ab9ec89833e6df1e72b626db9`.
The previous pin was 37 upstream commits earlier. The MIT licence text matches `LICENSE-open-codesign`.

| Area | Amble adaptation |
| --- | --- |
| Design systems | The library loads all 25 specimens, including the sample JSX, from the pinned release. The library shows the specimen entry once. Older brand preset IDs still resolve. |
| Sample reset | The panel calls the upstream reset through an Amble workspace-scoped operation that checks the fingerprint and refreshes the editing artifact. |
| Motion and token overlays | The renderer and runtime come from the new pin. Runtime behaviour in the Amble preview frame still needs a focused desktop check. |
| Workspace media and local child pages | Open CoDesign serves them from its Electron workspace protocol. Amble embeds local HTML child pages and their assets in an opaque frame using the file inliner. Desktop coverage for media and child pages is pending. |
| Animated PowerPoint | Editable PowerPoint export enables upstream's bounded MotionStage GIF capture, with its static poster fallback. Check the generated slide from a moving specimen in the desktop app. |
| Token import report | The library scans the active Amble workspace through the host's scope check. It shows the upstream import report. If the scan is empty, the person can hand the analysis to their Amble agent. |

One change to upstream behaviour: in `switchDesign`, clicking the design that is still loading for
the first time no longer cancels that load. Upstream cancels it and only refreshes the preview, so
`index.html` never opens in a tab. The tour's "a card click during the first load" step holds the
read and checks the tab; it failed before this change.

The existing feature table below records evidence for the previous pin.

## Run behind the states above

The run below predates the `88aaf2a` update and the `07b-return-to-design` step; the pull request
that made the update carries its own run of the same checks.

CI run `49846049751` on `AmbleCode/amble-design`, commit `e5f798d`: build, test, package and tour;
Windows browser timing; and the desktop app check on Windows, Linux and macOS, all passed. The app
under test was built from `AmbleCode/Amble` commit `ec7ac84` (draft PR #327, previews in a separate
web view).
