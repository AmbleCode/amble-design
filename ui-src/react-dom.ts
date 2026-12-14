// The add-on cannot load a second react-dom. Upstream only uses portals to lift popovers to the
// body; rendering them in place keeps them inside the interface root, where its styles apply.
import type { ReactNode } from "react";
export const createPortal = (children: ReactNode) => children;
export const flushSync = <T>(run: () => T) => run();
