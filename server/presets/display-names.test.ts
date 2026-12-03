import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { TEMPLATE_DISPLAY_NAMES } from "./display-names";
import { createFilePresetStore } from "./store";

const presetsDirectory = path.resolve(__dirname, "..", "..", "presets");
const indexed = (
  JSON.parse(readFileSync(path.join(presetsDirectory, "index.json"), "utf8")) as {
    items: { id: string; kind: string; name: string }[];
  }
).items.filter((item) => item.kind === "template");

describe("template display names", () => {
  test("only name templates that exist", () => {
    const ids = new Set(indexed.map((item) => item.id));
    expect(Object.keys(TEMPLATE_DISPLAY_NAMES).filter((id) => !ids.has(id))).toEqual([]);
  });

  test("cover every template whose upstream name is its slug", () => {
    expect(
      indexed
        .filter((item) => item.name === item.id && !TEMPLATE_DISPLAY_NAMES[item.id])
        .map((item) => item.id),
    ).toEqual([]);
  });

  test("are unique and readable", () => {
    const names = Object.values(TEMPLATE_DISPLAY_NAMES);
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(names.length);
    for (const name of names) expect(name).not.toMatch(/^[a-z0-9]+(-[a-z0-9]+)+$/u);
  });

  test("the store lists the display name and still finds a template by its old slug", async () => {
    const store = createFilePresetStore({ directory: presetsDirectory });
    const found = await store.list({
      kind: "template",
      query: "html-ppt-zhangzara-biennale-yellow",
    });
    expect(found.templates.map((item) => [item.id, item.name])).toEqual([
      ["html-ppt-zhangzara-biennale-yellow", "Art Biennale Curation Deck"],
    ]);
    const detail = await store.get("template", "eng-runbook");
    expect(detail.preset.name).toBe("Engineering Runbook");
  });
});
