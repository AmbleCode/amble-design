/**
 * Diagnosis for Windows, where browser jobs hang inside the app: launches the installed browser with
 * the add-on's own puppeteer, over a pipe and over a port, and says how long each took.
 *
 *   node browser-probe.mjs <built server core.cjs> <output file>
 */
import { appendFileSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const [core, out] = process.argv.slice(2);
const { puppeteer } = createRequire(import.meta.url)(path.resolve(core)).checks;
// The flags the add-on launches with (server/checks/browser.ts).
const isolation = [
  "--proxy-server=http://127.0.0.1:1",
  "--proxy-bypass-list=<-loopback>",
  "--host-resolver-rules=MAP * ~NOTFOUND",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
];
// The whole list the add-on launches with, then the same without each of the network rules.
const full = [
  ...isolation,
  "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--disable-extensions",
  "--no-pings",
  "--use-mock-keychain",
  "--mute-audio",
];
// A page that asks for things from the internet, as the runtime's pages do (fonts, a CDN script).
const remote = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter"><script src="https://cdn.jsdelivr.net/npm/x@1/x.js"></script><img src="https://example.com/a.png"><h1>probe</h1>';
const proxyWith = (target) => full.map((a) => (a.startsWith("--proxy-server=") ? `--proxy-server=${target}` : a));
const variants = [
  { name: "REMOTE page, closed proxy 127.0.0.1:1", pipe: true, args: full, html: remote },
  { name: "REMOTE page, proxy 0.0.0.0:1", pipe: true, args: proxyWith("http://0.0.0.0:1"), html: remote },
  { name: "REMOTE page, proxy [::1]:1", pipe: true, args: proxyWith("http://[::1]:1"), html: remote },
  { name: "REMOTE page, no proxy rule", pipe: true, args: full.filter((a) => !a.startsWith("--proxy")), html: remote },
  { name: "pipe, full list", pipe: true, args: full },
  { name: "pipe, full list without proxy", pipe: true, args: full.filter((a) => !a.startsWith("--proxy")) },
  { name: "pipe, full list without resolver rule", pipe: true, args: full.filter((a) => !a.startsWith("--host-resolver")) },
  { name: "pipe, full list without webrtc", pipe: true, args: full.filter((a) => !a.includes("webrtc")) },
  { name: "pipe, isolated", pipe: true, args: isolation },
  { name: "pipe, plain", pipe: true, args: [] },
  { name: "port, isolated", pipe: false, args: isolation },
];
const executablePath = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];
const runtime = process.versions.electron ? "Amble.exe as Node" : "Node";
const only = Boolean(process.env.PROBE_ONLY);
for (const browserPath of only ? executablePath.slice(0, 1) : executablePath) {
  for (const { name, pipe, args, html } of only ? [{ name: process.env.PROBE_ONLY, pipe: true, args: full }] : variants) {
    const from = Date.now();
    let outcome = "ok";
    let browser;
    try {
      browser = await Promise.race([
        puppeteer.launch({
          executablePath: browserPath,
          headless: true,
          pipe,
          args,
          userDataDir: mkdtempSync(path.join(os.tmpdir(), "probe-")),
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("no answer in 20s")), 20_000)),
      ]);
      const launched = Date.now();
      const page = await browser.newPage();
      const opened = Date.now();
      await page.setContent(html ?? "<h1>probe</h1>", { waitUntil: "load", timeout: 40_000 });
      const loaded = Date.now();
      await page.screenshot({ type: "png" });
      outcome = `ok; launch ${(launched - from) / 1000}s, page ${(opened - launched) / 1000}s, content ${(loaded - opened) / 1000}s, screenshot ${(Date.now() - loaded) / 1000}s`;
      await browser.close();
    } catch (error) {
      outcome = String(error).slice(0, 200);
      browser?.process()?.kill();
    }
    const line = `${runtime} ${path.basename(browserPath)} ${name}: ${outcome} (${(Date.now() - from) / 1000}s)`;
    console.log(line);
    appendFileSync(out, `${line}\n`);
  }
}
process.exit(0);
