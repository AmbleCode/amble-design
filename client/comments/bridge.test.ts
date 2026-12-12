import { describe, expect, test } from "vitest";
import {
  hostCspNonce,
  injectPreviewScript,
  previewDocumentWithBridge,
  PREVIEW_SANDBOX,
} from "../frames";
import { createBridgeHub, type BridgeFrame } from "./bridge";
import {
  boundedTweakValues,
  createNonce,
  envelope,
  parseInbound,
  pinSpecs,
  safeColors,
} from "./bridge-protocol";
import type { DesignComment } from "../../shared/comments";

const NONCE = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

const pick = {
  type: "pick",
  selector: "main > h1",
  tag: "h1",
  snippet: "Hello",
  point: { x: 0.5, y: 0.5 },
  rect: { left: 1, top: 2, width: 3, height: 4 },
};
const inbound = (message: Record<string, unknown>, nonce = NONCE) => ({
  ambleDesign: 1,
  nonce,
  ...message,
});

describe("parseInbound", () => {
  test("accepts well-formed messages", () => {
    expect(parseInbound(inbound({ type: "ready" }), NONCE)).toEqual({ type: "ready" });
    expect(parseInbound(inbound({ type: "escape" }), NONCE)).toEqual({ type: "escape" });
    expect(parseInbound(inbound({ type: "pin-click", id: "cabcdef012345" }), NONCE)).toEqual({
      type: "pin-click",
      id: "cabcdef012345",
    });
    expect(
      parseInbound(inbound({ type: "pins-state", missing: ["cabcdef012345"], total: 3 }), NONCE),
    ).toEqual({ type: "pins-state", missing: ["cabcdef012345"], total: 3 });
    expect(parseInbound(inbound(pick), NONCE)).toMatchObject({
      type: "pick",
      target: { selector: "main > h1", tag: "h1" },
    });
  });

  test.each([
    ["a missing envelope", { type: "ready" }],
    ["the wrong nonce", inbound({ type: "ready" }, OTHER)],
    ["the wrong version", { ...inbound({ type: "ready" }), ambleDesign: 2 }],
    ["an unknown type", inbound({ type: "eval", code: "1" })],
    ["a pin id that is not a comment id", inbound({ type: "pin-click", id: "../etc" })],
    ["a pins-state with a bad id", inbound({ type: "pins-state", missing: ["x"], total: 1 })],
    [
      "a pins-state with too many ids",
      inbound({ type: "pins-state", missing: Array(201).fill("cabcdef012345"), total: 1 }),
    ],
    ["a pick with a script tag name", inbound({ ...pick, tag: "script>" })],
    ["a pick with an empty selector", inbound({ ...pick, selector: "" })],
    ["a pick with an over-long selector", inbound({ ...pick, selector: "a".repeat(2001) })],
    ["a pick with an over-long snippet", inbound({ ...pick, snippet: "a".repeat(201) })],
    ["a pick with a non-finite point", inbound({ ...pick, point: { x: Number.NaN, y: 0 } })],
    ["a pick with a point outside 0..1", inbound({ ...pick, point: { x: 1.5, y: 0 } })],
    ["a pick with a huge rect", inbound({ ...pick, rect: { ...pick.rect, width: 1e12 } })],
    ["a pick with a string coordinate", inbound({ ...pick, rect: { ...pick.rect, top: "2" } })],
    ["a primitive", "ready"],
    ["null", null],
    ["an array", [inbound({ type: "ready" })]],
  ])("rejects %s", (_name, data) => {
    expect(parseInbound(data, NONCE)).toBeNull();
  });
});

describe("helpers", () => {
  test("nonce is 128 random bits, or null without a random source", () => {
    const nonce = createNonce({
      getRandomValues: <T extends ArrayBufferView>(array: T) => {
        (array as unknown as Uint8Array).fill(171);
        return array;
      },
    });
    expect(nonce).toBe("ab".repeat(16));
    expect(createNonce(null)).toBeNull();
    const real = createNonce();
    expect(real).toMatch(/^[0-9a-f]{32}$/u);
    expect(createNonce()).not.toBe(real);
  });

  test("envelope carries version and nonce", () => {
    expect(envelope(NONCE, { type: "focus", id: null })).toEqual({
      ambleDesign: 1,
      nonce: NONCE,
      type: "focus",
      id: null,
    });
  });

  test("safeColors only passes plain colour syntax", () => {
    expect(safeColors("#6d5ef6", "rgb(255, 255, 255)")).toEqual({
      accent: "#6d5ef6",
      text: "rgb(255, 255, 255)",
    });
    expect(safeColors("red; background:url(x)", "#fff")).toBeUndefined();
  });

  test("boundedTweakValues drops bad keys and values", () => {
    expect(
      boundedTweakValues({ ok: 1, "bad key": 2, long: "x".repeat(401), inf: Infinity, flag: true }),
    ).toEqual({ ok: 1, flag: true });
  });

  test("pinSpecs only covers comments that point at an element", () => {
    const base = {
      id: "cabcdef012345",
      number: 1,
      text: "t",
      status: "open",
      author: "person",
      artifactRevision: 1,
      createdAt: 1,
      updatedAt: 1,
      resolvedAt: null,
      resolution: null,
    } as const;
    const comments: DesignComment[] = [
      { ...base, target: null },
      {
        ...base,
        id: "cabcdef012346",
        number: 2,
        status: "resolved",
        target: { ...pick, point: pick.point, rect: pick.rect },
      } as DesignComment,
    ];
    expect(pinSpecs(comments)).toEqual([
      {
        id: "cabcdef012346",
        number: 2,
        selector: "main > h1",
        tag: "h1",
        snippet: "Hello",
        point: { x: 0.5, y: 0.5 },
        resolved: true,
      },
    ]);
  });
});

