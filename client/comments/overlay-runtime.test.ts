import vm from "node:vm";
import { describe, expect, test } from "vitest";
import { tweakCssName } from "../../shared/tweaks";
import { envelope, parseInbound } from "./bridge-protocol";
import { overlayRuntimeSource } from "./overlay-runtime";

const NONCE = "0123456789abcdef0123456789abcdef";

type Listener = (event: Record<string, unknown>) => void;
interface PostedMessage {
  message: { type?: string; point?: unknown; [key: string]: unknown };
  target?: string;
  self?: unknown;
}
interface DispatchedEvent {
  type: string;
  init: { detail: unknown };
}
interface FakeElement {
  nodeType: number;
  tagName: string;
  id?: string;
  textContent?: string;
  parentElement?: FakeElement | null;
  [key: string]: unknown;
}
interface FakeWindow {
  parent: { postMessage: (message: unknown, target: string) => void };
  addEventListener: (type: string, listener: Listener) => void;
  setInterval: () => number;
  dispatchEvent: (event: unknown) => void;
  innerWidth: number;
  innerHeight: number;
  pageXOffset: number;
  pageYOffset: number;
}
interface FakeDocument {
  readyState: string;
  currentScript: {
    getAttribute: () => string;
    parentNode: { removeChild: (node: unknown) => void };
  };
  documentElement: FakeElement;
  body: FakeElement;
  head: null;
  addEventListener: (type: string, listener: Listener) => void;
  querySelectorAll: () => unknown[];
  querySelector: () => FakeElement | null;
  getElementsByTagName: () => unknown[];
  createElement: () => {
    style: Record<string, unknown>;
    parentNode: null;
    appendChild: () => void;
  };
}

/** A just-enough window and document to run the injected script and drive its message handler. */
function boot(options: { readyState?: string } = {}) {
  const posted: PostedMessage[] = [];
  const styles: Array<[string, string]> = [];
  const dispatched: DispatchedEvent[] = [];
  const listeners = new Map<string, Listener[]>();
  const owner = {
    postMessage(message: unknown, target: string) {
      posted.push({ message: message as PostedMessage["message"], target, self: this });
    },
  };
  const removed: unknown[] = [];
  const body: FakeElement = {
    nodeType: 1,
    tagName: "BODY",
    id: "",
    textContent: "",
    parentElement: null,
  };
  const documentElement: FakeElement = {
    nodeType: 1,
    tagName: "HTML",
    style: { setProperty: (name: string, value: string) => styles.push([name, value]) },
    appendChild: () => undefined,
  };
  body.parentElement = documentElement;
  const add = (type: string, listener: Listener) =>
    listeners.set(type, [...(listeners.get(type) ?? []), listener]);
  const window: FakeWindow = {
    parent: owner,
    addEventListener: add,
    setInterval: () => 1,
    dispatchEvent: (event) => dispatched.push(event as DispatchedEvent),
    innerWidth: 800,
    innerHeight: 600,
    pageXOffset: 0,
    pageYOffset: 0,
  };
  const document: FakeDocument = {
    readyState: options.readyState ?? "complete",
    currentScript: {
      getAttribute: () => NONCE,
      parentNode: { removeChild: (node: unknown) => removed.push(node) },
    },
    documentElement,
    body,
    head: null,
    addEventListener: add,
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementsByTagName: () => [],
    createElement: () => ({ style: {}, parentNode: null, appendChild: () => undefined }),
  };
  const context = vm.createContext({
    window,
    document,
    CustomEvent: class {
      constructor(
        readonly type: string,
        readonly init: { detail: unknown },
      ) {}
    },
    Array,
    Object,
    Math,
    String,
    Number,
    isFinite,
  });
  vm.runInContext(overlayRuntimeSource(), context);

  const send = (data: unknown, source: unknown = owner) => {
    for (const listener of listeners.get("message") ?? []) listener({ source, data });
  };
  const fire = (type: string, event: Record<string, unknown>) => {
    const record = { type, preventDefaults: 0, stops: 0 };
    const full = {
      type,
      composedPath: () => [],
      preventDefault: () => record.preventDefaults++,
      stopImmediatePropagation: () => record.stops++,
      ...event,
    };
    for (const listener of listeners.get(type) ?? []) listener(full);
    return record;
  };
  return { posted, styles, dispatched, removed, owner, body, documentElement, send, fire };
}

const msg = (message: Record<string, unknown>) => envelope(NONCE, message as never);

