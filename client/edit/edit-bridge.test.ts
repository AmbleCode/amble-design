import vm from "node:vm";
import { describe, expect, test } from "vitest";
import { createBridgeHub, type BridgeFrame } from "../comments/bridge";
import { envelope, parseInbound } from "../comments/bridge-protocol";
import { overlayRuntimeSource } from "../comments/overlay-runtime";
import { parseEditTarget } from "./edit-target";

const NONCE = "0123456789abcdef0123456789abcdef";

const selection = {
  type: "edit-select",
  selector: "body > h1",
  tag: "h1",
  text: "Hello",
  styles: { color: "rgb(17, 24, 39)", "font-size": "34px" },
  attrs: { title: "Greeting" },
  rect: { left: 1, top: 2, width: 3, height: 4 },
};
const inbound = (message: Record<string, unknown>, nonce = NONCE) => ({
  ambleDesign: 1,
  nonce,
  ...message,
});

describe("edit-select validation", () => {
  test("accepts a well-formed report", () => {
    expect(parseInbound(inbound(selection), NONCE)).toMatchObject({
      type: "edit-select",
      target: { selector: "body > h1", tag: "h1", text: "Hello" },
    });
    expect(parseInbound(inbound({ ...selection, text: null }), NONCE)?.type).toBe("edit-select");
    expect(parseInbound(inbound({ type: "edit-gone", selector: "body > h1" }), NONCE)).toEqual({
      type: "edit-gone",
      selector: "body > h1",
    });
  });

  test("rejects the wrong nonce and every malformed field", () => {
    expect(parseInbound(inbound(selection, "f".repeat(32)), NONCE)).toBeNull();
    for (const bad of [
      { selector: "" },
      { selector: "x".repeat(5000) },
      { tag: "<script>" },
      { text: 5 },
      { text: "x".repeat(6000) },
      { styles: "color" },
      { styles: { color: 3 } },
      { styles: { color: "x".repeat(200) } },
      { attrs: { href: "x".repeat(600) } },
      { rect: { left: 0, top: 0, width: -1, height: 1 } },
      { rect: { left: Number.NaN, top: 0, width: 1, height: 1 } },
      { rect: null },
    ]) {
      expect(parseInbound(inbound({ ...selection, ...bad }), NONCE)).toBeNull();
    }
    expect(parseInbound(inbound({ type: "edit-gone", selector: "" }), NONCE)).toBeNull();
  });

  test("unknown style and attribute keys are dropped, never forwarded", () => {
    const parsed = parseEditTarget({
      ...selection,
      styles: { color: "red", "--evil": "x", position: "fixed" },
      attrs: { onclick: "boom()", alt: "a" },
    });
    expect(parsed?.styles).toEqual({ color: "red" });
    expect(parsed?.attrs).toEqual({ alt: "a" });
  });
});

describe("in-frame edit messages", () => {
  test("accepts bounded inline text and toolbar styles, and nothing else", () => {
    expect(
      parseInbound(
        inbound({
          type: "edit-text",
          selector: "body > h1",
          tag: "h1",
          before: "Old",
          after: "New",
        }),
        NONCE,
      ),
    ).toEqual({ type: "edit-text", selector: "body > h1", tag: "h1", before: "Old", after: "New" });
    expect(
      parseInbound(
        inbound({
          type: "edit-style",
          selector: "body > h1",
          tag: "h1",
          property: "font-weight",
          value: "700",
        }),
        NONCE,
      ),
    ).toEqual({
      type: "edit-style",
      selector: "body > h1",
      tag: "h1",
      property: "font-weight",
      value: "700",
    });

    for (const bad of [
      { type: "edit-text", selector: "", tag: "h1", before: "a", after: "b" },
      { type: "edit-text", selector: "body > h1", tag: "<script>", before: "a", after: "b" },
      { type: "edit-text", selector: "body > h1", tag: "h1", before: 1, after: "b" },
      { type: "edit-text", selector: "body > h1", tag: "h1", before: "a", after: "x".repeat(6000) },
      {
        type: "edit-style",
        selector: "body > h1",
        tag: "h1",
        property: "position",
        value: "fixed",
      },
      {
        type: "edit-style",
        selector: "body > h1",
        tag: "h1",
        property: "font-weight",
        value: "800",
      },
      {
        type: "edit-style",
        selector: "body > h1",
        tag: "h1",
        property: "text-align",
        value: "justify",
      },
      {
        type: "edit-style",
        selector: "x".repeat(2100),
        tag: "h1",
        property: "text-align",
        value: "left",
      },
    ]) {
      expect(parseInbound(inbound(bad), NONCE)).toBeNull();
    }
  });
});

