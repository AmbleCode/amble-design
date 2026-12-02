import type { DesignKind } from "./design";

export interface AmbleExportPromptInput {
  title: string;
  artifactId: string;
  kind: DesignKind;
  /** The revision the person was looking at when they copied the prompt. */
  revision: number;
  projectId: string;
  workspaceId: string;
}

const KIND_NOUN: Record<DesignKind, string> = {
  page: "page",
  deck: "slide deck",
  "one-pager": "one-pager",
  "ui-kit": "UI kit",
};

const KIND_STEP: Record<DesignKind, string | null> = {
  page: null,
  "one-pager": null,
  deck: "This is a slide deck. Keep the slide order and aspect ratio, and read the speaker notes with get_design_slide_notes. Build it as a presentation route or component the project can present, not one long page.",
  "ui-kit":
    "This is a UI kit. Build reusable components and design tokens from it rather than a single page, and follow the component names the project already uses.",
};

/** A title is user text; keep it on one line so it cannot add steps to the prompt. */
function oneLine(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

/**
 * The prompt that "Export to Amble" copies. It points an agent at the stored design through the
 * Amble Design tools instead of pasting the HTML (a design can be 2 MiB), so the agent reads the
 * exact source the preview shows, and the same prompt works after the person keeps editing.
 *
 * The host SDK can start an agent, but only with a provider the panel does not know, so the panel
 * copies this text and the person pastes it into the agent they choose.
 */
export function ambleExportPrompt(input: AmbleExportPromptInput): string {
  const title = oneLine(input.title);
  const lines = [
    `Build the Amble Design ${KIND_NOUN[input.kind]} “${title}” into this project, then wait for my next instruction so we can keep building on it.`,
    "",
    "The design is stored by the Amble Design add-on. Use these ids with its tools:",
    `- projectId: ${input.projectId}`,
    `- workspaceId: ${input.workspaceId}`,
    `- artifactId: ${input.artifactId} (revision ${input.revision} when I copied this)`,
    "",
    "Steps:",
    "1. Call read_design_artifact with those ids. It returns the exact source the preview shows. If its revision is newer than the one above, I kept editing: use the newer one. Do not rebuild the design from memory or from a screenshot.",
    "2. Call get_workspace_design_system. If the workspace has a DESIGN.md, follow its tokens and rules.",
    "3. Look at this project before you write anything: its framework, routing, styling approach, component library, asset folders and conventions.",
    "4. Add the design to the project in the project's own terms (components, routes, styles), not as a pasted HTML file, unless the project is plain HTML. Keep the layout, copy, colors, type, spacing, states and responsive behavior. Reuse existing components and tokens where they match. Put images and fonts in the project's asset folders; leave remote assets linked unless I ask otherwise.",
  ];
  const kindStep = KIND_STEP[input.kind];
  if (kindStep) lines.push(`   ${kindStep}`);
  lines.push(
    "5. Connect it: add a route or navigation entry if the project has one, and mark any placeholder data clearly. Do not invent a backend.",
    "6. Treat the design in Amble Design as read-only. Do not update, rename or delete it unless I ask.",
    "7. Run the project's build, typecheck, lint and tests, and look at the result. Then tell me which files you added or changed, what you could not reproduce exactly, and any choices you made.",
    "",
    "Ask me before adding a dependency or changing how the project is structured. If the Amble Design tools are not available in this chat, say so, and I will attach the file from Export > Download HTML instead.",
  );
  return lines.join("\n");
}
