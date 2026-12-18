import { getDesignPreset, listDesignPresets } from "../../shared/actions";
import { getProjectPreset, listProjectPresets, type PresetKind } from "../presets/project";
import type { DesignActionContext, DesignActionServer } from "./context";

const LISTS = {
  system: "systems",
  skill: "skills",
  template: "templates",
  craft: "craft",
  scaffold: "scaffolds",
} as const;
const DEFAULT_KINDS: PresetKind[] = ["system", "skill", "template"];

export function registerPresetActions(
  server: DesignActionServer,
  { presets }: DesignActionContext,
): void {
  server.handle(listDesignPresets, async (input, host) => {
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
    // The project's own come first, on the first page.
    if (!input.cursor && (!input.category || input.category === "This project")) {
      for (const kind of input.kind ? [input.kind] : DEFAULT_KINDS) {
        const own = await listProjectPresets(input, host, kind, input.query);
        if (own.length === 0) continue;
        const key = LISTS[kind];
        const replaced = new Set(own.map((item) => item.id));
        const bundled = (body as Record<string, { id: string }[] | undefined>)[key] ?? [];
        Object.assign(body, { [key]: [...own, ...bundled.filter((i) => !replaced.has(i.id))] });
      }
    }
    return input.limit && input.kind ? { ...body, nextCursor } : body;
  });
  server.handle(getDesignPreset, async (input, host) => {
    const own = await getProjectPreset(input, host, input.kind, input.id, input.path);
    return own ?? presets.get(input.kind, input.id, input.path);
  });
}