function fakeFrame() {
  const sent: PostedMessage[] = [];
  const window = { postMessage: (message: unknown) => sent.push(message as PostedMessage) };
  const frame: BridgeFrame = { contentWindow: window };
  return { frame, window, sent };
}

describe("hub in Edit mode", () => {
  function hub() {
    return createBridgeHub({ random: () => NONCE, build: (html) => html });
  }

  test("element reports only reach listeners while Edit mode is on", () => {
    const target = hub();
    const { frame, window, sent } = fakeFrame();
    target.attach(frame);
    const reports: string[] = [];
    const gone: string[] = [];
    target.on("edit-select", (value) => reports.push(value.selector));
    target.on("edit-gone", (selector) => gone.push(selector));
    const deliver = (message: Record<string, unknown>) =>
      target.handleMessage({ source: window, origin: "null", data: inbound(message) });
    deliver({ type: "ready" });
    expect(deliver(selection)).toBe(false);
    target.setMode("comment");
    expect(deliver(selection)).toBe(false);
    target.setMode("edit");
    expect(sent.at(-1)).toMatchObject({ type: "mode", mode: "edit" });
    expect(deliver(selection)).toBe(true);
    expect(deliver({ type: "edit-gone", selector: "body > p" })).toBe(true);
    expect(reports).toEqual(["body > h1"]);
    expect(gone).toEqual(["body > p"]);
    // A comment pick is not an edit report.
    expect(
      deliver({
        type: "pick",
        selector: "h1",
        tag: "h1",
        snippet: "",
        point: { x: 0, y: 0 },
        rect: { left: 0, top: 0, width: 1, height: 1 },
      }),
    ).toBe(false);
  });

  test("edit-text and edit-style reach listeners only in Edit mode", () => {
    const target = hub();
    const { frame, window } = fakeFrame();
    target.attach(frame);
    const texts: string[] = [];
    const styles: string[] = [];
    target.on("edit-text", (value) =>
      texts.push(`${value.selector}:${value.before}>${value.after}`),
    );
    target.on("edit-style", (value) => styles.push(`${value.property}=${value.value}`));
    const deliver = (message: Record<string, unknown>) =>
      target.handleMessage({ source: window, origin: "null", data: inbound(message) });
    deliver({ type: "ready" });
    expect(
      deliver({ type: "edit-text", selector: "body > h1", tag: "h1", before: "a", after: "b" }),
    ).toBe(false);
    target.setMode("edit");
    expect(
      deliver({ type: "edit-text", selector: "body > h1", tag: "h1", before: "a", after: "b" }),
    ).toBe(true);
    expect(
      deliver({
        type: "edit-style",
        selector: "body > h1",
        tag: "h1",
        property: "text-align",
        value: "center",
      }),
    ).toBe(true);
    expect(
      deliver({
        type: "edit-style",
        selector: "body > h1",
        tag: "h1",
        property: "position",
        value: "fixed",
      }),
    ).toBe(false);
    expect(texts).toEqual(["body > h1:a>b"]);
    expect(styles).toEqual(["text-align=center"]);
  });

  test("inline-edit is sent only in Edit mode", () => {
    const target = hub();
    const { frame, window, sent } = fakeFrame();
    target.attach(frame);
    target.handleMessage({ source: window, origin: "null", data: inbound({ type: "ready" }) });
    const count = () => sent.filter((message) => message.type === "inline-edit").length;
    target.inlineEdit("body > h1");
    expect(count()).toBe(0);
    target.setMode("edit");
    target.inlineEdit("body > h1");
    expect(sent.at(-1)).toMatchObject({ type: "inline-edit", selector: "body > h1", nonce: NONCE });
    expect(count()).toBe(1);
  });

  test("inspect is sent only in Edit mode and from the panel's window only", () => {
    const target = hub();
    const { frame, window, sent } = fakeFrame();
    target.attach(frame);
    target.handleMessage({ source: window, origin: "null", data: inbound({ type: "ready" }) });
    target.inspect("body > h1");
    expect(sent.some((message) => message.type === "inspect")).toBe(false);
    target.setMode("edit");
    target.inspect("body > h1");
    expect(sent.at(-1)).toMatchObject({ type: "inspect", selector: "body > h1", nonce: NONCE });
    // A frame that is not the registered window cannot make the hub emit.
    const other = fakeFrame();
    const reports: string[] = [];
    target.on("edit-select", (value) => reports.push(value.selector));
    expect(
      target.handleMessage({ source: other.window, origin: "null", data: inbound(selection) }),
    ).toBe(false);
    expect(
      target.handleMessage({
        source: window,
        origin: "https://evil.example",
        data: inbound(selection),
      }),
    ).toBe(false);
    expect(reports).toEqual([]);
  });
});

