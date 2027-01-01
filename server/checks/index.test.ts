import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findBrowser: vi.fn(),
  loadChecksCore: vi.fn(),
  runSourcePreview: vi.fn(),
}));
vi.mock("../export/browser", () => ({ findBrowser: mocks.findBrowser }));
vi.mock("./core", () => ({ loadChecksCore: mocks.loadChecksCore }));
vi.mock("./preview", () => ({ runSourcePreview: mocks.runSourcePreview }));

import { checkDesignSource, requireBrowser } from "./index";

beforeEach(() => {
  mocks.findBrowser.mockReset();
  mocks.loadChecksCore.mockReset();
  mocks.runSourcePreview.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe("requireBrowser", () => {
  test("returns only the executable path of the browser found", async () => {
    mocks.findBrowser.mockResolvedValue({ executable: "C:/chrome.exe", name: "Google Chrome" });
    expect(await requireBrowser()).toBe("C:/chrome.exe");
  });

  test("tells the person what to install when there is none", async () => {
    mocks.findBrowser.mockResolvedValue(null);
    const error = await requireBrowser().then(
      () => null,
      (reason: Error) => reason,
    );
    expect(error?.message).toMatch(/^LYRE_DESIGN_CHECK_NO_BROWSER: /u);
    expect(error?.message).toContain("LYRE_DESIGN_BROWSER");
  });
});

describe("checkDesignSource", () => {
  test("runs the source preview with the core and the browser found", async () => {
    const core = { id: "core" };
    mocks.loadChecksCore.mockReturnValue(core);
    mocks.findBrowser.mockResolvedValue({ executable: "/usr/bin/chromium", name: "Chromium" });
    mocks.runSourcePreview.mockResolvedValue({ ok: true });
    const input = { source: "<p>x</p>", path: "index.html", viewport: { width: 800, height: 600 } };
    expect(await checkDesignSource(input)).toEqual({ ok: true });
    expect(mocks.runSourcePreview).toHaveBeenCalledWith(core, "/usr/bin/chromium", input);
  });

  test("fails with the no-browser code before previewing", async () => {
    mocks.loadChecksCore.mockReturnValue({});
    mocks.findBrowser.mockResolvedValue(null);
    await expect(checkDesignSource({ source: "x", path: "a.jsx" })).rejects.toThrow(
      "LYRE_DESIGN_CHECK_NO_BROWSER",
    );
    expect(mocks.runSourcePreview).not.toHaveBeenCalled();
  });

  test("a build without the generated bundle reports it before looking for a browser", async () => {
    mocks.loadChecksCore.mockImplementation(() => {
      throw new Error("LYRE_DESIGN_BUILD_MISSING: no checks");
    });
    await expect(checkDesignSource({ source: "x", path: "a.jsx" })).rejects.toThrow(
      "LYRE_DESIGN_BUILD_MISSING",
    );
    expect(mocks.findBrowser).not.toHaveBeenCalled();
  });
});
