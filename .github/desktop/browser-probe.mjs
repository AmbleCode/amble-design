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
const { puppeteer } = createRequire(import.meta.url)(path.resolve(core));
const executablePath = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];
const runtime = process.versions.electron ? "Amble.exe as Node" : "Node";
for (const browserPath of executablePath) {
  for (const pipe of [true, false]) {
    const from = Date.now();
    let outcome = "ok";
    let browser;
    try {
      browser = await Promise.race([
        puppeteer.launch({
          executablePath: browserPath,
          headless: true,
          pipe,
          userDataDir: mkdtempSync(path.join(os.tmpdir(), "probe-")),
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("no answer in 20s")), 20_000)),
      ]);
      const page = await browser.newPage();
      await page.setContent("<h1>probe</h1>");
      await browser.close();
    } catch (error) {
      outcome = String(error).slice(0, 200);
      browser?.process()?.kill();
    }
    const line = `${runtime} ${path.basename(browserPath)} ${pipe ? "pipe" : "port"}: ${outcome} (${(Date.now() - from) / 1000}s)`;
    console.log(line);
    appendFileSync(out, `${line}\n`);
  }
}
process.exit(0);
