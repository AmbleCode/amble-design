import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import { designLocale, EN_CORE, englishKeys, setDesignLocale, t } from "./i18n";
import { LOCALE_TABLES } from "./locales";
import { EN_STREAM_A } from "./locales/en-a";
import { EN_STREAM_B } from "./locales/en-b";
import { EN_STREAM_C } from "./locales/en-c";
import { EN_STREAM_D } from "./locales/en-d";
import { EN_GAPS } from "./locales/en-gaps";
import { EN_REDESIGN_GALLERY } from "./locales/en-redesign-gallery";
import { EN_REDESIGN_PANELS } from "./locales/en-redesign-panels";
import { EN_REDESIGN_SHELL } from "./locales/en-redesign-shell";
import { EN_UI } from "./locales/en-ui";

const clientDirectory = path.dirname(fileURLToPath(import.meta.url));

const TABLES: Record<string, Readonly<Record<string, string>>> = {
  core: EN_CORE,
  a: EN_STREAM_A,
  b: EN_STREAM_B,
  c: EN_STREAM_C,
  d: EN_STREAM_D,
  gaps: EN_GAPS,
  gallery: EN_REDESIGN_GALLERY,
  panels: EN_REDESIGN_PANELS,
  shell: EN_REDESIGN_SHELL,
  ui: EN_UI,
};

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/gu)].map((m) => m[1]).sort();

function sources(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    if (statSync(full).isDirectory()) return name === "locales" ? [] : sources(full);
    return /\.(ts|tsx)$/u.test(name) && !/\.test\./u.test(name) ? [full] : [];
  });
}

afterEach(() => setDesignLocale("en"));

describe("English tables", () => {
  test("no key is defined by two tables with different text", () => {
    const owner = new Map<string, { table: string; text: string }>();
    const conflicts: string[] = [];
    for (const [table, entries] of Object.entries(TABLES)) {
      for (const [key, text] of Object.entries(entries)) {
        const earlier = owner.get(key);
        if (earlier && earlier.text !== text) {
          conflicts.push(`${key}: ${earlier.table} vs ${table}`);
        }
        owner.set(key, { table, text });
      }
    }
    expect(conflicts).toEqual([]);
  });

  test("englishKeys is the union of every table", () => {
    const union = new Set(Object.values(TABLES).flatMap((table) => Object.keys(table)));
    expect(new Set(englishKeys())).toEqual(union);
  });

  test("every value is non-empty text", () => {
    const empty = englishKeys().filter((key) => t(key).trim() === "");
    expect(empty).toEqual([]);
  });

  test("a .one plural form has a base key and the same placeholders", () => {
    const keys = new Set(englishKeys());
    const problems: string[] = [];
    for (const key of keys) {
      if (!key.endsWith(".one")) continue;
      const base = key.slice(0, -4);
      if (!keys.has(base)) {
        problems.push(`${key}: no base key`);
        continue;
      }
      const one = placeholders(t(key)).filter((name) => name !== "count");
      const many = placeholders(t(base)).filter((name) => name !== "count");
      if (one.join() !== many.join()) problems.push(`${key}: ${one} vs ${many}`);
    }
    expect(problems).toEqual([]);
  });

  test("every placeholder name used in a string is a plain word", () => {
    for (const key of englishKeys()) {
      const stray = t(key).replace(/\{\w+\}/gu, "");
      expect(stray, key).not.toMatch(/\{[^}]*\}/u);
    }
  });

  test("keys used with variables in source supply every placeholder they contain", () => {
    const problems: string[] = [];
    for (const file of sources(clientDirectory)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/\bt\(\s*"([^"]+)"\s*,\s*\{([^}]*)\}/gu)) {
        const key = match[1];
        if (!englishKeys().includes(key)) continue;
        const supplied = new Set(
          match[2]
            .split(",")
            .map((piece) => /^\s*(\w+)/u.exec(piece)?.[1])
            .filter((name): name is string => Boolean(name)),
        );
        for (const name of placeholders(t(key))) {
          if (!supplied.has(name)) {
            problems.push(`${path.relative(clientDirectory, file)}: ${key} lacks ${name}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe("locale tables", () => {
  test("only contain keys that exist in English, with matching placeholders", () => {
    const english = new Set(englishKeys());
    for (const [code, table] of Object.entries(LOCALE_TABLES)) {
      for (const [key, text] of Object.entries(table)) {
        expect(english.has(key), `${code}: unknown key ${key}`).toBe(true);
        setDesignLocale("en");
        expect(placeholders(text), `${code}: ${key}`).toEqual(placeholders(t(key)));
      }
    }
  });
});

describe("setDesignLocale", () => {
  test("switching to an unknown code reports English", () => {
    setDesignLocale("xx-unknown");
    expect(designLocale()).toBe("en");
    setDesignLocale("en");
    expect(designLocale()).toBe("en");
  });

  test("a missing key shows the key, with variables left alone", () => {
    expect(t("no.such.key", { count: 2 })).toBe("no.such.key");
  });

  test("replaces every occurrence of a placeholder and stringifies numbers", () => {
    expect(t("meta.stored", { id: "x", revision: 2, bytes: 0 })).toBe(
      "Artifact x · revision 2 · 0 bytes stored",
    );
    expect(t("create.search", { label: "$&" })).toContain("$&");
  });

  test("an unused variable does not change the text", () => {
    expect(t("common.retry", { extra: "x" })).toBe("Retry");
  });

  test("the .one form is used only when count is exactly 1", () => {
    expect(t("notice.imported", { count: 0 })).toBe("Imported 0 designs.");
    expect(t("notice.imported", { count: "1" })).toBe("Imported 1 designs.");
    expect(t("notice.imported", { count: 1 })).toBe("Imported 1 design.");
  });
});
