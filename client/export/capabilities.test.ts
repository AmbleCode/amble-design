import { afterEach, describe, expect, test, vi } from "vitest";
import {
  exportCapabilitiesFor,
  NO_EXPORT_CAPABILITIES,
  setExportCapabilities,
  subscribeExportCapabilities,
} from "./capabilities";

const HOSTS = ["host-a", "host-b", "host-c"];

afterEach(() => {
  for (const host of HOSTS) setExportCapabilities(host, NO_EXPORT_CAPABILITIES);
});

describe("export capabilities", () => {
  test("an unknown host can render nothing", () => {
    expect(exportCapabilitiesFor("never-seen")).toBe(NO_EXPORT_CAPABILITIES);
    expect(NO_EXPORT_CAPABILITIES).toEqual({ render: false, browser: null });
  });

  test("capabilities are stored per host", () => {
    setExportCapabilities("host-a", { render: true, browser: "Google Chrome" });
    expect(exportCapabilitiesFor("host-a")).toEqual({ render: true, browser: "Google Chrome" });
    expect(exportCapabilitiesFor("host-b")).toBe(NO_EXPORT_CAPABILITIES);
  });

  test("setting again replaces the previous answer", () => {
    setExportCapabilities("host-a", { render: true, browser: "Microsoft Edge" });
    setExportCapabilities("host-a", { render: false, browser: null });
    expect(exportCapabilitiesFor("host-a").render).toBe(false);
  });

  test("subscribers are told on every change until they unsubscribe", () => {
    const listener = vi.fn();
    const stop = subscribeExportCapabilities(listener);
    setExportCapabilities("host-b", { render: true, browser: "Chrome" });
    setExportCapabilities("host-c", { render: false, browser: null });
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    setExportCapabilities("host-b", { render: false, browser: null });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  test("the same listener function is only registered once", () => {
    const listener = vi.fn();
    const stopA = subscribeExportCapabilities(listener);
    const stopB = subscribeExportCapabilities(listener);
    setExportCapabilities("host-a", { render: true, browser: "Chrome" });
    expect(listener).toHaveBeenCalledTimes(1);
    stopA();
    stopB();
  });
});
