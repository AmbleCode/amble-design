import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** The headless browser Amble downloads with the add-on (`installFiles` in amble-plugin.json). */
export const BUNDLED_BROWSER_VERSION = "159.0.8154.112";

interface Places {
  pluginDirectory?: string | undefined;
  dataDirectory: string;
}

/** Unpacks the downloaded archive once and returns the browser, or null when there is none. */
export function bundledBrowser(
  places: Places,
  platform: NodeJS.Platform = process.platform,
): () => Promise<string | null> {
  let found: Promise<string | null> | null = null;
  const unpack = async (): Promise<string | null> => {
    if (!places.pluginDirectory) return null;
    const binary = platform === "win32" ? "chrome-headless-shell.exe" : "chrome-headless-shell";
    const root = path.join(places.dataDirectory, "browser");
    const target = path.join(root, BUNDLED_BROWSER_VERSION);
    const executable = path.join(target, binary);
    if (existsSync(executable)) return executable;
    const archive = path.join(places.pluginDirectory, "installed-files", "browser.tar.gz");
    if (!existsSync(archive)) return null;
    const staging = path.join(root, `.unpacking-${process.pid}`);
    await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    try {
      // Windows' own tar by full path: a GNU tar earlier on PATH reads "C:" as a remote host.
      const tar =
        platform === "win32"
          ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe")
          : "tar";
      await run(tar, ["-xzf", archive, "-C", staging], { timeout: 300_000, windowsHide: true });
      if (!existsSync(path.join(staging, binary))) return null;
      // Only one version is kept.
      for (const name of await readdir(root))
        if (!name.startsWith(".")) await rm(path.join(root, name), { recursive: true, force: true });
      await rename(staging, target);
      return executable;
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  };
  return () => {
    // A failure is not remembered: the next export tries again.
    found ??= unpack().catch(() => null);
    return found.then((result) => {
      if (!result) found = null;
      return result;
    });
  };
}

let shared: (() => Promise<string | null>) | null = null;

export function setBundledBrowser(places: Places): void {
  shared = bundledBrowser(places);
}

export function findBundledBrowser(): Promise<string | null> {
  return shared ? shared() : Promise.resolve(null);
}
