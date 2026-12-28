import { describe, expect, test, vi } from "vitest";
import { besideChat, listenWantedDesign, showDesign, wantDesign, wantedDesign } from "./open";

const tab = (id: string, paneId: string, agentId?: string) => ({
  id,
  paneId,
  panelId: agentId ? "paseo/agent" : "paseo/terminal",
  params: agentId ? { agentId } : {},
});
const pane = (id: string, activeTabId: string, kind: "main" | "explorer" = "main") => ({
  id,
  kind,
  tabIds: [activeTabId],
  activeTabId,
});
const state = (
  panes: ReturnType<typeof pane>[],
  tabs: ReturnType<typeof tab>[],
  focusedPaneId: string | null = panes[0]?.id ?? null,
) =>
  ({
    panes,
    tabs,
    focusedPaneId,
    focusedTabId: panes.find((item) => item.id === focusedPaneId)?.activeTabId ?? null,
    explorer: { visible: false },
  }) as never;

describe("besideChat", () => {
  test("splits to the right of the only pane", () => {
    const layout = state([pane("p1", "t1")], [tab("t1", "p1", "a")]);
    expect(besideChat(layout, "a")).toEqual({ type: "split", paneId: "p1", side: "right" });
  });

  test("uses the other main pane, never the Explorer", () => {
    const layout = state(
      [pane("e", "t3", "explorer"), pane("p1", "t1"), pane("p2", "t2")],
      [tab("t1", "p1"), tab("t2", "p2", "a"), tab("t3", "e")],
      "p1",
    );
    expect(besideChat(layout, "a")).toEqual({ type: "pane", paneId: "p1" });
  });

  test("without an agent takes the chat that is showing", () => {
    const layout = state(
      [pane("p1", "t1"), pane("p2", "t2")],
      [tab("t1", "p1"), tab("t2", "p2", "a")],
      "p1",
    );
    expect(besideChat(layout, null)).toEqual({ type: "pane", paneId: "p1" });
  });

  test("falls back to the focused pane, or to nothing", () => {
    const layout = state([pane("p1", "t1")], [tab("t1", "p1")]);
    expect(besideChat(layout, "missing")).toEqual({ type: "split", paneId: "p1", side: "right" });
    expect(besideChat(state([], [], null), "a")).toEqual({ type: "focused" });
  });

  test("showDesign brings the chat back in front only for a drafted request", () => {
    const layout = state([pane("p1", "t1")], [tab("t1", "p1", "a")]);
    const focus = vi.fn();
    const handle = { get: () => layout, open: vi.fn(), focus } as never;
    showDesign(handle, "a");
    expect(focus).not.toHaveBeenCalled();
    showDesign(handle, "a", { chatInFront: true });
    expect(focus).toHaveBeenCalledWith("t1");
  });

  test("showDesign opens the Design panel there", () => {
    const layout = state([pane("p1", "t1")], [tab("t1", "p1", "a")]);
    const open = vi.fn();
    showDesign({ get: () => layout, open } as never, "a");
    expect(open).toHaveBeenCalledWith(
      { panelId: "amble-design" },
      { placement: { type: "split", paneId: "p1", side: "right" } },
    );
  });
});

describe("the design a panel is asked to show", () => {
  test("reaches an open panel and one that opens soon after, but not a much later one", () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const stop = listenWantedDesign("h:w", (id) => seen.push(id));
    wantDesign("h:w", "d1");
    expect(seen).toEqual(["d1"]);
    expect(wantedDesign("h:w")).toBe("d1");
    expect(wantedDesign("h:other")).toBeNull();
    vi.advanceTimersByTime(16_000);
    expect(wantedDesign("h:w")).toBeNull();
    stop();
    wantDesign("h:w", "d2");
    expect(seen).toEqual(["d1"]);
    vi.useRealTimers();
  });
});
