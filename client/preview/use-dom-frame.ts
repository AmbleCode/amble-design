import { useCallback, useDeferredValue, useEffect, useRef } from "react";
import { installBridgeListener, previewBridge, type PreviewBridge } from "../comments/bridge";
import {
  PREVIEW_SANDBOX,
  createDesignFrame,
  designBrowserWindow,
  previewDocument,
  type DomFrame,
} from "../frames";

interface HostNode {
  appendChild(child: unknown): void;
}

export interface DomFrameOptions {
  sandbox: string;
  title: string;
  html: string;
  /** Layout size of the document before scaling, in CSS pixels. */
  width: number;
  height: number;
  scale: number;
  interactive: boolean;
  /**
   * Attach the comment and tweak runtime. Defaults to true for the interactive preview; the
   * side-by-side breakpoints frames pass false because only one frame may answer the panel.
   */
  bridge?: boolean;
}

/**
 * Own one sandboxed iframe inside a React Native view (web only). Returns the ref callback for
 * the host view. The frame is created once per sandbox value and removed on unmount.
 */
export function useDomFrame(options: DomFrameOptions): (node: unknown) => void {
  const hostRef = useRef<HostNode | null>(null);
  const frameRef = useRef<DomFrame | null>(null);
  const bridgeRef = useRef<PreviewBridge | null>(null);
  const deferred = useDeferredValue(options.html);
  const { sandbox, title, width, height, scale, interactive } = options;
  const useBridge = options.bridge !== false;

  const attach = useCallback((node: unknown) => {
    hostRef.current = node as HostNode | null;
  }, []);

  useEffect(() => {
    const browser = designBrowserWindow();
    const host = hostRef.current;
    if (!browser || !host) return;
    const frame = createDesignFrame(browser, sandbox);
    host.appendChild(frame);
    frameRef.current = frame;
    // Stream B: only the interactive preview gets the comment and tweak runtime.
    if (sandbox === PREVIEW_SANDBOX && useBridge) {
      installBridgeListener();
      bridgeRef.current = previewBridge.attach(frame);
    }
    return () => {
      bridgeRef.current?.dispose();
      bridgeRef.current = null;
      frame.remove();
      frameRef.current = null;
    };
  }, [sandbox, useBridge]);

  useEffect(() => {
    if (frameRef.current) frameRef.current.title = title;
  }, [title]);

  useEffect(() => {
    const bridge = bridgeRef.current;
    frameRef.current?.setAttribute(
      "srcdoc",
      bridge ? bridge.document(deferred) : previewDocument(deferred),
    );
  }, [deferred, sandbox, useBridge]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    frame.style.width = `${width}px`;
    frame.style.height = `${height}px`;
    frame.style.transform = `scale(${scale})`;
    frame.style.pointerEvents = interactive ? "auto" : "none";
  }, [width, height, scale, interactive, sandbox]);

  return attach;
}
