import { describe, expect, it } from "vitest";
import { LAYOUT } from "../ui/tokens";
import { dockMode, overlayDockWidth } from "./dock-layout";

describe("dockMode", () => {
  it("docks before the stage is measured", () => {
    expect(dockMode(null)).toBe("docked");
  });
  it("docks while the stage keeps its minimum width", () => {
    expect(dockMode(LAYOUT.sidePanelWidth + LAYOUT.minStageWidth)).toBe("docked");
    expect(dockMode(1400)).toBe("docked");
  });
  it("overlays when the docked stage would be narrower than the minimum", () => {
    expect(dockMode(LAYOUT.sidePanelWidth + LAYOUT.minStageWidth - 1)).toBe("overlay");
    expect(dockMode(640)).toBe("overlay");
  });
});

describe("overlayDockWidth", () => {
  it("uses the dock width when there is room", () => {
    expect(overlayDockWidth(700, 16)).toBe(LAYOUT.sidePanelWidth);
  });
  it("shrinks to leave a gutter in very narrow containers", () => {
    expect(overlayDockWidth(300, 16)).toBe(284);
    expect(overlayDockWidth(8, 16)).toBe(0);
  });
});
