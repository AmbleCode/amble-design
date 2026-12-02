import { describe, expect, test } from "vitest";
import { matchWorkspaces, pickInitialWorkspace, selectableWorkspaces } from "./workspace-picker";

const entries = [
  { id: "w1", projectId: "p1", name: "Website", archivingAt: null },
  { id: "w2", projectId: "p2", name: "Mobile app", archivingAt: null },
  { id: "w3", projectId: "p3", name: null, archivingAt: "2026-11-01T00:00:00Z" },
];

describe("workspace picker", () => {
  test("hides archiving workspaces", () => {
    expect(selectableWorkspaces(entries).map((entry) => entry.id)).toEqual(["w1", "w2"]);
  });

  test("matches name, id or project", () => {
    expect(matchWorkspaces(entries, "mobile").map((entry) => entry.id)).toEqual(["w2"]);
    expect(matchWorkspaces(entries, "p1").map((entry) => entry.id)).toEqual(["w1"]);
    expect(matchWorkspaces(entries, "  ").map((entry) => entry.id)).toEqual(["w1", "w2", "w3"]);
    expect(matchWorkspaces(entries, "nothing")).toEqual([]);
  });

  test("prefers the requested workspace, then the remembered one", () => {
    expect(pickInitialWorkspace(entries, "w2", "w1")?.id).toBe("w2");
    expect(pickInitialWorkspace(entries, null, "w2")?.id).toBe("w2");
    expect(pickInitialWorkspace(entries, "gone", "also-gone")?.id).toBe("w1");
    expect(pickInitialWorkspace(entries, null, "w3")?.id).toBe("w1");
    expect(pickInitialWorkspace([], null, null)).toBeNull();
  });

  test("never selects an archiving workspace by id", () => {
    expect(pickInitialWorkspace(entries, "w3", null)?.id).toBe("w1");
  });
});
