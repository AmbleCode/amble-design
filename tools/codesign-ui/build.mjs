// Prebundles Open CoDesign's interface (upstream/, main at the commit in upstream.json) into one module for the add-on.
// The host's add-on compiler has no CSS or alias support, so both happen here.
//
// Upstream's source is not in this repository; point --upstream at a checkout of it.
//
//   node tools/codesign-ui/build.mjs --upstream <dir> [--esbuild <path to esbuild's main.js>]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const option = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? path.resolve(process.argv[at + 1]) : null;
};
const upstream = option("--upstream") ?? path.join(root, "upstream");
const pin = JSON.parse(readFileSync(path.join(here, "upstream.json"), "utf8"));
const head = execFileSync("git", ["-C", upstream, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (head !== pin.commit) throw new Error(`The checkout is at ${head}; the pin is ${pin.commit}.`);
const renderer = path.join(upstream, "apps/desktop/src/renderer/src");
const modules = path.join(here, "node_modules");
const require = createRequire(path.join(here, "package.json"));

const esbuildPath = option("--esbuild");
const esbuild = await import(esbuildPath ? pathToFileURL(esbuildPath).href : "esbuild");
const build = esbuild.build ?? esbuild.default.build;

const ui = (name) => path.join(root, "ui-src", name);
/** Relative imports in upstream that Amble answers itself: [importer, specifier, replacement]. */
const REPLACED = [
  ["App.tsx", "./AmbleWorkspaceBrief", ui("workspace-brief.ts")],
  ["PreviewPane.tsx", "./AmbleWorkspaceBrief", ui("workspace-brief.ts")],
  ["CommentsPanel.tsx", "./AmbleWorkspaceBrief", ui("workspace-brief.ts")],
  ["App.tsx", "./components/Settings", ui("stubs.tsx")],
  ["App.tsx", "./components/UpdateBanner", ui("stubs.tsx")],
  ["App.tsx", "./components/PermissionDialog", ui("stubs.tsx")],
  ["App.tsx", "./components/diagnostics/ReportEventDialog", ui("stubs.tsx")],
  ["App.tsx", "./hooks/useUpdateWiring", ui("stubs.tsx")],
  ["App.tsx", "./hooks/useKeyboard", ui("scoped-keyboard.ts")],
  ["PreviewToolbar.tsx", "./AmblePreviewActions", ui("preview-actions.tsx")],
  ["FilesTabView.tsx", "./AmblePreviewActions", ui("preview-actions.tsx")],
  ["Toast.tsx", "./AmbleText", ui("text.ts")],
  ["TopBar.tsx", "./ModelSwitcher", ui("stubs.tsx")],
  ["TopBar.tsx", "./LanguageToggle", ui("stubs.tsx")],
  ["TopBar.tsx", "./ThemeToggle", ui("stubs.tsx")],
  ["store.ts", "./store/slices/theme", ui("scoped-theme.ts")],
  ["FilesTabView.tsx", "./AmbleFrame", ui("frame.tsx")],
  ["PreviewPane.tsx", "./AmbleFrame", ui("frame.tsx")],
  ["DesignCardPreview.tsx", "./AmbleFrame", ui("frame.tsx")],
  ["DesignSystemDetail.tsx", "./AmbleFrame", ui("frame.tsx")],
];

/** Two upstream frame files have unclear provenance; Amble's own, in ui-src/frames, replace them. */
const WITHHELD_RAW = new Set(["design-canvas.jsx", "ios-frame.jsx"]);
/** Third-party code upstream vendors as files, which the module graph cannot report by itself. */
const VENDORED = {
  "babel.standalone.js": ["@babel/standalone (MIT)", "@babel/types"],
  "react.umd.js": ["React UMD (MIT)", "react"],
  "react-dom.umd.js": ["ReactDOM UMD (MIT)", "react"],
};
const vendoredUsed = new Set();
function loadRaw(file) {
  const name = path.basename(file);
  if (VENDORED[name]) vendoredUsed.add(name);
  if (WITHHELD_RAW.has(name)) file = ui(`frames/${name}`);
  return { contents: existsSync(file) ? readFileSync(file, "utf8") : "", loader: "text" };
}

/**
 * Babel is 3 MB and both the interface and the server's preview documents need it, so the two share one
 * copy. All three generated folders sit at the same depth, so one relative path works from each.
 */
const SHARED_BABEL = "../../../shared/codesign/generated/babel.cjs";
const sharedBabel = (args) => {
  if (!args.path.endsWith("babel.standalone.js?raw")) return null;
  vendoredUsed.add("babel.standalone.js");
  babelSource = path.resolve(args.resolveDir, args.path.slice(0, -4));
  return { path: SHARED_BABEL, external: true };
};
let babelSource;

/** Puppeteer only launches the browser already on the computer, so its downloader is left out. */
function withoutBrowserDownloads(b) {
  b.onResolve({ filter: /^(proxy-agent|extract-zip|tar-fs|yargs|yargs\/helpers)$/ }, () => ({
    path: "downloads",
    namespace: "no-downloads",
  }));
  b.onLoad({ filter: /.*/, namespace: "no-downloads" }, () => ({
    contents: [
      'const unavailable = function () { throw new Error("Browser downloads are not part of this add-on"); };',
      "module.exports = unavailable;",
      "module.exports.ProxyAgent = unavailable;",
    ].join("\n"),
    loader: "js",
  }));
}

function workspacePackage(specifier) {
  const [, name, ...rest] = specifier.split("/");
  const directory = path.join(upstream, "packages", name);
  const manifest = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8"));
  const key = rest.length ? `./${rest.join("/")}` : ".";
  const target = manifest.exports?.[key] ?? (key === "." ? "./src/index.ts" : null);
  if (!target) throw new Error(`No export ${key} in ${manifest.name}`);
  return path.join(directory, typeof target === "string" ? target : target.import);
}

/** Upstream's own name never reaches the screen; its licence credit stays in the notices. */
const rename = (text) =>
  text.replace(/Open ?CoDesign|open-codesign(?![:/])|\bCoDesign\b/g, "Amble Design");

/** Small changes to upstream's source: Amble's shape and colours where upstream hardcodes them. */
/** The one frame allowed its own origin: a development server's page, on another origin than Amble. */
const DEV_SERVER_SANDBOX = "allow-forms allow-scripts allow-same-origin";

const REWRITES = {
  "DesignCardPreview.tsx": [
    [/^import /, 'import { AmbleFrame } from "./AmbleFrame";\nimport '],
    [/<iframe\b/g, "<AmbleFrame"],
  ],
  "DesignSystemsTab.tsx": [
    [/^import /, 'import { thumbnailModules } from "codesign:brand-thumbnails";\nimport '],
    [/const thumbnailModules = import\.meta\.glob<string>\([\s\S]*?\n\}\);\n/u, ""],
  ],
  "DesignSystemDetail.tsx": [
    [/^import /, 'import { AmbleFrame } from "./AmbleFrame";\nimport '],
    [/<iframe\b/g, "<AmbleFrame"],
  ],
  // Focus the artifact tab when an existing design has a readable preview.
  "designs.ts": [
    // Upstream lets a click on the design that is still loading for the first time cancel that
    // load, and then only refreshes the preview, so the page never gets its tab.
    [
      "let selectionEpoch = 0;",
      "let selectionEpoch = 0;\n  let firstLoadEpoch = -1;",
    ],
    [
      "const epoch = ++selectionEpoch;",
      "if (firstLoadEpoch === selectionEpoch && get().currentDesignId === id) {\n        set({ designsViewOpen: false });\n        return;\n      }\n      const epoch = ++selectionEpoch;",
    ],
    ["const afterColdSelect = get();", "firstLoadEpoch = epoch;\n      const afterColdSelect = get();"],
    [
      /\n      \}\)\(\);(?=\r?\n    \},\r?\n\r?\n    async renameCurrentDesign)/,
      "\n      })().finally(() => {\n        if (firstLoadEpoch === epoch) firstLoadEpoch = -1;\n      });",
    ],
    [
      /(canvasTabs: source\s+\? \[\.\.\.DEFAULT_CANVAS_TABS, \{ kind: .file., path: source\.path \}\]\s+: DEFAULT_CANVAS_TABS,\s+activeCanvasTab: )0/,
      "$1source ? 1 : 0",
    ],
  ],
  // The editor always sends a list of map bindings, and an empty one must not stop an HTML page
  // from being edited. Bindings that name anything are still refused for HTML.
  "source-edit-instrumentation.ts": [
    [
      "if (plan.mapItemBindings !== undefined) {",
      "if (plan.mapItemBindings?.length !== 0 && plan.mapItemBindings !== undefined) {",
    ],
  ],
  "App.tsx": [
    [/^import .*from '\.\/components\/(ChatSidebarFrame|Sidebar)';\r?\n/gm, ""],
    [/^import \{ useAgentStream \}.*\r?\n|^  useAgentStream\(\);\r?\n/gm, ""],
    [/^import /, 'import { sendDesignRequest } from "./AmbleWorkspaceBrief";\nimport '],
    [/^  const (?:sidebarCollapsed|setSidebarCollapsed) = .*\r?\n/gm, ""],
    [
      /  const \[prefillPrompt,[\s\S]*?const \[isResizing, setIsResizing\] = useState\(false\);/,
      "",
    ],
    [/  const onResizeStart = useCallback\([\s\S]*?\n  \}, \[\]\);/, ""],
    [
      /  const prefillComposer = useCallback\([\s\S]*?\n  \);/,
      "  const handOffPrompt = (text: string) => void sendDesignRequest(text);",
    ],
    [/\bprefillComposer\b/g, "handOffPrompt"],
    [/              \{isResizing && [^\n]*\n[\s\S]*?<\/ChatSidebarFrame>\n/, ""],
    ["Suspense, useCallback,", "Suspense,"],
  ],
  // Amble owns workspaces, so a design has no folder to choose.
  "NewDesignDialog.tsx": [
    // Its subtitle only introduces the folder picker removed below.
    [/ *<p [^\n]*>\r?\n *\{t\('canvas\.newDesignDialog\.subtitle'\)\}\r?\n *<\/p>\r?\n/, ""],
    [
      / {8}<div className="flex items-center gap-2 rounded-[^\n]*\n[\s\S]*?\n {8}<\/div>\n(?=\n {8}<div className="flex items-center justify-end)/,
      "",
    ],
    [
      / {10}<button\s+type="button"\s+onClick=\{\(\) => void handleCreate\(null\)\}[\s\S]*?<\/button>\n/,
      "",
    ],
  ],
  "PreviewPane.tsx": [
    [/^import /, 'import { AmbleFrame } from "./AmbleFrame";\nimport '],
    [/<iframe\b/g, "<AmbleFrame"],
    [/^import /, 'import { sendDesignRequest } from "./AmbleWorkspaceBrief";\nimport '],
    [/^  const queueCommentForPrompt = .*\r?\n/m, ""],
    ["queueCommentForPrompt(result.row.id);", "await sendDesignRequest('', result.row.id);"],
  ],
  "CommentsPanel.tsx": [
    [/^import /, 'import { sendDesignRequest } from "./AmbleWorkspaceBrief";\nimport '],
    [/^  const queueCommentForPrompt = .*\r?\n/m, ""],
    ["queueCommentForPrompt(c.id);", "void sendDesignRequest('', c.id);"],
    [
      /\{queued \? t\('comments.panel.addedToChat'\) : t\('comments.panel.sendToChat'\)\}/g,
      '"Send to chat"',
    ],
  ],
  "CommentBubble.tsx": [[/t\('commentBubble.sendToChat'\)/g, "'Save and send to chat'"]],
  "FilesTabView.tsx": [
    [/^import /, 'import { AmbleFrame } from "./AmbleFrame";\nimport '],
    [/<iframe\b/g, "<AmbleFrame"],
    [/^import /, 'import { usePreviewInspector } from "./AmblePreviewActions";\nimport '],
    // Amble owns the workspace, so there is no folder to change or open.
    [
      /\n( *)<div className="flex shrink-0 items-center gap-\[var\(--space-1\)\]">\r?\n *<button\r?\n *type="button"\r?\n *onClick=\{handlePickWorkspace\}[\s\S]*?\n\1<\/div>/,
      "",
    ],
    // Images, video and audio come from the design's own files; there is no workspace:// server.
    [
      /(function workspaceUrlForFile\([\s\S]*?\): string \| undefined \{)[\s\S]*?\n\}/,
      "$1\n  return input.designId && input.filePath ? __amble.assetUrl(input.designId, input.filePath) : undefined;\n}",
    ],
    // A development server needs its own origin for its scripts to load. It never gets Amble's:
    // an address on the app's own origin stays isolated.
    [
      'sandbox="allow-forms allow-modals allow-popups allow-same-origin allow-scripts"',
      `sandbox={new URL(url, window.location.href).origin === window.location.origin ? "allow-scripts allow-forms" : "${DEV_SERVER_SANDBOX}"}`,
    ],
    [
      "const [inspectorCollapsed, setInspectorCollapsed] = useState(false);",
      "const [inspectorCollapsed, setInspectorCollapsed] = usePreviewInspector();",
    ],
    [
      'className="relative flex min-h-0 flex-1"',
      'className="amble-design-file-preview relative flex min-h-0 flex-1"',
    ],
    [
      'className="relative flex h-full min-h-0"',
      'className="amble-design-files relative flex h-full min-h-0"',
    ],
  ],
  "InspectorPanel.tsx": [
    [
      'className="flex h-full w-[40px]',
      'className="amble-design-inspector amble-design-inspector-collapsed flex h-full w-[40px]',
    ],
    [
      'className="flex h-full min-h-0 w-[300px]',
      'className="amble-design-inspector flex h-full min-h-0 w-[300px]',
    ],
  ],
  "PreviewToolbar.tsx": [
    [
      "import './PreviewToolbar.css';",
      "import './PreviewToolbar.css';\nimport { PreviewActions } from './AmblePreviewActions';",
    ],
    [
      /(<div className="codesign-preview-toolbar">)([\s\S]*?)(\n      \{toastMessage && \(.*?\n      \)\})/s,
      "$1$3\n      <PreviewActions>$2",
    ],
    [
      "      <PreviewToolbarMenu\n        label={t('preview.zoom')}",
      "      <div className=\"amble-design-zoom\"><PreviewToolbarMenu\n        label={t('preview.zoom')}",
    ],
    [
      "      </PreviewToolbarMenu>\n      <PreviewToolbarMenu",
      "      </PreviewToolbarMenu></div>\n      <PreviewToolbarMenu",
    ],
    [
      "      </PreviewToolbarMenu>\n    </div>",
      "      </PreviewToolbarMenu></PreviewActions>\n    </div>",
    ],
  ],
  "TopBar.tsx": [
    ["`Open CoDesign v${__APP_VERSION__}`", '"Designs"'],
    ["paddingLeft: 'var(--size-titlebar-pad-left)',", ""],
  ],
  "system-notifications.ts": [["'Open CoDesign'", "'Amble Design'"]],
  // The log folder is on the computer running Amble and belongs to Amble, not to this screen.
  "DiagnosticsPanel.tsx": [
    [/<button\s+type="button"\s+onClick=\{\(\) => void onOpenLogFolder\(\)\}[\s\S]*?<\/button>/, ""],
  ],
  // The button opens details kept on this computer; nothing is reported anywhere.
  "Toast.tsx": [
    ["{t('toast.error.report')}", "{ambleText('errorDetails')}"],
    [/^import /, 'import { ambleText } from "./AmbleText";\nimport '],
  ],
  "Button.tsx": [["rounded-[var(--radius-md)]", "rounded-full"]],
  "IconButton.tsx": [["rounded-[var(--radius-md)]", "rounded-full"]],
};

