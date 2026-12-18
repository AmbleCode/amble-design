import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findBrowser } from "../export/browser";
import { inlineDesignFiles, renderEditablePptx, slideSelector } from "../export/pptx-native";
import { browserEnv, guardLaunch, ISOLATION_ARGS, withBrowser } from "./browser";
import { loadChecksCore, type LaunchOptions, type Puppeteer } from "./core";
import { routeRequest, runDesignPreview, type PreviewReport } from "./preview";
import { runtimeFindings } from "./tools";
import { createVirtualFs } from "./virtual-fs";

function fakePuppeteer() {
  const launched: LaunchOptions[] = [];
  const puppeteer: Puppeteer = {
    launch: (options) => {
      launched.push(options);
      return Promise.resolve({} as never);
    },
  };
  return { puppeteer, launched };
}

describe("isolated browser launch", () => {
  it("strips unsafe switches, uses a pipe and adds the isolation switches once", async () => {
    const { puppeteer, launched } = fakePuppeteer();
    const slot = guardLaunch(puppeteer);
    expect(guardLaunch(puppeteer)).toBe(slot);
    await puppeteer.launch({
      headless: false,
      args: ["--no-sandbox", "--remote-debugging-port=9222", "--disable-web-security", "--foo"],
    });
    expect(launched).toHaveLength(1);
    expect(launched[0]).toMatchObject({ headless: true, pipe: true });
    expect(launched[0]!.args).toEqual(["--foo", ...ISOLATION_ARGS]);
  });

  it("keeps a caller's own abort signal", async () => {
    const { puppeteer, launched } = fakePuppeteer();
    guardLaunch(puppeteer).signal = new AbortController().signal;
    const own = new AbortController().signal;
    await puppeteer.launch({ signal: own });
    expect(launched[0]!.signal).toBe(own);
  });

  it("gives the browser its own home, application-data and temporary folders in the job's profile", async () => {
    const hostile = {
      USERPROFILE: "Z:\\no\\such\\profile",
      HOME: "/no/such/home",
      APPDATA: "Z:\\no\\such\\roaming",
      LOCALAPPDATA: "Z:\\no\\such\\local",
      HOMEDRIVE: "Z:",
      HOMEPATH: "\\no\\such",
      TEMP: "Z:\\no\\such\\temp",
    };
    const saved = Object.fromEntries(Object.keys(hostile).map((key) => [key, process.env[key]]));
    Object.assign(process.env, hostile);
    try {
      const seen: LaunchOptions[] = [];
      const puppeteer: Puppeteer = {
        launch: (options) => {
          seen.push(options);
          return Promise.resolve({ close: () => Promise.resolve() } as never);
        },
      };
      await withBrowser({ puppeteer, executable: "chrome", timeoutMs: 5_000 }, () =>
        Promise.resolve(),
      );
      const env = seen[0]!.env!;
      const profile = seen[0]!.userDataDir!;
      for (const key of ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP"]) {
        expect(path.relative(profile, env[key]!).startsWith("..")).toBe(false);
        expect(env[key]).not.toContain("no");
      }
      expect(env.APPDATA).not.toBe(env.LOCALAPPDATA);
      // Variables that are not about the profile are left alone.
      expect(env.PATH ?? env.Path).toBe(process.env.PATH ?? process.env.Path);
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("builds that environment from any profile folder", () => {
    const profile = path.resolve("profile-folder");
    const env = browserEnv(profile, { PATH: "x", USERPROFILE: "elsewhere" });
    expect(env.PATH).toBe("x");
    expect(env.USERPROFILE).toBe(path.join(profile, "home"));
    expect(env.LOCALAPPDATA).toBe(path.join(profile, "home", "AppData", "Local"));
  });

  it("serves only the document and its own files", () => {
    expect(routeRequest("http://design.invalid/index.html")).toEqual({ kind: "document" });
    expect(routeRequest("http://design.invalid/img/a%20b.png")).toEqual({
      kind: "file",
      path: "img/a b.png",
    });
    for (const url of [
      "http://localhost:6767/",
      "http://127.0.0.1/",
      "ws://design.invalid/socket",
      "file:///etc/passwd",
      "https://example.com/x.js",
    ]) {
      expect(routeRequest(url)).toEqual({ kind: "blocked" });
    }
  });
});

describe("design helpers", () => {
  it("inlines the design's own files and leaves other references alone", () => {
    const files = new Map([["a.png", new Uint8Array([1, 2, 3])]]);
    const html = inlineDesignFiles(
      '<img src="./a.png"><a href="https://example.com">x</a><style>b{background:url(a.png)}</style>',
      files,
    );
    expect(html).toContain('src="data:image/png;base64,AQID"');
    expect(html).toContain('url("data:image/png;base64,AQID")');
    expect(html).toContain('href="https://example.com"');
  });

  it("names the slide elements of a deck only", () => {
    expect(slideSelector("<section>a</section><section>b</section>")).toBe("section");
    expect(slideSelector("<main>page</main>")).toBeUndefined();
  });

  it("turns a report into errors and warnings", () => {
    const report = {
      consoleErrors: [
        { level: "error", message: "boom", line: 2 },
        { level: "warn", message: "careful" },
      ],
      assetErrors: [{ url: "a.png", status: 404 }],
      layoutWarnings: [],
      notes: [],
    } as unknown as PreviewReport;
    const { errors, warnings } = runtimeFindings(report);
    expect(errors.map((entry) => entry.message)).toEqual(["boom", "resource failed: a.png"]);
    expect(warnings.map((entry) => entry.message)).toEqual(["careful"]);
  });

  it("records only what was written", () => {
    const fs = createVirtualFs([["index.html", "a"]]);
    fs.create("ui_kits/k/index.html", "b");
    expect([...fs.written.keys()]).toEqual(["ui_kits/k/index.html"]);
    expect(fs.listDir("ui_kits")).toEqual(["ui_kits/k/index.html"]);
  });
});

const built = existsSync(new URL("../codesign/generated/core.cjs", import.meta.url));

describe.skipIf(!built)("with a real browser", () => {
  it("takes a screenshot, reports console errors and refuses localhost", async () => {
    const browser = await findBrowser();
    if (!browser) return;
    const report = await runDesignPreview(loadChecksCore(), browser.executable, {
      html: '<h1>Hi</h1><script>console.error("boom"); fetch("http://127.0.0.1:6767/").catch(() => {});</script>',
    });
    expect(report.screenshot?.length).toBeGreaterThan(100);
    expect(report.consoleErrors.map((entry) => entry.message)).toContain("boom");
    expect(report.blockedRemote).toContain("http://127.0.0.1:6767/");
  }, 60_000);

  it("starts the browser and finishes a job when the process's profile variables are unusable", async () => {
    const browser = await findBrowser();
    if (!browser) return;
    const names = ["USERPROFILE", "APPDATA", "LOCALAPPDATA", "HOMEDRIVE", "HOMEPATH"] as const;
    const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
    const scratch = path.join(process.cwd(), "no-such-profile-folder");
    process.env.USERPROFILE = scratch;
    process.env.APPDATA = path.join(scratch, "roaming");
    process.env.LOCALAPPDATA = path.join(scratch, "local");
    process.env.HOMEDRIVE = "Z:";
    process.env.HOMEPATH = "\\no\\such";
    try {
      const started = Date.now();
      const report = await runDesignPreview(loadChecksCore(), browser.executable, {
        html: "<h1>Hi</h1>",
      });
      expect(report.screenshot?.length).toBeGreaterThan(100);
      expect(Date.now() - started).toBeLessThan(20_000);
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  }, 60_000);

  it("writes an editable deck", async () => {
    const browser = await findBrowser();
    if (!browser) return;
    const result = await renderEditablePptx({
      executable: browser.executable,
      title: "Deck",
      html: '<section style="width:1280px;height:720px"><h1>One</h1></section><section style="width:1280px;height:720px"><h1>Two</h1></section>',
    });
    expect(result.slides).toBe(2);
    expect(Buffer.from(result.bytes).subarray(0, 2).toString()).toBe("PK");
  }, 120_000);
});