type Listener = (event: Record<string, unknown>) => void;
interface PostedMessage {
  type?: string;
  [key: string]: unknown;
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
  parent: { postMessage: (message: unknown) => void };
  addEventListener: (type: string, listener: Listener) => void;
  setInterval: () => number;
  dispatchEvent: () => void;
  innerWidth: number;
  innerHeight: number;
  pageXOffset: number;
  pageYOffset: number;
  getComputedStyle: () => { getPropertyValue: (name: string) => string };
}
interface FakeDocument {
  readyState: string;
  currentScript: { getAttribute: () => string; parentNode: { removeChild: () => void } };
  documentElement: FakeElement;
  body: FakeElement;
  head: null;
  addEventListener: (type: string, listener: Listener) => void;
  querySelectorAll: () => unknown[];
  querySelector: (selector: string) => FakeElement | null;
  getElementsByTagName: () => unknown[];
  createElement: () => {
    style: Record<string, unknown>;
    parentNode: null;
    appendChild: () => void;
  };
}

/** The injected script in a just-enough DOM, so Edit mode's pick and inspect run for real. */
function bootRuntime() {
  const posted: PostedMessage[] = [];
  const listeners = new Map<string, Listener[]>();
  const owner = { postMessage: (message: unknown) => posted.push(message as PostedMessage) };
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
    style: { setProperty: () => undefined },
    appendChild: () => undefined,
  };
  body.parentElement = documentElement;
  const add = (type: string, listener: Listener) =>
    listeners.set(type, [...(listeners.get(type) ?? []), listener]);
  const heading: FakeElement = {
    nodeType: 1,
    tagName: "H1",
    id: "",
    textContent: "  Big   news ",
    children: [],
    parentElement: body,
    previousElementSibling: null,
    nextElementSibling: null,
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 200, height: 40 }),
    getAttribute: (name: string) => (name === "title" ? "Greeting" : null),
  };
  const wrapper: FakeElement = {
    ...heading,
    tagName: "DIV",
    children: [heading],
    textContent: "x",
  };
  const window: FakeWindow = {
    parent: owner,
    addEventListener: add,
    setInterval: () => 1,
    dispatchEvent: () => undefined,
    innerWidth: 800,
    innerHeight: 600,
    pageXOffset: 0,
    pageYOffset: 0,
    getComputedStyle: () => ({
      getPropertyValue: (name: string) =>
        ({ color: "rgb(17, 24, 39)", "font-size": "34px", opacity: "1" })[name] ?? "",
    }),
  };
  const document: FakeDocument = {
    readyState: "complete",
    currentScript: { getAttribute: () => NONCE, parentNode: { removeChild: () => undefined } },
    documentElement,
    body,
    head: null,
    addEventListener: add,
    querySelectorAll: () => [],
    querySelector: (selector: string) => (selector === "body > h1" ? heading : null),
    getElementsByTagName: () => [],
    createElement: () => ({ style: {}, parentNode: null, appendChild: () => undefined }),
  };
  vm.runInContext(
    overlayRuntimeSource(),
    vm.createContext({
      window,
      document,
      Array,
      Object,
      Math,
      String,
      Number,
      isFinite,
      CustomEvent: class {
        type = "";
      },
    }),
  );
  const send = (data: unknown) => {
    for (const listener of listeners.get("message") ?? []) listener({ source: owner, data });
  };
  const fire = (type: string, event: Record<string, unknown>) => {
    const record = { prevented: 0 };
    const full = {
      type,
      composedPath: () => [],
      preventDefault: () => record.prevented++,
      stopImmediatePropagation: () => undefined,
      ...event,
    };
    for (const listener of listeners.get(type) ?? []) listener(full);
    return record;
  };
  return { posted, send, fire, heading, wrapper };
}