function rewrite(file, source) {
  return (REWRITES[path.basename(file)] ?? []).reduce((text, [from, to]) => {
    const next = text.replace(from, to);
    if (next === text) throw new Error(`${path.basename(file)} no longer contains ${from}`);
    return next;
  }, source);
}

const stylesheets = new Set([path.join(renderer, "index.css")]);

const plugin = {
  name: "codesign-ui",
  setup(b) {
    b.onResolve({ filter: /^@open-codesign\// }, (args) => {
      if (args.path.endsWith(".css")) return null;
      // Amble writes a design's files into its preview documents; see ui-src/runtime.ts.
      if (args.path === "@open-codesign/runtime") return { path: ui("runtime.ts") };
      if (args.path === "@open-codesign/ui" && path.basename(args.importer) === "TopBar.tsx") {
        return { path: ui("topbar-ui.tsx") };
      }
      return { path: workspacePackage(args.path) };
    });
    b.onLoad({ filter: /[\\/]locales[\\/][\w-]+\.json$/ }, (args) => ({
      contents: JSON.stringify(
        JSON.parse(readFileSync(args.path, "utf8"), (_key, value) =>
          typeof value === "string" ? rename(value) : value,
        ),
      ),
      loader: "json",
    }));
    b.onResolve({ filter: /^\.\.\/upstream\// }, (args) =>
      b.resolve(`./${args.path.slice("../upstream/".length)}`, {
        kind: args.kind,
        resolveDir: upstream,
      }),
    );
    b.onResolve({ filter: /^react-dom$/ }, () => ({ path: ui("react-dom.ts") }));
    b.onResolve({ filter: /^\.{1,2}\// }, (args) => {
      const importer = path.basename(args.importer);
      const specifier = args.path.replace(/\.(js|tsx?)$/, "");
      const found = REPLACED.find(([from, to]) => from === importer && to === specifier);
      return found ? { path: found[2] } : null;
    });
    b.onResolve({ filter: /\.css$/ }, (args) => {
      if (args.path.startsWith(".")) stylesheets.add(path.resolve(args.resolveDir, args.path));
      return { path: args.path, namespace: "empty" };
    });
    // Only the built-in systems' sample thumbnails are kept; other images are brand material.
    b.onResolve({ filter: /\.(png|jpg)$/ }, (args) =>
      args.path.includes("assets/design-systems/") ? null : { path: args.path, namespace: "empty" },
    );
    b.onResolve(
      { filter: /\?raw$/ },
      (args) =>
        sharedBabel(args) ?? {
          path: path.resolve(args.resolveDir, args.path.slice(0, -4)),
          namespace: "raw",
        },
    );
    b.onLoad({ filter: /.*/, namespace: "empty" }, (args) => ({
      contents: /\.(png|jpg)$/.test(args.path) ? 'export default "";' : "",
      loader: "js",
    }));
    b.onLoad({ filter: /.*/, namespace: "raw" }, (args) => loadRaw(args.path));
    b.onLoad(
      {
        filter: /(?:\.tsx|[\\/](?:system-notifications|designs|source-edit-instrumentation)\.ts)$/,
      },
      (args) => {
        if (!args.path.startsWith(upstream)) return null;
        const source = rewrite(args.path, readFileSync(args.path, "utf8"));
        return {
          // Keep untrusted design HTML on a separate origin.
          contents: source.replace(/sandbox="allow-[^"]*"/g, 'sandbox="allow-scripts allow-forms"'),
          loader: args.path.endsWith(".tsx") ? "tsx" : "ts",
        };
      },
    );
    b.onResolve({ filter: /^codesign:brand-thumbnails$/ }, () => ({
      path: "brand-thumbnails",
      namespace: "brand-thumbnails",
    }));
    b.onLoad({ filter: /.*/, namespace: "brand-thumbnails" }, () => {
      const directory = "assets/design-systems";
      const files = readdirSync(path.join(renderer, directory)).filter((file) => /^[a-z0-9-]+\.png$/u.test(file)).sort();
      const imports = files.map((file, i) => `import thumb${i} from "./${directory}/${file}";`);
      const entries = files.map((file, i) => `"../../${directory}/${file}": thumb${i}`);
      return {
        contents: `${imports.join("\n")}\nexport const thumbnailModules = {${entries.join(",")}};`,
        resolveDir: renderer,
        loader: "js",
      };
    });
    b.onResolve({ filter: /^codesign:styles$/ }, () => ({ path: "styles", namespace: "styles" }));
    b.onLoad({ filter: /.*/, namespace: "styles" }, () => ({
      contents: "__CODESIGN_STYLES__",
      loader: "text",
    }));
  },
};

/** Upstream's main-process logic, bundled for the add-on's server: no Electron, no shared globals. */
const serverPlugin = {
  name: "codesign-server",
  setup(b) {
    b.onResolve({ filter: /^codesign:builtin-brand-systems$/ }, () => ({
      path: "builtin-brand-systems",
      namespace: "builtin-brand-systems",
    }));
    b.onLoad({ filter: /.*/, namespace: "builtin-brand-systems" }, () => {
      const directory = path.join(upstream, "apps/desktop/resources/templates/brand-refs");
      const manifest = readFileSync(path.join(directory, "manifest.json"), "utf8");
      const files = { "manifest.json": manifest };
      for (const { slug, path: file } of JSON.parse(manifest).brands) {
        if (!/^[a-z0-9-]+$/u.test(slug) || file !== `${slug}/DESIGN.md`) {
          throw new Error(`Unexpected built-in design system path: ${file}`);
        }
        for (const name of ["DESIGN.md", "App.jsx"]) {
          const relative = `${slug}/${name}`;
          files[relative] = readFileSync(path.join(directory, relative), "utf8");
        }
      }
      return { contents: JSON.stringify(files), loader: "json" };
    });
    // The preview uses the weighted text estimator. Agent transcript estimation has no Pi host here.
    const tokenEstimate = path.join(upstream, "packages/core/src/token-estimate.ts");
    b.onResolve({ filter: /^@earendil-works\/pi-coding-agent$/ }, (args) =>
      args.importer === tokenEstimate ? { path: "pi-token-baseline", namespace: "pi-token-baseline" } : null,
    );
    b.onLoad({ filter: /.*/, namespace: "pi-token-baseline" }, () => ({
      contents: "export function estimateTokens() { return 0; }",
      loader: "js",
    }));
    // The core package's entry point is its whole agent runtime; the add-on needs two check
    // constants and the token readers the design-system library imports.
    b.onResolve({ filter: /^@open-codesign\/core$/ }, () => ({
      path: "core",
      namespace: "core-subset",
    }));
    b.onLoad({ filter: /.*/, namespace: "core-subset" }, () => ({
      contents: [
        'export { LAYOUT_WARNING_SOURCE } from "./tools/done";',
        'export { MAX_LAYOUT_ISSUES } from "./tools/preview";',
        'export { extractFromCssVarsText } from "./brand/cssVarExtractor";',
        'export { mapTokensToDesignFields } from "./brand/designFields";',
        'export { importDtcgJson } from "./brand/dtcgImporter";',
        'export { extractFromTailwindConfig } from "./brand/tailwindExtractor";',
      ].join("\n"),
      resolveDir: path.join(upstream, "packages/core/src"),
      loader: "ts",
    }));
    b.onResolve({ filter: /^@open-codesign\// }, (args) => ({ path: workspacePackage(args.path) }));
    b.onResolve({ filter: /^\.\.\/upstream\// }, (args) =>
      b.resolve(`./${args.path.slice("../upstream/".length)}`, {
        kind: args.kind,
        resolveDir: upstream,
      }),
    );
    b.onResolve(
      { filter: /\?raw$/ },
      (args) =>
        sharedBabel(args) ?? {
          path: path.resolve(args.resolveDir, args.path.slice(0, -4)),
          namespace: "raw",
        },
    );
    b.onLoad({ filter: /.*/, namespace: "raw" }, (args) => loadRaw(args.path));
    withoutBrowserDownloads(b);
    // Document previews only use Electron for thumbnails, which the add-on does not ask for.
    b.onResolve({ filter: /(^|\/)electron-runtime$/ }, () => ({
      path: path.join(here, "no-electron.js"),
    }));
    // Nothing in the server may reach Electron; a bundle that needs it fails here.
    b.onResolve({ filter: /^electron$/ }, (args) => ({
      errors: [{ text: `Electron is not available to the add-on server (from ${args.importer})` }],
    }));
  },
};

/** Splits CSS into its top-level rules and statements. */
function topLevel(css) {
  const parts = [];
  let depth = 0;
  let start = 0;
  let quote = "";
  for (let i = 0; i < css.length; i += 1) {
    const c = css[i];
    if (quote) {
      if (c === "\\") i += 1;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "/" && css[i + 1] === "*") i = css.indexOf("*/", i + 2) + 1;
    else if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (depth === 0) {
        parts.push(css.slice(start, i + 1));
        start = i + 1;
      }
    } else if (c === ";" && depth === 0) {
      parts.push(css.slice(start, i + 1));
      start = i + 1;
    }
  }
  return parts.map((part) => part.replace(/\/\*[\s\S]*?\*\//g, "").trim()).filter(Boolean);
}

/** Confines every upstream rule to `.codesign-root`. */
function scope(css) {
  const global = [];
  const scoped = [];
  const visit = (rule) => {
    if (/^@(font-face|keyframes|property)\b/.test(rule)) global.push(rule);
    else if (/^@layer\b[^{]*;$/.test(rule) || /^@(import|source|charset)\b/.test(rule)) return;
    else if (/^@layer\b/.test(rule)) {
      topLevel(rule.slice(rule.indexOf("{") + 1, -1)).forEach(visit);
    } else if (rule.startsWith("@")) scoped.push(rule);
    else {
      const brace = rule.indexOf("{");
      const selector = rule
        .slice(0, brace)
        .replace(/:root\b|:host\b|\bhtml\b(?![-\w])|\bbody\b(?![-\w])|#root\b/g, ":scope")
        .replace(/(^|,)\s*\.dark(?![-\w])/g, "$1 :scope.dark");
      scoped.push(selector + rule.slice(brace));
    }
  };
  topLevel(css).forEach(visit);
  // The logo is brand material and is not shipped; hide the empty image.
  scoped.push('img[src=""] { display: none; }');
  return `${global.join("\n")}\n@scope (.codesign-root) {\n${scoped.join("\n")}\n}\n`;
}

async function compileStyles() {
  const { compile } = require("@tailwindcss/node");
  const { Scanner } = require("@tailwindcss/oxide");
  // Tokens first, then Tailwind, then upstream's own sheets, as its main.tsx does.
  const input = [
    readFileSync(path.join(upstream, "packages/ui/src/tokens.css"), "utf8"),
    '@import "tailwindcss";',
    ...[...stylesheets].map((file) =>
      readFileSync(file, "utf8").replace(/^@(import|source)\b[^;]*;/gm, ""),
    ),
    readFileSync(ui("amble-look.css"), "utf8"),
  ].join("\n");
  const compiler = await compile(input, { base: here, onDependency: () => {} });
  const scanner = new Scanner({
    sources: [renderer, path.join(upstream, "packages/ui/src"), path.join(root, "ui-src")].map(
      (base) => ({ base, pattern: "**/*.tsx", negated: false }),
    ),
  });
  return compiler.build(scanner.scan());
}

const outfile = path.join(root, "client/codesign/generated/ui.cjs");
mkdirSync(path.dirname(outfile), { recursive: true });
const result = await build({
  entryPoints: [ui("entry.tsx")],
  bundle: true,
  write: false,
  metafile: true,
  format: "cjs",
  platform: "browser",
  target: "es2020",
  jsx: "automatic",
  minify: true,
  legalComments: "eof",
  nodePaths: [modules],
  external: ["react", "react/jsx-runtime"],
  loader: { ".png": "dataurl" },
  define: {
    "process.env.NODE_ENV": '"production"',
    // Each instance is loaded with its own bridge instead of sharing a global.
    "window.codesign": "__amble.api",
    "import.meta.env.DEV": "false",
    "import.meta.env.PROD": "true",
    // Upstream's Vite config injects its own version.
    __APP_VERSION__: JSON.stringify(
      JSON.parse(readFileSync(path.join(upstream, "apps/desktop/package.json"), "utf8")).version,
    ),
  },
  plugins: [plugin],
});
/** The licence texts of everything inside the generated file travel beside it. */
function notices(inputs) {
  const packages = new Set([path.join(modules, "tailwindcss")]);
  for (const input of Object.keys(inputs)) {
    const parts = path.resolve(input).split(path.sep);
    const at = parts.lastIndexOf("node_modules");
    if (at < 0) continue;
    const size = parts[at + 1]?.startsWith("@") ? 3 : 2;
    packages.add(parts.slice(0, at + size).join(path.sep));
  }
  const licence = (directory) =>
    readdirSync(directory)
      .filter((file) => /^(licen[cs]e|notice|copying)/i.test(file))
      .map((file) => readFileSync(path.join(directory, file), "utf8").trim())
      .join("\n\n");
  const sections = [`Open CoDesign ${pin.tag} (${pin.repository}, ${pin.commit})\n\n${licence(upstream)}`];
  for (const directory of [...packages].sort()) {
    const manifest = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8"));
    sections.push(
      `${manifest.name} ${manifest.version} (${manifest.license ?? "see below"})\n\n${licence(directory)}`,
    );
  }
  for (const name of [...vendoredUsed].sort()) {
    const [title, owner] = VENDORED[name];
    const directory = path.join(modules, owner);
    sections.push(`${title}, vendored by upstream as ${name}\n\n${licence(directory)}`);
  }
  return `${sections.join(`\n\n${"-".repeat(72)}\n\n`)}\n`;
}

const css = scope(await compileStyles());
const code = result.outputFiles[0].text.replace('"__CODESIGN_STYLES__"', () => JSON.stringify(css));
if (code === result.outputFiles[0].text) throw new Error("Style placeholder was not found");
// Only the development-server frame may keep its own origin, and only in that one place.
const previewCode = code.split(DEV_SERVER_SANDBOX);
if (previewCode.length !== 2) throw new Error("The development server preview was not rewritten");
if (
  /allow-same-origin(?! allow-)[^"']*allow-scripts|"allow-[^"]*allow-same-origin[^"]*"/.test(
    previewCode.join(""),
  )
) {
  throw new Error("A preview sandbox still grants same-origin");
}
if (/(window|globalThis)\??\.codesign\b/.test(code)) {
  throw new Error("The interface still reads a shared window.codesign");
}
// Wrapped so requiring the file is cheap and runs nothing until Design is opened.
writeFileSync(
  outfile,
  `// Generated by tools/codesign-ui/build.mjs from Open CoDesign. Do not edit or commit.\nexports.load = function (__amble) {\nvar module = { exports: {} };\nvar exports = module.exports;\n${code}\nreturn module.exports;\n};\n`,
);
console.log(
  `ui.js ${(code.length / 1024).toFixed(0)} kB, styles ${(css.length / 1024).toFixed(0)} kB`,
);

/** The one copy of Babel that the interface and the server bundles require. */
async function writeSharedBabel() {
  if (!babelSource) throw new Error("No bundle asked for Babel, so the shared copy would be stale");
  const transform = esbuild.transform ?? esbuild.default.transform;
  const module = await transform(readFileSync(babelSource, "utf8"), {
    loader: "text",
    format: "cjs",
    minify: true,
  });
  const directory = path.join(root, "shared/codesign/generated");
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    path.join(directory, "babel.cjs"),
    `// Generated by tools/codesign-ui/build.mjs from @babel/standalone. Do not edit or commit.\n${module.code}`,
  );
}

/** pptxgenjs ships with upstream's own fixes; apply the same patch before bundling it. */
function patchPptxgenjs() {
  const directory = path.join(modules, "pptxgenjs");
  const patch = path.join(upstream, "patches/pptxgenjs@4.0.1.patch");
  // Keep git from resolving the patch paths against an enclosing repository.
  const env = { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(directory) };
  const git = (...args) =>
    execFileSync("git", ["apply", ...args, patch], { cwd: directory, env, stdio: "pipe" });
  try {
    git("--reverse", "--check");
  } catch {
    git();
  }
}

/** The files in core-src/ become server/codesign/generated/core.cjs, built from upstream's own logic. */
async function buildServer() {
  patchPptxgenjs();
  const sources = path.join(root, "core-src");
  const out = path.join(root, "server/codesign/generated");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // One bundle, one namespace per file, so what they share is carried once.
  const entry = readdirSync(sources)
    .filter((name) => /^[\w-]+\.ts$/.test(name) && !name.endsWith(".d.ts"))
    .map((name) => {
      const file = name.slice(0, -3);
      const namespace = file.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
      return `export * as ${namespace} from "./${file}";`;
    });
  const built = await build({
    stdin: { contents: entry.join("\n"), resolveDir: sources, loader: "ts" },
    bundle: true,
    write: false,
    metafile: true,
    format: "cjs",
    platform: "node",
    target: "node22",
    minify: true,
    legalComments: "eof",
    nodePaths: [modules],
    define: {
      "process.env.NODE_ENV": '"production"',
      // ws's optional native speed-ups are not shipped with the add-on.
      "process.env.WS_NO_BUFFER_UTIL": '"1"',
      "process.env.WS_NO_UTF_8_VALIDATE": '"1"',
      // Vite replaces this at upstream's build time.
      "import.meta.url": "__codesignModuleUrl",
    },
    // The host evaluates the add-on's bundle, where there may be no file name.
    banner: {
      js: 'const __codesignModuleUrl = require("node:url").pathToFileURL(typeof __filename === "string" ? __filename : process.execPath).href;',
    },
    plugins: [serverPlugin],
  });
  writeFileSync(
    path.join(out, "core.cjs"),
    `// Generated by tools/codesign-ui/build.mjs from Open CoDesign. Do not edit or commit.\n${built.outputFiles[0].text}`,
  );
  console.log(`server/core.cjs ${(built.outputFiles[0].text.length / 1024).toFixed(0)} kB`);
  return built.metafile.inputs;
}

/** Presets are tens of megabytes of text and the package has a size limit, so it ships them gzipped. */
function compressPresets() {
  const presets = path.join(root, "presets");
  const { items } = JSON.parse(readFileSync(path.join(presets, "index.json"), "utf8"));
  for (const { kind, id } of items) {
    const file = path.join(presets, kind, `${id}.json`);
    writeFileSync(`${file}.gz`, gzipSync(readFileSync(file), { level: 9 }));
  }
  console.log(`presets compressed: ${items.length}`);
}

compressPresets();
const serverInputs = await buildServer();
await writeSharedBabel();
writeFileSync(
  path.join(path.dirname(outfile), "THIRD-PARTY-NOTICES.txt"),
  notices({ ...result.metafile.inputs, ...serverInputs }),
);
