import { describe, expect, test } from "vitest";
import { getDesignGuide } from "../../shared/actions/guide";
import { DESIGN_GUIDE } from "../../shared/guide";
import type { DesignActionContext } from "./context";
import { registerGuideActions } from "./guide";

describe("guide action", () => {
  test("returns the shared design guide without needing any storage or service", async () => {
    const handlers = new Map<string, (input: unknown, host: unknown) => unknown>();
    registerGuideActions(
      { handle: ((c: { name: string }, h: never) => handlers.set(c.name, h)) as never },
      {} as DesignActionContext,
    );
    expect([...handlers.keys()]).toEqual(["get_design_guide"]);
    const result = (await handlers.get("get_design_guide")!({}, {})) as { guide: string };
    expect(result.guide).toBe(DESIGN_GUIDE);
    expect(result.guide.length).toBeGreaterThan(500);
    expect(getDesignGuide.name).toBe("get_design_guide");
  });
});
