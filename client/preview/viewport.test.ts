import { describe, expect, test } from "vitest";
import { frameMetrics, stepZoom, viewportDefinition, VIEWPORTS, zoomLabel } from "./viewport";

const stage = { width: 1000, height: 700 };

describe("viewports", () => {
  test("offers desktop, tablet 820x1180 and mobile 390x844", () => {
    expect(VIEWPORTS.map((v) => [v.id, v.width, v.height])).toEqual([
      ["desktop", null, null],
      ["tablet", 820, 1180],
      ["mobile", 390, 844],
    ]);
  });

  test("desktop fills the stage at 100%", () => {
    expect(frameMetrics(viewportDefinition("desktop"), "fit", stage)).toMatchObject({
      innerWidth: 1000,
      innerHeight: 700,
      scale: 1,
      outerWidth: 1000,
      outerHeight: 700,
    });
  });

  test("desktop zoom lays the page out wider or narrower but still fills the stage", () => {
    const metrics = frameMetrics(viewportDefinition("desktop"), 50, stage);
    expect(metrics).toMatchObject({ innerWidth: 2000, innerHeight: 1400, scale: 0.5 });
    expect(metrics.outerWidth).toBe(1000);
  });

  test("a device frame fits the stage and never upscales", () => {
    const metrics = frameMetrics(viewportDefinition("mobile"), "fit", stage);
    expect(metrics.innerWidth).toBe(390);
    expect(metrics.scale).toBeLessThanOrEqual(1);
    expect(metrics.outerHeight).toBeLessThanOrEqual(stage.height);
  });

  test("an explicit zoom keeps the device size and scales the outer box", () => {
    expect(frameMetrics(viewportDefinition("tablet"), 100, stage)).toMatchObject({
      scale: 1,
      outerWidth: 820,
      outerHeight: 1180,
    });
  });

  test("zoom steps stay inside the ladder", () => {
    expect(stepZoom(100, 1)).toBe(125);
    expect(stepZoom(100, -1)).toBe(75);
    expect(stepZoom(200, 1)).toBe(200);
    expect(stepZoom(25, -1)).toBe(25);
    expect(zoomLabel("fit")).toBe("Fit");
    expect(zoomLabel(125)).toBe("125%");
  });
});
