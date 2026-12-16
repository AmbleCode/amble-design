# Amble Design against Open CoDesign

Compared with upstream `OpenCoworkAI/open-codesign` `main` at commit `8895609` (a few commits past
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
| Development server preview (Connected URL) | Desktop app | `desktop` `devServer`: the address is typed into the Preview setting and the served page is shown; also `tour` 03-dev-server |
| Design's own scripts run in the preview | Desktop app | `desktop` `designScripts` |
| Install from a Git source | Desktop app | `desktop` `gitInstall`, with the app's own `plugin install` |
| Comment mode: pin, note, save | Desktop app | `desktop` comment step (saved comment read back) |
| Tweaks (`EDITMODE` values): live and saved | Desktop app | `desktop` tweaks step |
| Element inspector and edit-and-save | Desktop app | `desktop` element edit (the saved source holds the edit) |
| Canvas inline text edit and floating toolbar | Not proven | |
| Undo and redo of edits | Not proven | `unit` only |
| Runtime error bar | Not proven | |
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

## Run behind the states above

CI run `49751469953` on `AmbleCode/amble-design`, commit `71a23f7`: build, test, package and tour;
Windows browser timing; and the desktop app check on Windows, Linux and macOS, all passed. The app
under test was built from `AmbleCode/Amble` commit `ec7ac84` (draft PR #327, previews in a separate
web view).

## Known problems

- On Windows, saving the preview address once showed `EPERM ... rename preview.json` (one of several
  local runs). The address was still saved. Not fixed.
- The open studio does not re-read the preview setting when something other than the studio changes
  it. Not fixed.
