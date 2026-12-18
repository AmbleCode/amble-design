/**
 * Runs browser-probe.mjs with the environment the desktop check gives the app (an allow list, a
 * made-up home), plus any extra variable names given after the output file, taken from the real
 * environment. Tells which variable Chrome needs on Windows.
 *
 *   node probe-env.mjs <core.cjs> <output file> <label> [extra variable names...]
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const [core, out, label, ...extra] = process.argv.slice(2);
const ALLOWED = [
  "PATH", "Path", "PATHEXT", "SystemRoot", "SystemDrive", "windir", "ComSpec", "ProgramData",
  "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE", "TEMP", "TMP", "TMPDIR", "LANG", "USER", "LOGNAME", "SHELL",
  "DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR",
];
const scratch = mkdtempSync(path.join(os.tmpdir(), "probe-env-"));
const folder = (name) => {
  const made = path.join(scratch, name);
  mkdirSync(made, { recursive: true });
  return made;
};
const env = Object.fromEntries(
  [...ALLOWED, ...extra].filter((name) => process.env[name] !== undefined).map((name) => [name, process.env[name]]),
);
const home = folder("home");
if (!extra.includes("USERPROFILE")) Object.assign(env, { HOME: home, USERPROFILE: home });
if (!extra.includes("APPDATA")) env.APPDATA = folder("appdata");
if (!extra.includes("LOCALAPPDATA")) env.LOCALAPPDATA = process.env.LOCALAPPDATA;
env.PROBE_ONLY = label;
const result = spawnSync(process.execPath, [path.resolve(import.meta.dirname, "browser-probe.mjs"), core, out], {
  env,
  encoding: "utf8",
  timeout: 60_000,
});
process.stdout.write(`${result.stdout}${result.stderr}`);
