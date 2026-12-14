// Prebundles Open CoDesign's interface (upstream/, v0.4.0) into one module for the add-on.
// The host's add-on compiler has no CSS or alias support, so both happen here.
//
// Upstream's source is not in this repository; point --upstream at a checkout of it.
//
//   node tools/codesign-ui/build.mjs --upstream <dir> [--esbuild <path to esbuild's main.js>]
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const option = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? path.resolve(process.argv[at + 1]) : null;
};
const upstream = option("--upstream") ?? path.join(root, "upstream");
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
  ["TopBar.tsx", "./ModelSwitcher", ui("stubs.tsx")],
  ["TopBar.tsx", "./LanguageToggle", ui("stubs.tsx")],
  ["TopBar.tsx", "./ThemeToggle", ui("stubs.tsx")],
  ["store.ts", "./store/slices/theme", ui("scoped-theme.ts")],
];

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
const REWRITES = {
  // Focus the artifact tab when an existing design has a readable preview.
  "designs.ts": [
    [
      /(canvasTabs: source\s+\? \[\.\.\.DEFAULT_CANVAS_TABS, \{ kind: .file., path: source\.path \}\]\s+: DEFAULT_CANVAS_TABS,\s+activeCanvasTab: )0/,
      "$1source ? 1 : 0",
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
  "PreviewPane.tsx": [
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
    [/^import /, 'import { usePreviewInspector } from "./AmblePreviewActions";\nimport '],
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
    ["'1px solid oklch(0.22 0.025 50 / 0.08)'", "'1px solid var(--color-border)'"],
    [/'oklch\(0\.22 0\.025 50 \/ 0\.2\)'/g, "'var(--color-text-muted)'"],
  ],
  "EmptyState.tsx": [['alt="Open CoDesign"', 'alt=""']],
  "system-notifications.ts": [["'Open CoDesign'", "'Amble Design'"]],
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
    b.onResolve({ filter: /\.(png|jpg)$/ }, (args) => ({ path: args.path, namespace: "empty" }));
    b.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: path.resolve(args.resolveDir, args.path.slice(0, -4)),
      namespace: "raw",
    }));
    b.onLoad({ filter: /.*/, namespace: "empty" }, (args) => ({
      contents: /\.(png|jpg)$/.test(args.path) ? 'export default "";' : "",
      loader: "js",
    }));
    // Two upstream frame files are left out for unclear provenance; they load as empty text.
    b.onLoad({ filter: /.*/, namespace: "raw" }, (args) => ({
      contents: existsSync(args.path) ? readFileSync(args.path, "utf8") : "",
      loader: "text",
    }));
    b.onLoad({ filter: /(?:\.tsx|[\\/](?:system-notifications|designs)\.ts)$/ }, (args) => {
      if (!args.path.startsWith(upstream)) return null;
      const source = rewrite(args.path, readFileSync(args.path, "utf8"));
      return {
        // Keep untrusted design HTML on a separate origin.
        contents: source.replace(/sandbox="allow-[^"]*"/g, 'sandbox="allow-scripts allow-forms"'),
        loader: args.path.endsWith(".tsx") ? "tsx" : "ts",
      };
    });
    b.onResolve({ filter: /^codesign:styles$/ }, () => ({ path: "styles", namespace: "styles" }));
    b.onLoad({ filter: /.*/, namespace: "styles" }, () => ({
      contents: "__CODESIGN_STYLES__",
      loader: "text",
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
  const sections = [`Open CoDesign v0.4.0 (OpenCoworkAI/open-codesign)\n\n${licence(upstream)}`];
  for (const directory of [...packages].sort()) {
    const manifest = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8"));
    sections.push(
      `${manifest.name} ${manifest.version} (${manifest.license ?? "see below"})\n\n${licence(directory)}`,
    );
  }
  return `${sections.join(`\n\n${"-".repeat(72)}\n\n`)}\n`;
}

writeFileSync(
  path.join(path.dirname(outfile), "THIRD-PARTY-NOTICES.txt"),
  notices(result.metafile.inputs),
);
const css = scope(await compileStyles());
const code = result.outputFiles[0].text.replace('"__CODESIGN_STYLES__"', () => JSON.stringify(css));
if (code === result.outputFiles[0].text) throw new Error("Style placeholder was not found");
if (
  /allow-same-origin(?! allow-)[^"']*allow-scripts|"allow-[^"]*allow-same-origin[^"]*"/.test(code)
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
