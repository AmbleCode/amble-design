import { describe, expect, test, vi } from "vitest";
import { startFromChat } from "./start";

function context(args: string, options: { composer?: boolean; layout?: boolean } = {}) {
  const events: string[] = [];
  const composer = {
    setPrompt: vi.fn((text: string) => events.push(`draft:${text}`)),
    focus: vi.fn(async () => void events.push("focus")),
  };
  const layout = {
    get: () => ({ panes: [], tabs: [], focusedPaneId: null, focusedTabId: null }),
    open: vi.fn(() => void events.push("open")),
    focus: vi.fn(),
  };
  const copy = vi.fn(async (_text: string) => {});
  return {
    events,
    composer,
    layout,
    copy,
    value: {
      args,
      agent: { id: "agent" },
      workspace: { id: "workspace", projectId: "project" },
      workspaceLayout: options.layout === false ? undefined : layout,
      composers: () => (options.composer === false ? [] : [composer]),
    } as never,
  };
}

describe("/amble-design", () => {
  test("drafts the brief, opens Design and leaves the chat in front, sending nothing", async () => {
    const run = context("  a pricing page ");
    await startFromChat(run.value, run.copy);
    const request = run.composer.setPrompt.mock.calls[0]?.[0] ?? "";
    expect(request).toContain("a pricing page");
    expect(request).toContain("projectId project, workspaceId workspace");
    expect(run.events.map((event) => event.split(":")[0])).toEqual(["draft", "open", "focus"]);
    expect(run.copy).not.toHaveBeenCalled();
  });

  test("a bare command only opens Design", async () => {
    const run = context("");
    await startFromChat(run.value, run.copy);
    expect(run.events).toEqual(["open"]);
  });

  test("copies the request when the chat box cannot be reached", async () => {
    const run = context("a poster", { composer: false, layout: false });
    await startFromChat(run.value, run.copy);
    expect(run.copy).toHaveBeenCalledWith(expect.stringContaining("a poster"));
    expect(run.events).toEqual([]);
  });
});
