import { adoptDesignVariant, createDesignVariant } from "../../shared/actions";
import { adoptVariant, createVariant } from "../variants-service";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerVariantActions(
  server: DesignActionServer,
  { service }: DesignActionContext,
): void {
  server.handle(createDesignVariant, (input, context) =>
    createVariant(service, input, context, input),
  );
  server.handle(adoptDesignVariant, (input, context) =>
    adoptVariant(service, input, context, input),
  );
}
