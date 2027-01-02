/**
 * Installs the plugin from Git with an installed Amble desktop app's own CLI and uses it there. The app gets
 * its own home, profile and port, and an environment built from an allow list, so it cannot reach
 * anyone's daemon or credentials. CI copies this file into app/packages/desktop/e2e/ of its Amble
 * checkout so that playwright, ws and the built client resolve.
 *
 *   node zz-design-desktop.mjs <app executable> <git source> <commit> <output directory> <mode>
 *
 * Mode `git-install` stops once the installed plugin's screen is open; `app` goes on to use it.
 */
import { spawn, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { inflateRawSync } from "node:zlib";
import { chromium } from "playwright";
import { WebSocket } from "ws";

/** The files of a zip archive (a PowerPoint file is one), read from its central directory. */
function readZip(buffer) {
  const files = new Map();
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("not a zip archive");
  let offset = buffer.readUInt32LE(end + 16);
  for (let index = buffer.readUInt16LE(end + 10); index > 0; index -= 1) {
    const method = buffer.readUInt16LE(offset + 10);
    const size = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
    const data = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(data, data + size);
    files.set(name, method === 8 ? inflateRawSync(raw) : raw);
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

const DECK_SLIDES = [
  ["Roadmap kickoff", "Ship the Windows build"],
  ["Budget review", "Spend stays under forty thousand"],
  ["Launch plan", "Announce on Tuesday morning"],
];
const DECK = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font-family:Arial,sans-serif}section{width:1280px;height:720px;padding:80px;box-sizing:border-box;background:#fff;color:#111}h1{font-size:64px}</style></head><body>${DECK_SLIDES.map(([title, line]) => `<section data-slide><h1>${title}</h1><p>${line}</p></section>`).join("")}</body></html>`;

const [executableArgument, source, ref, outArgument, mode] = process.argv.slice(2);
const executable = path.resolve(executableArgument);
const out = path.resolve(outArgument);
mkdirSync(out, { recursive: true });
const scratch = mkdtempSync(path.join(os.tmpdir(), "design-desktop-"));
const folder = (name) => {
  const made = path.join(scratch, name);
  mkdirSync(made, { recursive: true });
  return made;
};
const home = folder("amble-home");
const userData = folder("profile");
const userHome = folder("home");
const project = folder("design-desktop-project");
spawnSync("git", ["init", "--quiet"], { cwd: project });

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => (port === 6767 ? freePort().then(resolve, reject) : resolve(port)));
    });
  });
}

const port = await freePort();
const cdpPort = await freePort();
writeFileSync(
  path.join(home, "config.json"),
  JSON.stringify({
    version: 1,
    pluginsEnabled: true,
    daemon: {
      listen: `127.0.0.1:${port}`,
      relay: { enabled: false },
      mcp: { enabled: false, injectIntoAgents: false },
    },
  }),
);

// Only what a desktop program needs to start. No tokens, keys or Amble settings of the machine.
const ALLOWED = [
  "PATH",
  "Path",
  "PATHEXT",
  "SystemRoot",
  "SystemDrive",
  "windir",
  "ComSpec",
  "ProgramData",
  "ProgramFiles",
  "ProgramFiles(x86)",
  "ProgramW6432",
  "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE",
  "TEMP",
  "TMP",
  "TMPDIR",
  "LANG",
  "USER",
  "LOGNAME",
  "SHELL",
  "DISPLAY",
  "XAUTHORITY",
  "XDG_RUNTIME_DIR",
  "DBUS_SESSION_BUS_ADDRESS",
];
const env = Object.fromEntries(
  ALLOWED.filter((name) => process.env[name] !== undefined).map((name) => [
    name,
    process.env[name],
  ]),
);
// On Windows, Chrome (which the add-on launches) does not start if these name folders that do not
// exist as a profile: it hangs. Measured by probe-env.mjs. The runner is a throwaway machine, so the
// app gets its real profile variables; its own data, daemon and port stay isolated below.
if (process.platform === "win32") {
  for (const name of ["USERPROFILE", "APPDATA", "LOCALAPPDATA", "HOMEDRIVE", "HOMEPATH"]) {
    if (process.env[name] !== undefined) env[name] = process.env[name];
  }
}
Object.assign(env, {
  HOME: userHome,
  ...(process.platform === "win32"
    ? {}
    : { USERPROFILE: userHome, APPDATA: folder("appdata"), LOCALAPPDATA: folder("localappdata") }),
  AMBLE_HOME: home,
  PASEO_HOME: home,
  PASEO_LISTEN: `127.0.0.1:${port}`,
  PASEO_ELECTRON_USER_DATA_DIR: userData,
  PASEO_ELECTRON_FLAGS: `--remote-debugging-address=127.0.0.1 --remote-debugging-port=${cdpPort} --use-mock-keychain`,
});

