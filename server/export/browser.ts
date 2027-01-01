import { access, constants } from "node:fs/promises";
import path from "node:path";
import { findBundledBrowser } from "./bundled-browser";

export interface BrowserInfo {
  /** Absolute path of the executable. Never sent to the client; only `name` is. */
  executable: string;
  /** Human name such as "Google Chrome". */
  name: string;
}

export interface BrowserProbe {
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  isExecutable(file: string): Promise<boolean>;
}

const LINUX_NAMES: readonly { binary: string; name: string }[] = [
  { binary: "google-chrome-stable", name: "Google Chrome" },
  { binary: "google-chrome", name: "Google Chrome" },
  { binary: "chromium", name: "Chromium" },
  { binary: "chromium-browser", name: "Chromium" },
  { binary: "microsoft-edge-stable", name: "Microsoft Edge" },
  { binary: "microsoft-edge", name: "Microsoft Edge" },
  { binary: "brave-browser", name: "Brave" },
];

/**
 * Where a Chromium-family browser usually lives, most preferred first. Pure so it can be tested.
 * `LYRE_DESIGN_BROWSER` names an executable explicitly and always wins.
 */
export function browserCandidates(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
): BrowserInfo[] {
  const list: BrowserInfo[] = [];
  const explicit = env.LYRE_DESIGN_BROWSER?.trim();
  if (explicit) {
    // The platform asked about decides the path style, not the one running this.
    const { basename } = platform === "win32" ? path.win32 : path.posix;
    list.push({ executable: explicit, name: basename(explicit).replace(/\.exe$/iu, "") });
  }

  if (platform === "win32") {
    const roots = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(
      (root): root is string => Boolean(root),
    );
    const relative: [string, string][] = [
      ["Google\\Chrome\\Application\\chrome.exe", "Google Chrome"],
      ["Microsoft\\Edge\\Application\\msedge.exe", "Microsoft Edge"],
      ["Chromium\\Application\\chrome.exe", "Chromium"],
      ["BraveSoftware\\Brave-Browser\\Application\\brave.exe", "Brave"],
    ];
    for (const [file, name] of relative) {
      for (const root of roots) list.push({ executable: path.win32.join(root, file), name });
    }
  } else if (platform === "darwin") {
    const bases = ["/Applications", env.HOME ? `${env.HOME}/Applications` : ""].filter(Boolean);
    const apps: [string, string][] = [
      ["Google Chrome.app/Contents/MacOS/Google Chrome", "Google Chrome"],
      ["Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "Microsoft Edge"],
      ["Chromium.app/Contents/MacOS/Chromium", "Chromium"],
      ["Brave Browser.app/Contents/MacOS/Brave Browser", "Brave"],
    ];
    for (const [file, name] of apps) {
      for (const base of bases) list.push({ executable: `${base}/${file}`, name });
    }
  } else {
    const directories = (env.PATH ?? "").split(":").filter(Boolean);
    for (const { binary, name } of LINUX_NAMES) {
      for (const directory of [
        ...directories,
        "/usr/bin",
        "/usr/local/bin",
        "/opt/google/chrome",
      ]) {
        list.push({ executable: path.posix.join(directory, binary), name });
      }
    }
  }
  const seen = new Set<string>();
  return list.filter((item) =>
    seen.has(item.executable) ? false : (seen.add(item.executable), true),
  );
}

const realProbe: BrowserProbe = {
  get platform() {
    return process.platform;
  },
  get env() {
    return process.env;
  },
  async isExecutable(file) {
    try {
      await access(file, process.platform === "win32" ? constants.F_OK : constants.X_OK);
      return true;
    } catch {
      return false;
    }
  },
};

/**
 * The first installed Chromium-family browser, else the one that arrived with the add-on, else
 * null. Never downloads one.
 */
export async function findBrowser(probe: BrowserProbe = realProbe): Promise<BrowserInfo | null> {
  for (const candidate of browserCandidates(probe.platform, probe.env)) {
    if (await probe.isExecutable(candidate.executable)) return candidate;
  }
  const bundled = probe === realProbe ? await findBundledBrowser() : null;
  return bundled ? { executable: bundled, name: "Chromium" } : null;
}
