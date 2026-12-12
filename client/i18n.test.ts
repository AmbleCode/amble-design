import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import { englishKeys, setDesignLocale, t } from "./i18n";
import { LOCALE_TABLES } from "./locales";

const clientDirectory = path.dirname(fileURLToPath(import.meta.url));

function sources(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    if (statSync(full).isDirectory()) return name === "locales" ? [] : sources(full);
    return /\.(ts|tsx)$/u.test(name) && !/\.test\./u.test(name) ? [full] : [];
  });
}

afterEach(() => setDesignLocale("en"));

describe("t()", () => {
  test("substitutes variables", () => {
    expect(t("tabs.close", { title: "Pitch" })).toBe("Close Pitch");
  });

  test("uses the .one form when count is 1", () => {
    expect(t("header.count", { count: 1, workspace: "W" })).toBe("1 design in W");
    expect(t("header.count", { count: 3, workspace: "W" })).toBe("3 designs in W");
  });

  test("falls back to the key, then to English for an unknown locale", () => {
    expect(t("no.such.key")).toBe("no.such.key");
    setDesignLocale("xx");
    expect(t("common.retry")).toBe("Retry");
  });
});

describe("string coverage", () => {
  test("Design uses Amble in every locale while keeping its export key", () => {
    for (const locale of ["en", ...Object.keys(LOCALE_TABLES)]) {
      setDesignLocale(locale);
      expect(t("header.title")).toBe("Amble Design");
      expect(t("export.lyre")).toBe("Export to Amble");
      for (const key of englishKeys()) {
        // The guard keeps the retired product name out of user-visible strings. It must name the
        // retired name, not the current one: the rename sweep once flipped this assertion and it
        // started rejecting "Amble Design" itself.
        expect(t(key), `${locale}: ${key}`).not.toMatch(/\bLyre\b/u);
      }
    }
  });

  test("every literal t() key used under client/ exists in the English table", () => {
    const known = new Set(englishKeys());
    const missing: string[] = [];
    for (const file of sources(clientDirectory)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/\bt\(\s*"([^"]+)"/gu)) {
        if (!known.has(match[1]) && !known.has(`${match[1]}.one`)) {
          missing.push(`${path.relative(clientDirectory, file)}: ${match[1]}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  test("dynamic create.type and viewport keys exist for every kind and viewport", () => {
    const known = new Set(englishKeys());
    for (const kind of ["page", "deck", "one-pager", "ui-kit"]) {
      expect(known.has(`create.type.${kind}`)).toBe(true);
    }
    for (const id of ["desktop", "tablet", "mobile"])
      expect(known.has(`viewport.${id}`)).toBe(true);
  });
});