function fakeFrame() {
  const sent: Array<{
    message: {
      type?: string;
      nonce?: string;
      mode?: string;
      values?: unknown;
      [key: string]: unknown;
    };
    target: string;
  }> = [];
  const window = {
    postMessage: (message: unknown, target: string) =>
      sent.push({ message: message as (typeof sent)[number]["message"], target }),
  };
  const frame: BridgeFrame = { contentWindow: window };
  return { frame, window, sent };
}

describe("bridge hub", () => {
  function hub() {
    let count = 0;
    return createBridgeHub({
      random: () => (count++ === 0 ? NONCE : OTHER),
      build: (html, nonce) => `${nonce}|${html}`,
    });
  }

  test("builds the frame's document with its own nonce", () => {
    const bridge = hub().attach(fakeFrame().frame)!;
    expect(bridge.nonce).toBe(NONCE);
    expect(bridge.document("<p>x</p>")).toBe(`${NONCE}|<p>x</p>`);
  });

  test("the script text is the same for every frame; only its attribute carries the nonce", () => {
    const first = previewDocumentWithBridge("<p>a</p>", NONCE);
    const second = previewDocumentWithBridge("<p>a</p>", OTHER);
    expect(first).toContain(`<script data-amble-nonce="${NONCE}">`);
    expect(second.replace(OTHER, NONCE)).toBe(first);
    const text = (doc: string) => /<script[^>]*>([\s\S]*?)<\/script>/u.exec(doc)![1];
    expect(text(first)).toBe(text(second));
  });

  test("attaches nothing when no secure random source exists", () => {
    expect(createBridgeHub({ random: () => null }).attach(fakeFrame().frame)).toBeNull();
  });

  test("accepts a message only from the frame's own window with origin null and its nonce", () => {
    const target = hub();
    const { frame, window } = fakeFrame();
    target.attach(frame);
    const ready = inbound({ type: "ready" });
    expect(target.handleMessage({ source: {}, origin: "null", data: ready })).toBe(false);
    expect(target.handleMessage({ source: null, origin: "null", data: ready })).toBe(false);
    expect(
      target.handleMessage({ source: window, origin: "https://evil.example", data: ready }),
    ).toBe(false);
    expect(target.handleMessage({ source: window, origin: "", data: ready })).toBe(false);
    expect(
      target.handleMessage({
        source: window,
        origin: "null",
        data: inbound({ type: "ready" }, OTHER),
      }),
    ).toBe(false);
    expect(target.getSnapshot().connected).toBe(false);
    expect(target.handleMessage({ source: window, origin: "null", data: ready })).toBe(true);
    expect(target.getSnapshot().connected).toBe(true);
  });

  test("two frames never accept each other's nonce", () => {
    const target = hub();
    const first = fakeFrame();
    const second = fakeFrame();
    target.attach(first.frame);
    target.attach(second.frame);
    // The second frame's window carrying the first frame's nonce.
    expect(
      target.handleMessage({
        source: second.window,
        origin: "null",
        data: inbound({ type: "ready" }, NONCE),
      }),
    ).toBe(false);
    expect(
      target.handleMessage({
        source: second.window,
        origin: "null",
        data: inbound({ type: "ready" }, OTHER),
      }),
    ).toBe(true);
  });

  test("re-sends mode, pins and tweaks when a frame reports ready", () => {
    const target = hub();
    const { frame, window, sent } = fakeFrame();
    target.attach(frame);
    target.setMode("comment");
    target.setPins(
      [
        {
          id: "cabcdef012345",
          number: 1,
          selector: "h1",
          tag: "h1",
          snippet: "",
          point: { x: 0, y: 0 },
          resolved: false,
        },
      ],
      "Comment {n}",
    );
    target.applyTweaks({ accent: "#fff", "bad key": 1 });
    expect(sent).toEqual([]);
    target.handleMessage({ source: window, origin: "null", data: inbound({ type: "ready" }) });
    expect(sent.map((entry) => entry.message.type)).toEqual(["mode", "pins", "focus", "tweaks"]);
    expect(sent.every((entry) => entry.target === "*" && entry.message.nonce === NONCE)).toBe(true);
    expect(sent[0].message.mode).toBe("comment");
    expect(sent[3].message.values).toEqual({ accent: "#fff" });
    sent.length = 0;
    target.setMode("off");
    expect(sent.map((entry) => entry.message.type)).toEqual(["mode"]);
  });

  test("picks reach listeners only while comment mode is on", () => {
    const target = hub();
    const { frame, window } = fakeFrame();
    target.attach(frame);
    const picks: unknown[] = [];
    const clicks: string[] = [];
    target.on("pick", (value) => picks.push(value));
    target.on("pin-click", (id) => clicks.push(id));
    const deliver = (message: Record<string, unknown>) =>
      target.handleMessage({ source: window, origin: "null", data: inbound(message) });
    deliver({ type: "ready" });
    expect(deliver(pick)).toBe(false);
    target.setMode("comment");
    expect(deliver(pick)).toBe(true);
    expect(deliver({ type: "pin-click", id: "cabcdef012345" })).toBe(true);
    expect(picks).toHaveLength(1);
    expect(clicks).toEqual(["cabcdef012345"]);
  });

  test("tracks pins whose element is missing and resets when the last frame goes", () => {
    const target = hub();
    const { frame, window } = fakeFrame();
    const bridge = target.attach(frame)!;
    let notified = 0;
    target.subscribe(() => notified++);
    target.handleMessage({ source: window, origin: "null", data: inbound({ type: "ready" }) });
    target.setMode("comment");
    target.handleMessage({
      source: window,
      origin: "null",
      data: inbound({ type: "pins-state", missing: ["cabcdef012345"], total: 1 }),
    });
    expect(target.getSnapshot()).toEqual({
      connected: true,
      mode: "comment",
      missing: ["cabcdef012345"],
    });
    expect(notified).toBeGreaterThan(0);
    bridge.dispose();
    expect(target.getSnapshot()).toEqual({ connected: false, mode: "off", missing: [] });
    expect(
      target.handleMessage({ source: window, origin: "null", data: inbound({ type: "ready" }) }),
    ).toBe(false);
  });

  test("comment mode cannot be turned on without a frame", () => {
    const target = hub();
    target.setMode("comment");
    expect(target.getSnapshot().mode).toBe("off");
  });
});

