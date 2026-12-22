import { beforeEach, describe, expect, test, vi } from "vitest";

const copyText = vi.fn<(text: string) => Promise<void>>();
vi.mock("@amble/plugin/client/react-native", () => ({
  copyText: (text: string) => copyText(text),
}));

import type { ExportContext } from "../registry";
import { ambleExportFormat } from "./amble";

function context(extra: Partial<ExportContext> = {}): ExportContext {
  return {
    artifact: {
      id: "design-9",
      title: "Pitch deck",
      kind: "deck",
      revision: 3,
    } as ExportContext["artifact"],
    scope: { projectId: "proj-1", workspaceId: "ws-1" },
    html: "<h1>Hi</h1>",
    platform: "ios",
    notify: vi.fn(),
    ...extra,
  };
}

beforeEach(() => {
  copyText.mockReset();
  copyText.mockResolvedValue(undefined);
});

describe("ambleExportFormat", () => {
  test("is offered on every platform with no capabilities", () => {
    for (const platform of ["ios", "android", "web"] as const) {
      expect(ambleExportFormat.available({ platform })).toBe(true);
    }
    expect(ambleExportFormat.id).toBe("lyre");
    expect(ambleExportFormat.label()).toBe("Export to Amble");
    expect(ambleExportFormat.order).toBe(5);
  });

  test("copies a prompt naming the design and scope when there is no chat box", async () => {
    const ctx = context();
    await ambleExportFormat.run(ctx);
    expect(copyText).toHaveBeenCalledTimes(1);
    const prompt = copyText.mock.calls[0][0];
    expect(prompt).toContain("Pitch deck");
    expect(prompt).toContain("design-9");
    expect(prompt).toContain("proj-1");
    expect(prompt).toContain("ws-1");
    expect(ctx.notify).toHaveBeenCalledTimes(1);
  });

  test("sends to the chat box when available and says so", async () => {
    const send = vi.fn(async () => "sent" as const);
    const notify = vi.fn();
    await ambleExportFormat.run(context({ send, notify }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(copyText).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith("Added to the chat box. Review it, then send.");
  });

  test("a chat box that falls back to the clipboard gets the copied notice", async () => {
    const copied = context({ send: vi.fn(async () => "copied" as const), notify: vi.fn() });
    await ambleExportFormat.run(copied);
    expect(copied.notify).toHaveBeenCalledTimes(1);
    expect(copied.notify).not.toHaveBeenCalledWith("Added to the chat box. Review it, then send.");
  });

  test("reports failure instead of throwing when copying fails", async () => {
    copyText.mockRejectedValue(new Error("no clipboard"));
    const ctx = context();
    await expect(ambleExportFormat.run(ctx)).resolves.toBeUndefined();
    expect(ctx.notify).toHaveBeenCalledTimes(1);
  });

  test("a failing send is reported the same way", async () => {
    const ctx = context({
      send: vi.fn(async () => {
        throw new Error("offline");
      }),
    });
    await expect(ambleExportFormat.run(ctx)).resolves.toBeUndefined();
    expect(ctx.notify).toHaveBeenCalledTimes(1);
    expect(copyText).not.toHaveBeenCalled();
  });
});