describe("injected runtime", () => {
  test("is valid script text that cannot end its element", () => {
    const source = overlayRuntimeSource();
    expect(source).not.toMatch(/<\/script/iu);
    expect(source).not.toContain("<!--");
    expect(() => new vm.Script(source)).not.toThrow();
    expect(source).not.toContain(NONCE);
    expect(source).not.toContain("${");
  });

  test("announces ready to its parent with the nonce, removes its script and uses the captured postMessage", () => {
    const env = boot();
    expect(env.removed).toHaveLength(1);
    expect(env.posted).toHaveLength(1);
    expect(env.posted[0].target).toBe("*");
    expect(env.posted[0].self).toBe(env.owner);
    expect(parseInbound(env.posted[0].message, NONCE)).toEqual({ type: "ready" });
  });

  test("waits for DOMContentLoaded while the document is still loading", () => {
    const env = boot({ readyState: "loading" });
    expect(env.posted).toHaveLength(0);
  });

  test("applies tweak values as custom properties and fires amble-tweaks", () => {
    const env = boot();
    env.send(
      msg({
        type: "tweaks",
        values: { accentColor: "#ff0000", radius: 12, compact: true, off: false, corner_size: 3 },
      }),
    );
    expect(env.styles).toEqual([
      [tweakCssName("accentColor"), "#ff0000"],
      [tweakCssName("radius"), "12"],
      [tweakCssName("compact"), "1"],
      [tweakCssName("off"), "0"],
      [tweakCssName("corner_size"), "3"],
    ]);
    expect(env.dispatched).toHaveLength(1);
    expect(env.dispatched[0].type).toBe("amble-tweaks");
    expect(env.dispatched[0].init.detail).toEqual({
      accentColor: "#ff0000",
      radius: 12,
      compact: true,
      off: false,
      corner_size: 3,
    });
  });

  test("skips bad tweak keys and values, and caps the count", () => {
    const env = boot();
    const values: Record<string, unknown> = {
      "bad key": 1,
      "1abc": 2,
      nested: { a: 1 },
      nothing: null,
      infinite: Number.POSITIVE_INFINITY,
      long: "x".repeat(401),
      good: "ok",
    };
    for (let index = 0; index < 80; index += 1) values[`k${index}`] = index;
    env.send(msg({ type: "tweaks", values }));
    const names = env.styles.map(([name]) => name);
    expect(names).toContain("--tweak-good");
    expect(names).not.toContain("--tweak-nested");
    expect(names).not.toContain("--tweak-long");
    expect(names.length).toBeLessThanOrEqual(64);
  });

  test("ignores messages from another window, without a nonce or with the wrong one", () => {
    const env = boot();
    const good = msg({ type: "tweaks", values: { a: 1 } }) as Record<string, unknown>;
    env.send(good, { postMessage() {} });
    env.send(good, null);
    env.send({ ...good, nonce: "ffffffffffffffffffffffffffffffff" });
    env.send({ ...good, nonce: undefined });
    env.send({ ...good, ambleDesign: 2 });
    env.send("tweaks");
    env.send(null);
    expect(env.styles).toEqual([]);
    expect(env.dispatched).toEqual([]);
    env.send(good);
    expect(env.styles).toEqual([["--tweak-a", "1"]]);
  });

  test("a click only becomes a pick in comment mode, and the pick passes the panel's validator", () => {
    const env = boot();
    const heading: FakeElement = {
      nodeType: 1,
      tagName: "H1",
      id: "",
      textContent: "  Build   apps\nfrom your phone ",
      parentElement: env.body,
      previousElementSibling: null,
      nextElementSibling: null,
      getBoundingClientRect: () => ({ left: 100, top: 50, width: 200, height: 40 }),
    };
    const click = { target: heading, clientX: 150, clientY: 60, detail: 1 };
    const before = env.fire("click", click);
    expect(before.preventDefaults).toBe(0);
    expect(env.posted).toHaveLength(1);

    env.send(msg({ type: "mode", mode: "comment" }));
    const during = env.fire("click", click);
    expect(during.preventDefaults).toBe(1);
    expect(during.stops).toBe(1);
    const pick = env.posted.at(-1)!.message;
    expect(pick).toMatchObject({
      type: "pick",
      selector: "body > h1",
      tag: "h1",
      snippet: "Build apps from your phone",
      point: { x: 0.25, y: 0.25 },
      rect: { left: 100, top: 50, width: 200, height: 40 },
    });
    expect(parseInbound(pick, NONCE)?.type).toBe("pick");

    env.send(msg({ type: "mode", mode: "off" }));
    const after = env.fire("click", click);
    expect(after.preventDefaults).toBe(0);
  });

  test("a keyboard click picks the element centre and Escape is reported only in comment mode", () => {
    const env = boot();
    const button: FakeElement = {
      nodeType: 1,
      tagName: "BUTTON",
      id: "",
      textContent: "Go",
      parentElement: env.body,
      previousElementSibling: null,
      nextElementSibling: null,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 80, height: 30 }),
    };
    env.send(msg({ type: "mode", mode: "comment" }));
    env.fire("click", { target: button, clientX: 0, clientY: 0, detail: 0 });
    expect(env.posted.at(-1)!.message.point).toEqual({ x: 0.5, y: 0.5 });
    const count = env.posted.length;
    env.fire("keydown", { key: "Escape" });
    expect(env.posted.at(-1)!.message.type).toBe("escape");
    env.send(msg({ type: "mode", mode: "off" }));
    env.fire("keydown", { key: "Escape" });
    expect(env.posted.length).toBe(count + 1);
  });
});
