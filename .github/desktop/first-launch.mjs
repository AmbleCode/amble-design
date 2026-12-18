/**
 * A hosted runner has never started its browser, and that first start takes many times longer than
 * any later one (5 to 20 seconds on windows-2025 against about 0.3, run 49846049751 and earlier).
 * The design check was that first start, so its time came close to the host's 30 second limit for
 * reasons that belong to the runner. This starts the browser before the app check does, twice, and
 * says how long each start took, so the cost stays visible.
 *
 *   node first-launch.mjs <built server core.cjs> <output file>
 */
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const [core, out] = process.argv.slice(2);
const { puppeteer } = createRequire(import.meta.url)(path.resolve(core)).checks;
// The browser the add-on would pick on these runners (server/export/browser.ts).
const executablePath = {
  win32: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  linux: "/usr/bin/google-chrome-stable",
}[process.platform];
if (!existsSync(executablePath)) throw new Error(`No browser at ${executablePath}`);
mkdirSync(path.dirname(out), { recursive: true });

for (const start of ["first", "second"]) {
  const profile = mkdtempSync(path.join(os.tmpdir(), "first-launch-"));
  const from = Date.now();
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    pipe: true,
    userDataDir: profile,
    timeout: 120_000,
    args: ["--disable-gpu", "--no-first-run", "--no-default-browser-check", "--use-mock-keychain"],
  });
  const launched = Date.now();
  const page = await browser.newPage();
  await page.setContent("<h1>first launch</h1>", { waitUntil: "load" });
  await page.screenshot({ type: "png" });
  const drawn = Date.now();
  await browser.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  const line = `${process.platform} ${start} start: launch ${(launched - from) / 1000}s, page and screenshot ${(drawn - launched) / 1000}s, close ${(Date.now() - drawn) / 1000}s`;
  console.log(line);
  appendFileSync(out, `${line}\n`);
}
