import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { DesignArtifact } from "../../../shared/design";
import { availableExportFormats, type ExportContext } from "../registry";

const ARTIFACT: DesignArtifact = {
  id: "landing",
  title: "Landing Page",
  kind: "page",
  revision: 1,
  bytes: 1,
  createdAt: 1,
  updatedAt: 1,
};

const PAGE = "<style>:root{--brand:#112233;--radius-md:8px}</style><p>x</p>";

let saved: Array<{ type: string; text: string }>;

beforeEach(() => {
  saved = [];
  (globalThis as { window?: unknown }).window = {
    document: {
      createElement: () => ({ href: "", download: "", click() {}, remove() {} }),
      body: { appendChild() {} },
    },
    URL: {
      createObjectURL: (blob: { parts: string[]; type: string }) => {
        saved.push({ type: blob.type, text: blob.parts.join("") });
        return "blob:x";
      },
      revokeObjectURL() {},
    },
    Blob: class {
      type: string;
      size = 0;
      constructor(
        readonly parts: string[],
        options: { type: string },
      ) {
        this.type = options.type;
      }
    },
    setTimeout: () => 1,
  };
});

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

function context(html: string, notices: string[]): ExportContext {
  return {
    artifact: ARTIFACT,
    scope: { projectId: "prj", workspaceId: "wks" },
    html,
    platform: "web",
    notify: (message) => notices.push(message),
  };
}

describe("token export formats", () => {
  test("are offered on the web when files can be saved, and nowhere else", () => {
    const ids = availableExportFormats("web").map((format) => format.id);
    expect(ids).toEqual(expect.arrayContaining(["tokens-css", "tokens-tailwind", "tokens-dtcg"]));
    expect(availableExportFormats("ios").map((format) => format.id)).not.toContain("tokens-css");
  });

  test("download the variables of the design in the chosen format, from unsaved edits too", async () => {
    const formats = availableExportFormats("web");
    const notices: string[] = [];
    await formats.find((format) => format.id === "tokens-css")!.run(context(PAGE, notices));
    await formats.find((format) => format.id === "tokens-dtcg")!.run(context(PAGE, notices));
    expect(saved[0]!.text).toContain("--brand: #112233;");
    expect(saved[0]!.type).toBe("text/css;charset=utf-8");
    expect(JSON.parse(saved[1]!.text).color.brand.$value).toBe("#112233");
    expect(notices[0]).toBe("Saved landing-page-tokens.css (2 tokens)");
    expect(notices[1]).toBe("Saved landing-page-tokens.json (2 tokens)");
  });

  test("a design without custom properties explains itself and downloads nothing", async () => {
    const notices: string[] = [];
    await availableExportFormats("web")
      .find((format) => format.id === "tokens-tailwind")!
      .run(context("<p>no variables</p>", notices));
    expect(saved).toEqual([]);
    expect(notices).toEqual([expect.stringContaining("declares no CSS custom properties")]);
  });
});
