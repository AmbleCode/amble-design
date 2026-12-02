import { getDesignPreset, listDesignPresets } from "../../shared/actions";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerPresetActions(
  server: DesignActionServer,
  { presets }: DesignActionContext,
): void {
  server.handle(listDesignPresets, async (input) => {
    const page = await presets.list({
      query: input.query,
      kind: input.kind,
      category: input.category,
      limit: input.limit,
      cursor: input.cursor,
    });
    const { nextCursor, craft, scaffolds, ...lists } = page;
    // Unfiltered calls keep the original three lists. Craft and scaffolds appear only when asked for
    // by kind, and nextCursor only when a single kind was paged.
    const extra =
      input.kind === "craft" ? { craft } : input.kind === "scaffold" ? { scaffolds } : undefined;
    const body = { ...lists, ...extra };
    return input.limit && input.kind ? { ...body, nextCursor } : body;
  });
  server.handle(getDesignPreset, (input) => presets.get(input.kind, input.id, input.path));
}
