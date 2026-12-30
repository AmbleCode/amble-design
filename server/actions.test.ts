import { describe, expect, test } from "vitest";
import {
  designAgentOperationNames,
  directEditOperationNames,
  exportFileOperationNames,
  tokenExportOperationNames,
  variantOperationNames,
  a11yOperationNames,
  filesOperationNames,
  previewOperationNames,
  previewPanelOperationNames,
  designSystemOperationNames,
  designSystemPanelOperationNames,
  sourceEditOperationNames,
  checkOperationNames,
  streamBOperationNames,
  streamBPanelOperationNames,
  streamCOperationNames,
  streamDOperationNames,
  streamDPanelOperationNames,
  studioStateOperationNames,
  projectOperationNames,
  researchOperationNames,
  studioStatePanelOperationNames,
} from "../shared/actions";
import { registerDesignActions } from "./actions";
import type { DesignService } from "./design-service";

const EXPECTED_AGENT_OPERATIONS = [
  "list_design_artifacts",
  "read_design_artifact",
  "create_design_artifact",
  "update_design_artifact",
  "rename_design_artifact",
  "delete_design_artifact",
  "undo_design_edit",
  "redo_design_edit",
  "get_design_guide",
  "import_design_markup",
  "list_design_presets",
  "get_design_preset",
  // Each stream appends its own operations; their contracts and handlers are tested beside them.
  ...streamBOperationNames,
  ...streamCOperationNames,
  ...streamDOperationNames,
  // The design-gap batch (direct edits, token export, variants, accessibility, PPTX).
  ...directEditOperationNames,
  ...tokenExportOperationNames,
  ...exportFileOperationNames,
  ...variantOperationNames,
  ...a11yOperationNames,
  // Multi-file designs, preview sources and the design-system library.
  ...filesOperationNames,
  ...previewOperationNames,
  ...designSystemOperationNames,
  ...checkOperationNames,
  ...studioStateOperationNames,
  ...projectOperationNames,
  ...researchOperationNames,
];

describe("RPC aggregators", () => {
  test("advertise the same agent operations as before the split", () => {
    expect([...designAgentOperationNames].sort()).toEqual([...EXPECTED_AGENT_OPERATIONS].sort());
  });

  test("register a handler for every operation plus composer attachment search", () => {
    const handled: string[] = [];
    registerDesignActions(
      { handle: ((contract: { name: string }) => handled.push(contract.name)) as never },
      {} as DesignService,
    );
    expect(handled.sort()).toEqual(
      [
        ...EXPECTED_AGENT_OPERATIONS,
        ...streamBPanelOperationNames,
        ...streamDPanelOperationNames,
        ...previewPanelOperationNames,
        ...designSystemPanelOperationNames,
        ...sourceEditOperationNames,
        ...studioStatePanelOperationNames,
        "search_design_attachments",
      ].sort(),
    );
  });

  test("list_design_presets without filters keeps the three-list shape", async () => {
    const handlers = new Map<string, (input: unknown, context: unknown) => unknown>();
    registerDesignActions(
      {
        handle: ((
          contract: { name: string },
          handler: (input: unknown, context: unknown) => unknown,
        ) => handlers.set(contract.name, handler)) as never,
      },
      {} as DesignService,
    );
    const listed = (await handlers.get("list_design_presets")!(
      { projectId: "p", workspaceId: "w" },
      {},
    )) as Record<string, unknown>;
    expect(Object.keys(listed).sort()).toEqual(["skills", "systems", "templates"]);
    const paged = (await handlers.get("list_design_presets")!(
      { projectId: "p", workspaceId: "w", kind: "template", limit: 5 },
      {},
    )) as { templates: unknown[]; nextCursor: string | null };
    expect(paged.templates).toHaveLength(5);
    expect(paged.nextCursor).toBe("5");
  });
});
