// The preview iframe of the interface. In the packaged desktop app the page's content policy
// refuses the scripts of a `srcdoc` frame, so a design's own scripts, its element picker and its
// tweaks would not run. Where the app offers an isolated frame, the document is shown there
// instead. A design may load fonts, scripts and images from the public internet, as it can in
// Open CoDesign, so the frame is asked for with network access: public https and wss only, never
// this computer or its networks. Anywhere else (a browser, an older app) it stays a plain srcdoc.
//
// Two generations of the app's bridge exist. The first returns an address for an iframe. The
// second (the one that switches WebRTC off) returns a ticket for a separate web view; there the
// document is not in an iframe at all, so this component stands in for the iframe: its ref has a
// `contentWindow` whose `postMessage` reaches the document, and the document's messages arrive as
// ordinary `message` events on the window with that same object as their source.
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type IframeHTMLAttributes,
} from "react";

interface FrameTicket {
  url: string;
  partition: string;
}
type Created = string | FrameTicket | null;

interface IsolatedFrame {
  create(html: string, options?: { network?: boolean }): Promise<Created>;
  release(url: string): Promise<void>;
}

const MESSAGE_CHANNEL = "lyre:isolated-frame:message";
const LOADED_CHANNEL = "lyre:isolated-frame:loaded";

interface FrameWebview extends HTMLElement {
  send(channel: string, ...args: unknown[]): void;
}

function bridge(): IsolatedFrame | undefined {
  return (window as unknown as { ambleDesktop?: { isolatedFrame?: IsolatedFrame } }).ambleDesktop
    ?.isolatedFrame;
}

function addressOf(created: Created): string | null {
  return typeof created === "string" ? created : (created?.url ?? null);
}

type Props = IframeHTMLAttributes<HTMLIFrameElement>;

/** The document in a separate web view, behaving to its callers like the iframe it replaces. */
const WebviewFrame = forwardRef<HTMLIFrameElement, Props & { ticket: FrameTicket }>(
  function WebviewFrame({ ticket, onLoad, style, className, title }, ref) {
    const host = useRef<HTMLDivElement | null>(null);
    const view = useRef<FrameWebview | null>(null);
    const onLoadRef = useRef(onLoad);
    onLoadRef.current = onLoad;
    // One stable stand-in per mounted web view; its identity is what callers compare `source` to.
    const contentWindow = useMemo(
      () => ({
        postMessage(data: unknown) {
          try {
            view.current?.send(MESSAGE_CHANNEL, JSON.stringify(data));
          } catch {
            // The web view is not ready or went away; the caller's next message goes through.
          }
        },
      }),
      [ticket.url],
    );
    useImperativeHandle(
      ref,
      () => {
        const element = host.current as unknown as HTMLIFrameElement;
        Object.defineProperty(element, "contentWindow", {
          configurable: true,
          get: () => contentWindow,
        });
        return element;
      },
      [contentWindow],
    );
    useEffect(() => {
      const container = host.current;
      if (!container) return;
      // The session is named before the address, or the first load happens in the wrong one.
      const element = document.createElement("webview") as FrameWebview;
      element.setAttribute("partition", ticket.partition);
      element.style.cssText = "display:flex;flex:1;width:100%;height:100%;border:0;";
      element.addEventListener("ipc-message", (event) => {
        const { channel, args } = event as Event & { channel: string; args: unknown[] };
        if (channel === LOADED_CHANNEL) {
          onLoadRef.current?.({ currentTarget: container, target: container } as never);
        } else if (channel === MESSAGE_CHANNEL && typeof args[0] === "string") {
          let data: unknown;
          try {
            data = JSON.parse(args[0]);
          } catch {
            return;
          }
          const message = new Event("message");
          Object.defineProperties(message, {
            data: { value: data },
            source: { value: contentWindow },
            origin: { value: "null" },
          });
          window.dispatchEvent(message);
        }
      });
      element.setAttribute("src", ticket.url);
      view.current = element;
      container.append(element);
      return () => {
        view.current = null;
        element.remove();
      };
    }, [ticket.url, ticket.partition, contentWindow]);
    return <div ref={host} title={title} className={className} style={{ display: "flex", ...style }} />;
  },
);

export const AmbleFrame = forwardRef<HTMLIFrameElement, Props>(function AmbleFrame(
  { srcDoc, sandbox, ...rest },
  ref,
) {
  const frame = typeof srcDoc === "string" && sandbox?.includes("allow-scripts") ? bridge() : undefined;
  const [registered, setRegistered] = useState<{ document: string; created: Created } | null>(null);
  useEffect(() => {
    if (!frame || typeof srcDoc !== "string") return;
    let url: string | null = null;
    let stale = false;
    frame.create(srcDoc, { network: true }).then(
      (created) => {
        url = addressOf(created);
        if (stale) {
          if (url) void frame.release(url);
          return;
        }
        setRegistered({ document: srcDoc, created });
      },
      // Too many or too large to register: the plain frame still shows the design.
      () => !stale && setRegistered({ document: srcDoc, created: null }),
    );
    return () => {
      stale = true;
      if (url) void frame.release(url);
      setRegistered(null);
    };
  }, [frame, srcDoc]);

  if (!frame) return <iframe ref={ref} sandbox={sandbox} srcDoc={srcDoc} {...rest} />;
  // Nothing is shown until the address exists, so the frame loads once, not twice.
  if (registered?.document !== srcDoc) return <div style={rest.style} className={rest.className} />;
  const created = registered.created;
  if (created && typeof created === "object") {
    return <WebviewFrame ref={ref} ticket={created} {...rest} />;
  }
  return created ? (
    <iframe ref={ref} sandbox={sandbox} src={created} {...rest} />
  ) : (
    <iframe ref={ref} sandbox={sandbox} srcDoc={srcDoc} {...rest} />
  );
});
