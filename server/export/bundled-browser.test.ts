import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import manifest from "../../amble-plugin.json";
import { BUNDLED_BROWSER_VERSION, bundledBrowser } from "./bundled-browser";

describe("the browser that arrives with the add-on", () => {
  let root = "";
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("is declared for each computer at the version the add-on unpacks", () => {
    expect(manifest.installFiles.map((file) => `${file.platform}-${file.arch ?? "any"}`)).toEqual([
      "linux-x64",
      "linux-arm64",
      "darwin-arm64",
      "darwin-x64",
      "win32-any",
    ]);
    for (const file of manifest.installFiles) {
      expect(file.name).toBe("browser.tar.gz");
      expect(file.url).toContain(BUNDLED_BROWSER_VERSION);
    }
  });

  it("is unpacked from the downloaded archive once", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "design-browser-"));
    const plugin = path.join(root, "plugin");
    const source = path.join(root, "source");
    await mkdir(path.join(plugin, "installed-files"), { recursive: true });
    await mkdir(source);
    const binary =
      process.platform === "win32" ? "chrome-headless-shell.exe" : "chrome-headless-shell";
    await writeFile(path.join(source, binary), "browser");
    // Relative paths: any tar, including a GNU one on Windows, reads them.
    execFileSync("tar", ["-czf", "plugin/installed-files/browser.tar.gz", "-C", "source", binary], {
      cwd: root,
    });
    const find = bundledBrowser({ pluginDirectory: plugin, dataDirectory: path.join(root, "data") });
    const executable = await find();
    expect(executable && (await readFile(executable, "utf8"))).toBe("browser");
    expect(await find()).toBe(executable);
  });

  it("is absent on an Amble that sent none", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "design-browser-"));
    expect(await bundledBrowser({ pluginDirectory: root, dataDirectory: root })()).toBeNull();
    expect(await bundledBrowser({ dataDirectory: root })()).toBeNull();
  });
});