describe("injected runtime in Edit mode", () => {
  test("a click reports the element for editing and blocks the design's own handlers", () => {
    const env = bootRuntime();
    const msg = (message: Record<string, unknown>) => envelope(NONCE, message as never);
    expect(
      env.fire("click", { target: env.heading, clientX: 1, clientY: 1, detail: 1 }).prevented,
    ).toBe(0);
    env.send(msg({ type: "mode", mode: "edit" }));
    const blocked = env.fire("click", { target: env.heading, clientX: 1, clientY: 1, detail: 1 });
    expect(blocked.prevented).toBe(1);
    const report = env.posted.at(-1);
    expect(report).toMatchObject({
      type: "edit-select",
      selector: "body > h1",
      tag: "h1",
      text: "  Big   news ",
      styles: { color: "rgb(17, 24, 39)", "font-size": "34px", opacity: "1" },
      attrs: { title: "Greeting" },
    });
    // What the frame sends passes the panel's validation, nonce included.
    expect(parseInbound(report, NONCE)?.type).toBe("edit-select");
  });

  test("an element with child elements reports no editable text", () => {
    const env = bootRuntime();
    env.send(envelope(NONCE, { type: "mode", mode: "edit" } as never));
    env.fire("click", { target: env.wrapper, clientX: 1, clientY: 1, detail: 1 });
    expect(env.posted.at(-1)!.text).toBeNull();
  });

  test("inspect re-reports a known element and says when it is gone", () => {
    const env = bootRuntime();
    env.send(envelope(NONCE, { type: "inspect", selector: "body > h1" } as never));
    expect(env.posted.at(-1)).toMatchObject({ type: "edit-select", tag: "h1" });
    env.send(envelope(NONCE, { type: "inspect", selector: "body > nope" } as never));
    expect(env.posted.at(-1)).toEqual(
      expect.objectContaining({ type: "edit-gone", selector: "body > nope" }),
    );
    const count = env.posted.length;
    env.send(envelope(NONCE, { type: "inspect", selector: "x".repeat(2100) } as never));
    env.send(envelope("f".repeat(32), { type: "inspect", selector: "body > h1" } as never));
    env.send({ type: "inspect", selector: "body > h1" });
    expect(env.posted).toHaveLength(count);
  });

  test("inline-edit starts in-frame editing and Enter commits the new text", () => {
    const env = bootRuntime();
    env.send(envelope(NONCE, { type: "mode", mode: "edit" } as never));
    env.send(envelope(NONCE, { type: "inline-edit", selector: "body > h1" } as never));
    env.heading.textContent = "  New   title ";
    env.fire("keydown", { key: "Enter", shiftKey: false });
    const report = env.posted.at(-1)!;
    expect(report).toMatchObject({
      type: "edit-text",
      selector: "body > h1",
      tag: "h1",
      before: "  Big   news ",
      after: "  New   title ",
    });
    expect(parseInbound(report, NONCE)?.type).toBe("edit-text");
  });

  test("Escape abandons the in-frame text edit and keeps the old text", () => {
    const env = bootRuntime();
    env.send(envelope(NONCE, { type: "mode", mode: "edit" } as never));
    env.send(envelope(NONCE, { type: "inline-edit", selector: "body > h1" } as never));
    const count = env.posted.length;
    env.heading.textContent = "Discarded";
    env.fire("keydown", { key: "Escape" });
    expect(env.posted).toHaveLength(count);
    expect(env.heading.textContent).toBe("  Big   news ");
  });
});