/** Ends a run early; not a failure. */
class Stop extends Error {}
const results = { platform: process.platform, mode };
const save = () => writeFileSync(path.join(out, "results.json"), JSON.stringify(results, null, 2));
const log = [];
const app = spawn(executable, [], { env, detached: process.platform !== "win32" });
app.stdout.on("data", (chunk) => log.push(String(chunk)));
app.stderr.on("data", (chunk) => log.push(String(chunk)));

async function until(label, run, timeout = 90_000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await run();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${label}${last ? `: ${last}` : ""}`);
}

const stopApp = () => {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(app.pid), "/t", "/f"]);
  } else {
    try {
      process.kill(-app.pid, "SIGKILL");
    } catch {
      app.kill("SIGKILL");
    }
  }
};

// Every step has its own limit, so a call that never returns fails the run in minutes and says
// which step it was in, instead of running into the job's limit.
let watchdog;
function phase(name, minutes = 5) {
  clearTimeout(watchdog);
  console.error(new Date().toISOString(), "step:", name);
  watchdog = setTimeout(() => {
    results.hung = `${name}: no result after ${minutes} minutes`;
    console.error(results.hung);
    save();
    writeFileSync(path.join(out, "app.log"), log.join(""));
    stopApp();
    process.exit(1);
  }, minutes * 60_000);
}

// A frame that is being replaced, or never got a document, can leave a call into it unanswered,
// past the call's own timeout.
const bounded = (promise, ms = 5_000) =>
  Promise.race([
    promise,
    delay(ms, undefined, { ref: false }).then(() => {
      throw new Error("The frame did not answer");
    }),
  ]);

let page;
let client;
try {
  phase("start the app");
  const browser = await until("the debugging endpoint", () =>
    chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`),
  );
  page = await until("the app window", () =>
    browser
      .contexts()
      .flatMap((context) => context.pages())
      .find(
        (candidate) =>
          !candidate.url().startsWith("devtools:") && candidate.url() !== "about:blank",
      ),
  );
  results.appUrl = page.url();
  // What the app's content policy refuses, which the browser build does not show.
  const refused = new Set();
  page.on("console", (message) => {
    const directive = /Content Security Policy directive:? ['"]([a-z-]+)/u.exec(message.text());
    if (!directive) return;
    refused.add(directive[1]);
    results.policyRefused = [...refused];
  });
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});

  const { DaemonClient } = await import(
    pathToFileURL(path.resolve(import.meta.dirname, "../../client/dist/daemon-client.js")).href
  );
  const version = JSON.parse(
    readFileSync(path.resolve(import.meta.dirname, "../package.json"), "utf8"),
  ).version;
  client = await until("the app's own daemon", async () => {
    const made = new DaemonClient({
      url: `ws://127.0.0.1:${port}/ws`,
      clientId: "design-desktop-check",
      clientType: "cli",
      appVersion: version,
      webSocketFactory: (url, options) => new WebSocket(url, { headers: options?.headers }),
    });
    await made.connect();
    return made;
  });
  const created = await client.createWorkspace({ source: { kind: "directory", path: project } });
  if (!created.workspace) throw new Error(created.error ?? "No workspace");
  const scope = { projectId: created.workspace.projectId, workspaceId: created.workspace.id };
  const call = (method, input = {}) =>
    client.invokePluginRpc("amble-design", method, { ...scope, ...input });

  const skip = page.getByRole("button", { name: "Skip setup", exact: true });
  await skip.click({ timeout: 20_000 }).catch(() => {});
  phase("install the plugin");
  // The CLI the app ships, as `amble plugin install` runs it for a user.
  const resources =
    process.platform === "darwin"
      ? path.join(path.dirname(executable), "../Resources")
      : path.join(path.dirname(realpathSync(executable)), "resources");
  const cli = path.join(resources, "bin", process.platform === "win32" ? "paseo.cmd" : "paseo");
  const command = ["plugin", "install", source, "--ref", ref, "--host", `127.0.0.1:${port}`];
  const from = Date.now();
  // Not spawnSync: blocking this process for a slow install drops the daemon connection above.
  const install = await new Promise((resolve) => {
    const child =
      process.platform === "win32"
        ? spawn("cmd.exe", ["/d", "/c", cli, ...command], { env })
        : spawn(cli, command, { env });
    const output = { stdout: "", stderr: "", status: null, error: undefined };
    child.stdout.on("data", (chunk) => (output.stdout += chunk));
    child.stderr.on("data", (chunk) => (output.stderr += chunk));
    child.once("error", (error) => resolve({ ...output, error }));
    child.once("close", (status) => resolve({ ...output, status }));
  });
  results.gitInstall = {
    source: source.startsWith("file:") ? "local repository" : source,
    ref,
    seconds: (Date.now() - from) / 1000,
    exitCode: install.status,
  };
  writeFileSync(path.join(out, "install.log"), `${install.stdout}${install.stderr}`);
  save();
  if (install.status !== 0) {
    throw new Error(`Install failed: ${String(install.stderr || install.error).slice(-800)}`);
  }
  const sizeOf = (directory) =>
    readdirSync(directory, { recursive: true, withFileTypes: true }).reduce(
      (total, entry) =>
        entry.isFile() ? total + statSync(path.join(entry.parentPath, entry.name)).size : total,
      0,
    );
  const installed = path.join(home, "plugins");
  results.gitInstall.installedMegabytes = +(sizeOf(installed) / 1e6).toFixed(1);
  results.gitInstall.gitMegabytes = +(
    readdirSync(installed, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name === ".git")
      .reduce((total, entry) => total + sizeOf(path.join(entry.parentPath, entry.name)), 0) / 1e6
  ).toFixed(1);
  await page.getByRole("button", { name: "Allow", exact: true }).click({ timeout: 60_000 });
  results.installed = "ok";
  save();

  const empty = await call("list_design_artifacts");
  const html =
    '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:40px;font-family:sans-serif}</style></head><body><h1>Desktop check</h1><p>Made in CI.</p><p id="probe">Script blocked</p><p id="tweak">Tweak: first</p><script>document.getElementById("probe").textContent = "Script ran";const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{"label":"first"}/*EDITMODE-END*/;document.getElementById("tweak").textContent = "Tweak: " + TWEAK_DEFAULTS.label;addEventListener("message", (event) => { if (event.data && event.data.type === "codesign:tweaks:update") document.getElementById("tweak").textContent = "Tweak: " + event.data.tokens.label; });</script></body></html>';
  await call("create_design_artifact", {
    expectedRevision: empty.revision,
    title: "Desktop design",
    kind: "page",
    html,
  });
  const artifactId = (await call("list_design_artifacts")).artifacts[0].id;
  const root = page.locator(".codesign-root").first();

  await page
    .getByRole("button", { name: "Design", exact: true })
    .first()
    .click({ timeout: 30_000 });
  // The card, not its text: one copy of the text is for screen readers only and cannot be clicked.
  await root
    .getByRole("button", { name: /^Open Desktop design/u })
    .first()
    .click({ timeout: 90_000 });
  await delay(2000);
  await page.screenshot({ path: path.join(out, "studio.png") });
  results.studio = "ok";
  save();
  if (mode === "git-install") {
    // A call into the installed server code, including a built file.
    const exported = await call("export_design_document", { artifactId, format: "html" });
    results.exportedBytes = exported.bytes;
    const preset = await call("get_design_preset", { kind: "system", id: "claude" });
    results.preset = preset.preset.name;
    results.ok = true;
    throw new Stop();
  }

  // A preview in the app's separate web view is a page of its own, with the document in a frame of
  // that page, so frames come from every page. Its coordinates are the web view's, so a click on
  // the app window adds where the web view sits; with a plain iframe the offset is zero.
  const allFrames = () =>
    page
      .context()
      .browser()
      .contexts()
      .flatMap((context) => context.pages())
      .flatMap((p) => p.frames());
  // The frame or web view on top in the app window: the preview a person sees. Hidden previews and
  // thumbnails stay loaded, so no check may read just any frame that holds the design.
  const shownElement = async () => {
    const handle = await page.evaluateHandle(() => {
      let best = null;
      let area = 0;
      const walk = (root) => {
        for (const element of root.querySelectorAll("*")) {
          // A web view draws itself with an inner frame of its own; the web view is what is shown.
          if (element.shadowRoot && element.tagName !== "WEBVIEW") walk(element.shadowRoot);
          if (element.tagName !== "IFRAME" && element.tagName !== "WEBVIEW") continue;
          const { x, y, width, height } = element.getBoundingClientRect();
          if (width <= 200 || height <= 200 || width * height <= area) continue;
          if (element.getRootNode().elementFromPoint(x + width / 2, y + height / 2) !== element) {
            continue;
          }
          best = element;
          area = width * height;
        }
      };
      walk(document);
      return best;
    });
    return handle.asElement();
  };
  // That element's own document and the frames inside it. A web view is a page of its own, found by
  // the address it was given.
  const shownFrames = async () => {
    const element = await shownElement();
    if (!element) return [];
    const own = await element.contentFrame();
    const address = own ? null : await element.getAttribute("src");
    const roots = own ? [own] : allFrames().filter((frame) => frame.url() === address);
    return allFrames().filter((frame) => {
      for (let at = frame; at; at = at.parentFrame()) if (roots.includes(at)) return true;
      return false;
    });
  };
  // The heading of the check's design: its body has a 40px margin. A web view has its own
  // coordinates, so the point comes from the element that shows it.
  const headingOnScreen = async () => {
    const box = await (await shownElement())?.boundingBox();
    return box ? { x: box.x + 64, y: box.y + 58 } : null;
  };
  // For a failed step: every frame and web view in the app window, and every page's frames.
  const previewState = async () => ({
    elements: await page.evaluate(() => {
      const found = [];
      const walk = (root) => {
        for (const element of root.querySelectorAll("*")) {
          if (element.shadowRoot) walk(element.shadowRoot);
          if (element.tagName !== "IFRAME" && element.tagName !== "WEBVIEW") continue;
          const { x, y, width, height } = element.getBoundingClientRect();
          const hit = element.getRootNode().elementFromPoint(x + width / 2, y + height / 2);
          const src = (element.getAttribute("src") ?? "").slice(0, 80);
          found.push({ tag: element.tagName, src, x, y, width, height, hit: hit?.tagName ?? null });
        }
      };
      walk(document);
      return found;
    }),
    frames: allFrames().map((frame) => ({
      url: frame.url().slice(0, 80),
      parent: frame.parentFrame()?.url().slice(0, 80) ?? null,
    })),
    shown: (await shownFrames().catch(() => [])).map((frame) => frame.url().slice(0, 80)),
  });
  const inPreview = async (run) => {
    for (const frame of await shownFrames()) {
      const value = await bounded(run(frame)).catch(() => null);
      if (value) return value;
    }
    return null;
  };
  phase("comment");
  // Comments first: with an element selected for editing, a click is not a comment.
  try {
    await root.getByRole("button", { name: "index.html", exact: true }).first().click();
    await root.getByRole("button", { name: "Comment mode" }).first().click({ timeout: 15_000 });
    // The preview reloads after the file tab opens: wait until it stays put.
    let spot = { x: 0, y: 0 };
    await until("the preview to settle for the comment", async () => {
      const shows = await inPreview((frame) =>
        frame.getByRole("heading", { name: "Desktop check" }).isVisible(),
      );
      const found = shows ? await headingOnScreen() : null;
      const settled = found && found.x === spot.x && found.y === spot.y;
      if (found) spot = found;
      await delay(1000);
      return settled;
    });
    results.commentClick = {
      at: spot,
      shown: (await shownFrames()).map((frame) => frame.url().slice(0, 80)),
    };
    save();
    await page.screenshot({ path: path.join(out, "comment-before-click.png") });
    await page.mouse.click(spot.x, spot.y);
    const note = root.getByPlaceholder("Describe the change, or leave a note for yourself…");
    await note.waitFor({ timeout: 20_000 });
    await note.fill("A note written in the desktop app");
    await root.getByRole("button", { name: "Save comment" }).first().click();
    await until("the saved comment", async () =>
      JSON.stringify(await call("list_design_comments", { artifactId, status: "all" })).includes(
        "A note written in the desktop app",
      ),
    );
    await root
      .getByRole("button", { name: "Comment mode" })
      .first()
      .click()
      .catch(() => {});
    results.comment = "ok";
  } catch (error) {
    results.comment = String(error).slice(0, 500);
    results.previewState = await previewState().catch((failure) => String(failure).slice(0, 300));
    await page.screenshot({ path: path.join(out, "comment-failure.png") });
  }
  save();

  phase("element edit");
  // A failure here is recorded and the remaining checks still run.
  try {
    await root.getByRole("button", { name: "index.html", exact: true }).first().click();
    await root.getByRole("button", { name: "Expand inspector", exact: true }).click();
    await root.getByRole("tab", { name: "Element" }).click();
    // The preview reloads after the file tab opens: wait until the heading stays put.
    let point = { x: 0, y: 0 };
    await until("the heading to settle in the preview", async () => {
      const shows = await inPreview((frame) =>
        frame.getByRole("heading", { name: "Desktop check" }).isVisible(),
      );
      const found = shows ? await headingOnScreen() : null;
      const settled = found && found.x === point.x && found.y === point.y;
      if (found) point = found;
      await delay(1000);
      return settled;
    });
    let ran = false;
    for (const frame of await shownFrames()) {
      ran ||= await bounded(frame.getByText("Script ran").isVisible()).catch(() => false);
    }
    results.designScripts = ran ? "run" : "blocked";
    results.click = {
      point,
      onTop: await page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 300) ?? null,
        point,
      ),
    };
    const fields = root.locator('textarea, input:not([type]), input[type="text"]');
    const values = () => fields.evaluateAll((nodes) => nodes.map((node) => node.value));
    // A person clicks again when nothing is selected. The number of clicks is reported.
    let index;
    for (let clicks = 1; clicks <= 5 && !index; clicks += 1) {
      await page.mouse.click(point.x, point.y);
      results.click.clicks = clicks;
      index = await until(
        "the element's text in the inspector",
        async () => {
          const found = (await values()).indexOf("Desktop check");
          return found < 0 ? null : { found };
        },
        5_000,
      ).catch(() => undefined);
    }
    if (!index) throw new Error("Clicking the heading did not show its text in the inspector");
    await fields.nth(index.found).fill("Edited in the desktop app");
    await fields.nth(index.found).press("Control+Enter");
    await until("the saved edit", async () =>
      (await call("read_design_artifact", { artifactId })).html.includes(
        "Edited in the desktop app",
      ),
    );
    await page.screenshot({ path: path.join(out, "element-edit.png") });
    results.elementEdit = "ok";
    save();
  } catch (error) {
    results.elementEdit = String(error).slice(0, 500);
    await page.screenshot({ path: path.join(out, "failure.png") });
  }
  save();

  phase("tweaks");
  try {
    await root.getByRole("tab", { name: "Page" }).click({ timeout: 15_000 });
    const field = root.locator('input[type="text"]');
    const index = await until("the tweak control", async () => {
      const values = await field.evaluateAll((nodes) => nodes.map((node) => node.value));
      const found = values.indexOf("first");
      return found < 0 ? null : { found };
    });
    await field.nth(index.found).fill("second");
    await field.nth(index.found).press("Enter");
    // Live: the page itself heard the change. Saved: the design's own source holds it.
    await until("the page to show the tweak", () =>
      inPreview((frame) => frame.getByText("Tweak: second").isVisible()),
    );
    results.tweakLive = "ok";
    await until("the saved tweak", async () =>
      /"label":\s*"second"/u.test((await call("read_design_artifact", { artifactId })).html),
    );
    results.tweaks = "ok";
  } catch (error) {
    results.tweaks = String(error).slice(0, 500);
    await page.screenshot({ path: path.join(out, "tweaks-failure.png") });
  }
  save();

  phase("design check and PowerPoint export");
  // Timed, because the host ends an add-on call after 30 seconds and a first browser launch is slow.
  const timed = async (name, run) => {
    const from = Date.now();
    try {
      const value = await run();
      results[name] = { seconds: (Date.now() - from) / 1000, ...value };
      return true;
    } catch (error) {
      results[name] = { seconds: (Date.now() - from) / 1000, error: String(error).slice(0, 300) };
      return false;
    } finally {
      save();
    }
  };
  // `loadSeconds` is the part up to a loaded and settled page (browser start included); the rest of
  // `seconds` is the layout inspection, the screenshot and closing the browser.
  const check = async () => {
    const { status, metrics } = await call("check_design", { artifactId });
    return { status, loadSeconds: metrics.loadMs / 1000 };
  };
  const checked = await timed("selfCheck", check);
  await timed("selfCheckAgain", check);
  const exportDeck = async () => {
    const deck = await call("export_design_pptx", { artifactId, editable: true });
    writeFileSync(path.join(out, deck.fileName), Buffer.from(deck.base64, "base64"));
    return { bytes: deck.bytes, slides: deck.slides };
  };
  const first = await timed("editablePptx", exportDeck);
  const second = await timed("editablePptxAgain", exportDeck);

  phase("text in a deck of several slides");
  // A deck of several slides: each slide's own text must be in the file as real, editable text.
  try {
    const before = await call("list_design_artifacts");
    await call("create_design_artifact", {
      expectedRevision: before.revision,
      title: "Three slide deck",
      kind: "deck",
      html: DECK,
    });
    const deckId = (await call("list_design_artifacts")).artifacts.find(
      (item) => item.title === "Three slide deck",
    ).id;
    const exported = await call("export_design_pptx", { artifactId: deckId, editable: true });
    const files = readZip(Buffer.from(exported.base64, "base64"));
    const slides = [...files.keys()].filter((name) => /^ppt\/slides\/slide\d+\.xml$/u.test(name));
    const text = (name) =>
      [
        ...files
          .get(name)
          .toString("utf8")
          .matchAll(/<a:t>([^<]*)<\/a:t>/gu),
      ]
        .map((found) => found[1])
        .join(" ");
    const perSlide = slides
      .sort((a, b) => Number(a.match(/\d+/u)[0]) - Number(b.match(/\d+/u)[0]))
      .map(text);
    results.pptxText = {
      slides: slides.length,
      perSlide: perSlide.map((item) => item.slice(0, 120)),
    };
    if (slides.length !== DECK_SLIDES.length) throw new Error(`${slides.length} slides`);
    DECK_SLIDES.forEach(([title, line], index) => {
      if (!perSlide[index].includes(title) || !perSlide[index].includes(line)) {
        throw new Error(`slide ${index + 1} lacks its text: ${perSlide[index]}`);
      }
      const others = DECK_SLIDES.filter((_, other) => other !== index).flat();
      if (others.some((item) => perSlide[index].includes(item))) {
        throw new Error(`slide ${index + 1} holds another slide's text`);
      }
    });
    results.pptxText.ok = true;
  } catch (error) {
    results.pptxText = { ...results.pptxText, ok: false, error: String(error).slice(0, 400) };
  }
  save();

  phase("development server preview");
  // Development server preview: the studio shows a page served from another origin on this computer.
  const devServer = http.createServer((request, response) => {
    response.setHeader("content-type", "text/html");
    const heading =
      request.url === "/second" ? "Second page of the dev server" : "Served by the dev server";
    response.end(`<!doctype html><title>dev</title><h1>${heading}</h1>`);
  });
  try {
    await new Promise((resolve) => devServer.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${devServer.address().port}/`;
    // Set in the studio itself, as a person would: it does not re-read a preview setting that was
    // changed behind its back. Each step is recorded, so a failure says where it stopped.
    const trail = [];
    results.devServer = { url, trail };
    const step = async (name, run) => {
      try {
        await run();
        trail.push(`${name}: ok`);
      } catch (error) {
        trail.push(`${name}: ${String(error).split("\n")[0].slice(0, 120)}`);
      }
    };
    // More than one studio can be mounted by now; the one on screen is the one to use.
    const live = () => page.locator(".codesign-root:visible").last();
    await step("Files tab", () =>
      live().getByRole("button", { name: "Files", exact: true }).first().click({ timeout: 15_000 }),
    );
    await step("preview options", () =>
      live()
        .getByRole("button", { name: /^Preview ·/u })
        .first()
        .click({ timeout: 15_000 }),
    );
    await step("connected URL mode", () =>
      live().locator("select").first().selectOption("connected-url", { timeout: 15_000 }),
    );
    await step("preview URL", async () => {
      const field = live().getByPlaceholder("localhost:5173");
      await field.fill(url, { timeout: 15_000 });
      await field.press("Enter");
    });
    await step("saved", () =>
      until(
        "the saved preview URL",
        async () => (await call("get_design_preview", { artifactId })).url === url,
        20_000,
      ),
    );
    await delay(1500);
    await page.screenshot({ path: path.join(out, "dev-3-files.png") });
    results.devServer.buttons = await live()
      .getByRole("button")
      .evaluateAll((nodes) =>
        nodes
          .map((node) => node.textContent?.trim() || node.getAttribute("aria-label") || "")
          .filter(Boolean)
          .slice(0, 60),
      )
      .catch(() => []);
    results.devServer.frames = allFrames().map((frame) => frame.url().slice(0, 80));
    const showing = (address, words) =>
      until(`"${words}" in the studio`, async () => {
        for (const frame of allFrames()) {
          if (frame.url() !== address) continue;
          if (await bounded(frame.getByText(words).isVisible()).catch(() => false)) return true;
        }
        return false;
      });
    await showing(url, "Served by the dev server");
    await page.screenshot({ path: path.join(out, "dev-server.png") });
    results.devServer.shown = true;
    // The studio's own save must not have failed, even if the address was stored anyway.
    results.devServer.saveError = await page
      .getByText("Could not update preview")
      .first()
      .isVisible();
    // Changed from outside, as an agent does, with the studio still open on the design.
    await call("set_design_preview", { artifactId, mode: "connected-url", url: `${url}second` });
    await showing(`${url}second`, "Second page of the dev server");
    await page.screenshot({ path: path.join(out, "dev-server-changed.png") });
    results.devServer.followedOutsideChange = true;
  } catch (error) {
    results.devServer = { ...results.devServer, shown: false, error: String(error).slice(0, 400) };
    await page.screenshot({ path: path.join(out, "dev-server-failure.png") }).catch(() => {});
  } finally {
    devServer.close();
    await call("set_design_preview", { artifactId, mode: "managed-file", url: null }).catch(
      () => {},
    );
  }
  save();

  phase("child page and local images");
  // A preview has no file server behind it, so the page and the files it names must be written into
  // it: a picture beside the design, and a child page that names the same picture from its folder.
  try {
    const file = (name, content) =>
      call("write_design_file", { artifactId, path: name, content });
    await file(
      "assets/dot.svg",
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#c6613f"/></svg>',
    );
    await file(
      "child/panel.html",
      `<!doctype html><h2 id="child">Child page</h2><img src="../assets/dot.svg" onload="document.getElementById('child').textContent='Child page shows its picture'">`,
    );
    const { revision } = await call("list_design_artifacts");
    await call("update_design_artifact", {
      artifactId,
      expectedRevision: revision,
      html: `<!doctype html><html><head><meta charset="utf-8"></head><body><h1 id="parent">Parent page</h1><img src="assets/dot.svg" onload="document.getElementById('parent').textContent='Parent page shows its picture'"><iframe src="child/panel.html" width="600" height="200"></iframe></body></html>`,
    });
    await page
      .locator(".codesign-root:visible")
      .last()
      .getByRole("button", { name: "index.html", exact: true })
      .first()
      .click({ timeout: 15_000 });
    for (const words of ["Parent page shows its picture", "Child page shows its picture"]) {
      await until(`"${words}" in the preview`, () =>
        inPreview((frame) => frame.getByText(words).isVisible()),
      );
    }
    results.childPage = "ok";
  } catch (error) {
    results.childPage = String(error).slice(0, 400);
    results.childPageState = await previewState().catch((failure) => String(failure).slice(0, 300));
  }
  await page.screenshot({ path: path.join(out, "child-page.png") }).catch(() => {});
  save();
  results.ok =
    results.childPage === "ok" &&
    results.elementEdit === "ok" &&
    results.designScripts === "run" &&
    results.comment === "ok" &&
    results.tweaks === "ok" &&
    checked &&
    first &&
    second &&
    results.pptxText?.ok === true &&
    results.devServer?.shown === true &&
    results.devServer?.saveError === false &&
    results.devServer?.followedOutsideChange === true;
} catch (error) {
  if (!(error instanceof Stop)) {
    results.error = String(error?.stack ?? error).slice(0, 2000);
    await page?.screenshot({ path: path.join(out, "failure.png") }).catch(() => {});
  }
} finally {
  phase("close the app", 2);
  save();
  writeFileSync(path.join(out, "app.log"), log.join(""));
  try {
    writeFileSync(path.join(out, "daemon.log"), readFileSync(path.join(home, "daemon.log")));
  } catch {
    // The daemon never started.
  }
  await client?.close().catch(() => {});
  stopApp();
  clearTimeout(watchdog);
}
console.log(JSON.stringify(results, null, 2));
process.exit(results.ok ? 0 : 1);
