// The design-system library as upstream ships it, plus its three built-in references (MIT).
// Built into server/codesign/generated/core.cjs by tools/codesign-ui/build.mjs.
import ibm from "../upstream/apps/desktop/resources/templates/brand-refs/ibm/DESIGN.md?raw";
import stripe from "../upstream/apps/desktop/resources/templates/brand-refs/stripe/DESIGN.md?raw";
import vercel from "../upstream/apps/desktop/resources/templates/brand-refs/vercel/DESIGN.md?raw";

export { DesignSystemLibrary } from "../upstream/apps/desktop/src/main/design-system-library";
export { generateDesignSystemSample } from "../upstream/apps/desktop/src/main/design-system-sample";
export { scanDesignSystem } from "../upstream/apps/desktop/src/main/design-system";
export { validateDesignMd } from "../upstream/packages/shared/src/design-md";

export const builtinDesignMd = { ibm, vercel, stripe };
