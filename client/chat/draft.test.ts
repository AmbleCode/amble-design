import { describe, expect, test } from "vitest";
import { appendRequest, pickChatAgent } from "./draft";

describe("appendRequest", () => {
  test("fills an empty chat box", () => {
    expect(appendRequest("", "Make the hero warmer")).toBe("Make the hero warmer");
    expect(appendRequest("  \n", "Make the hero warmer")).toBe("Make the hero warmer");
  });

  test("keeps a draft that is already there", () => {
    expect(appendRequest("Also fix the footer\n", "Make the hero warmer")).toBe(
      "Also fix the footer\n\nMake the hero warmer",
    );
  });
});

describe("pickChatAgent", () => {
  const tab = (id: string, agentId: string) => ({
    id,
    panelId: "paseo/agent",
    params: { agentId },
  });
  const layout = {
    focusedTabId: "t2",
    panes: [{ activeTabId: "t1" }, { activeTabId: "t2" }],
    tabs: [tab("t1", "a1"), tab("t2", "a2")],
  };

  test("takes the focused chat, then a visible one, then the most recent", () => {
    expect(pickChatAgent(layout, ["a3", "a1", "a2"])).toBe("a2");
    expect(pickChatAgent({ ...layout, focusedTabId: null }, ["a3", "a1", "a2"])).toBe("a1");
    expect(pickChatAgent(null, ["a3", "a1"])).toBe("a3");
  });

  test("ignores a tab whose agent is gone, and reports no agent", () => {
    expect(pickChatAgent(layout, ["a3"])).toBe("a3");
    expect(pickChatAgent(layout, [])).toBeNull();
  });
});
