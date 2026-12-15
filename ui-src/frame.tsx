// The preview iframe of the interface. In the packaged desktop app the page's content policy
// refuses the scripts of a `srcdoc` frame, so a design's own scripts, its element picker and its
// tweaks would not run. Where the app offers an isolated frame, the document is served from there
// instead. A design may load fonts, scripts and images from the public internet, as it can in
// Open CoDesign, so the frame is asked for with network access: public https and wss only, never
// this computer or its networks. Anywhere else (a browser, an older app) it stays a plain srcdoc.
import { forwardRef, useEffect, useState, type IframeHTMLAttributes } from "react";

interface IsolatedFrame {
  create(html: string, options?: { network?: boolean }): Promise<string | null>;
  release(url: string): Promise<void>;
}

function bridge(): IsolatedFrame | undefined {
  return (window as unknown as { ambleDesktop?: { isolatedFrame?: IsolatedFrame } }).ambleDesktop
    ?.isolatedFrame;
}

export const AmbleFrame = forwardRef<HTMLIFrameElement, IframeHTMLAttributes<HTMLIFrameElement>>(
  function AmbleFrame({ srcDoc, sandbox, ...rest }, ref) {
    const frame = typeof srcDoc === "string" && sandbox?.includes("allow-scripts") ? bridge() : undefined;
    const [registered, setRegistered] = useState<{ document: string; src: string | null } | null>(
      null,
    );
    useEffect(() => {
      if (!frame || typeof srcDoc !== "string") return;
      let url: string | null = null;
      let stale = false;
      frame.create(srcDoc, { network: true }).then(
        (created) => {
          url = created;
          if (stale) {
            if (created) void frame.release(created);
            return;
          }
          setRegistered({ document: srcDoc, src: created });
        },
        // Too many or too large to register: the plain frame still shows the design.
        () => !stale && setRegistered({ document: srcDoc, src: null }),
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
    return registered.src ? (
      <iframe ref={ref} sandbox={sandbox} src={registered.src} {...rest} />
    ) : (
      <iframe ref={ref} sandbox={sandbox} srcDoc={srcDoc} {...rest} />
    );
  },
);
