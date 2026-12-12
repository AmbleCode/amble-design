import { describe, expect, it } from "vitest";
import { designTemplate } from "./templates";

describe("landing page starter", () => {
  it("keeps the wrap's side padding on the hero, which shares its element", () => {
    const { html } = designTemplate("landing");
    expect(html).toContain('class="wrap hero"');
    const heroRules = [...html.matchAll(/\.hero\s*\{([^}]*)\}/gu)].map((rule) => rule[1]);
    expect(heroRules).toHaveLength(2);
    for (const rule of heroRules) expect(rule).not.toMatch(/(?<![\w-])padding\s*:/u);
  });
});
