import { checkDesignAccessibilityRpc } from "../../shared/actions";
import { checkAccessibility } from "../../shared/a11y";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerA11yActions(
  server: DesignActionServer,
  { service }: DesignActionContext,
): void {
  server.handle(checkDesignAccessibilityRpc, async (input, context) => {
    const document = await service.read(input, context, input.artifactId);
    return checkAccessibility(document.html);
  });
}
