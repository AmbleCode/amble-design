import { getDesignGuide } from "../../shared/actions";
import { DESIGN_GUIDE } from "../../shared/guide";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerGuideActions(
  server: DesignActionServer,
  _context: DesignActionContext,
): void {
  server.handle(getDesignGuide, () => ({ guide: DESIGN_GUIDE }));
}