describe("preview document injection", () => {
  const runtimeMarker = "var NONCE = script && script.getAttribute";

  test("puts the runtime first in the head so it runs before the design's script", () => {
    const html =
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><script>window.first=1</script></head><body></body></html>';
    const result = previewDocumentWithBridge(html, NONCE);
    expect(result.startsWith("<!doctype html>")).toBe(true);
    expect(result.indexOf(runtimeMarker)).toBeLessThan(result.indexOf("window.first"));
    expect(result.indexOf("<head>")).toBeLessThan(result.indexOf(runtimeMarker));
    expect(result.match(/<\/script>/gu)).toHaveLength(2);
  });

  test("wraps a fragment and handles a document without a head", () => {
    expect(previewDocumentWithBridge("<h1>Hi</h1>", NONCE)).toContain(runtimeMarker);
    const noHead = previewDocumentWithBridge("<html><body><p>x</p></body></html>", NONCE);
    expect(noHead.indexOf("<html>")).toBeLessThan(noHead.indexOf(runtimeMarker));
    expect(noHead.indexOf(runtimeMarker)).toBeLessThan(noHead.indexOf("<body>"));
    expect(injectPreviewScript("plain", "x")).toBe("<script>x</script>plain");
  });

  test("does not mistake <header> for <head>", () => {
    const result = previewDocumentWithBridge("<html><body><header>h</header></body></html>", NONCE);
    expect(result.indexOf(runtimeMarker)).toBeLessThan(result.indexOf("<header>"));
    expect(result.indexOf(runtimeMarker)).toBeLessThan(result.indexOf("<body>"));
  });

  test("keeps the preview sandbox without same-origin", () => {
    expect(PREVIEW_SANDBOX).toBe("allow-scripts");
  });

  test("carries the host CSP nonce so a nonce-only host policy admits the runtime", () => {
    const hostNonce = "abcdefghijklmnopqrstuvwx";
    const doc = previewDocumentWithBridge("<p>a</p>", NONCE, hostNonce);
    expect(doc).toContain(`<script data-amble-nonce="${NONCE}" nonce="${hostNonce}">`);
    expect(doc).toContain(runtimeMarker);
  });

  test("reads a valid renderer nonce and ignores anything else", () => {
    Reflect.set(globalThis, "__lyreCspNonce", "abcdefghijklmnopqrstuvwx");
    try {
      expect(hostCspNonce()).toBe("abcdefghijklmnopqrstuvwx");
      expect(previewDocumentWithBridge("<p>a</p>", NONCE)).toContain(
        ` nonce="abcdefghijklmnopqrstuvwx">`,
      );
    } finally {
      Reflect.deleteProperty(globalThis, "__lyreCspNonce");
    }
    expect(hostCspNonce()).toBeNull();
    for (const bad of ["", "short", "has spaces and words here", 5, null]) {
      Reflect.set(globalThis, "__lyreCspNonce", bad);
      expect(hostCspNonce()).toBeNull();
    }
    Reflect.deleteProperty(globalThis, "__lyreCspNonce");
  });
});
