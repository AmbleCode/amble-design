import { patchDesignElements } from "../../shared/actions";
import { patchElements } from "../direct-edit-service";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerDirectEditActions(
  server: DesignActionServer,
  { service }: DesignActionContext,
): void {
  server.handle(patchDesignElements, (input, context) =>
    patchElements(service, input, context, input),
  );
}
