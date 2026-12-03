import { describe, expect, test } from "vitest";
import type { DesignArtifact } from "../../shared/design";
import { filterArtifacts, formatUpdated } from "./gallery-filter";

function artifact(id: string, title: string, kind: DesignArtifact["kind"]): DesignArtifact {
  return { id, title, kind, revision: 1, bytes: 10, createdAt: 1, updatedAt: 1 };
}

const items = [
  artifact("landing", "Landing page", "page"),
  artifact("pitch", "Pitch deck", "deck"),
  artifact("kit", "Brand kit", "ui-kit"),
];

describe("filterArtifacts", () => {
  test("filters by kind", () => {
    expect(filterArtifacts(items, "", "deck").map((item) => item.id)).toEqual(["pitch"]);
  });

  test("searches title, id and kind label", () => {
    expect(filterArtifacts(items, "LANDING", "all").map((item) => item.id)).toEqual(["landing"]);
    expect(filterArtifacts(items, "ui kit", "all").map((item) => item.id)).toEqual(["kit"]);
  });

  test("combines query and kind", () => {
    expect(filterArtifacts(items, "pitch", "page")).toEqual([]);
  });
});

test("formatUpdated", () => {
  const now = 10 * 24 * 3_600_000;
  expect(formatUpdated(now, now)).toBe("just now");
  expect(formatUpdated(now - 5 * 60_000, now)).toBe("5m ago");
  expect(formatUpdated(now - 3 * 3_600_000, now)).toBe("3h ago");
  expect(formatUpdated(now - 2 * 24 * 3_600_000, now)).toBe("2d ago");
});
