// The scripted model: every Design tool an agent is offered, called through Amble's own tool path
// with the effect checked. Run by the shared plugin suite (AmbleCode/amble-plugins, suite/).
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";

const page = (heading) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Suite</title><style>:root{--brand:#2255ee;--space:8px}body{margin:40px;font-family:sans-serif;color:var(--brand)}</style></head><body><h1 id="title">${heading}</h1><p id="line">Made by the suite.</p><p id="tweak"></p><script>const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{"label":"first"}/*EDITMODE-END*/;document.getElementById("tweak").textContent = TWEAK_DEFAULTS.label;</script></body></html>`;

const deck = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Deck</title><style>body{margin:0}section{width:1280px;height:720px;padding:80px;box-sizing:border-box}</style></head><body><section data-slide id="one"><h1>One</h1></section><section data-slide id="two"><h1>Two</h1></section></body></html>`;

const revision = async (call) => (await call("list_design_artifacts")).revision;

/** A design of this scenario's own, so one broken feature does not hide the others. */
async function make(call, title, html = page("First"), kind = "page") {
  const made = await call("create_design_artifact", {
    title,
    kind,
    html,
    expectedRevision: await revision(call),
  });
  return made.document.artifact.id;
}

const read = async (call, artifactId) => (await call("read_design_artifact", { artifactId })).html;

export default [
  {
    name: "artifacts-and-history",
    async run({ call, refused, expect }) {
      await call("get_design_guide");
      const artifactId = await make(call, "Suite page");
      const listed = await call("list_design_artifacts");
      expect(listed.artifacts.map((item) => item.id)).toContain(artifactId);
      await refused("update_design_artifact", {
        artifactId,
        html: page("Stale"),
        expectedRevision: listed.revision + 50,
      });
      await call("update_design_artifact", {
        artifactId,
        html: page("Second"),
        expectedRevision: listed.revision,
      });
      expect(await read(call, artifactId)).toContain("Second");
      await call("undo_design_edit", { artifactId, expectedRevision: await revision(call) });
      expect(await read(call, artifactId)).toContain("First");
      await call("redo_design_edit", { artifactId, expectedRevision: await revision(call) });
      expect(await read(call, artifactId)).toContain("Second");

      const { revisions } = await call("list_design_revisions", { artifactId });
      const oldest = revisions.at(-1).revision;
      const old = await call("read_design_revision", { artifactId, revision: oldest });
      expect(JSON.stringify(old)).toContain("First");
      await call("restore_design_revision", {
        artifactId,
        revision: oldest,
        expectedRevision: await revision(call),
      });
      expect(await read(call, artifactId)).toContain("First");

      await call("rename_design_artifact", {
        artifactId,
        title: "Renamed page",
        expectedRevision: await revision(call),
      });
      await call("duplicate_design_artifact", {
        artifactId,
        title: "Copied page",
        expectedRevision: await revision(call),
      });
      const after = await call("list_design_artifacts");
      expect(after.artifacts.map((item) => item.title)).toEqual(
        expect.arrayContaining(["Renamed page", "Copied page"]),
      );
      const order = after.artifacts.map((item) => item.id).reverse();
      await call("reorder_design_artifacts", {
        artifactIds: order,
        expectedRevision: after.revision,
      });
      expect((await call("list_design_artifacts")).artifacts.map((item) => item.id)).toEqual(order);
      await call("delete_design_artifact", {
        artifactId,
        expectedRevision: await revision(call),
      });
      expect((await call("list_design_artifacts")).artifacts.map((item) => item.id)).not.toContain(
        artifactId,
      );
      await call("import_design_markup", {
        markup: page("Imported"),
        artifactId: null,
        expectedRevision: await revision(call),
      });
    },
  },
  {
    name: "variants-and-direct-edits",
    async run({ call, expect }) {
      const artifactId = await make(call, "Edit me");
      await call("patch_design_elements", {
        edits: [{ op: "text", selector: "#title", tag: "h1", text: "Patched" }],
        artifactId,
        expectedRevision: await revision(call),
      });
      expect(await read(call, artifactId)).toContain("Patched");
      const variant = await call("create_design_variant", {
        artifactId,
        expectedRevision: await revision(call),
      });
      const variantId = variant.document.artifact.id;
      await call("update_design_artifact", {
        artifactId: variantId,
        html: page("Variant wins"),
        expectedRevision: await revision(call),
      });
      await call("adopt_design_variant", {
        artifactId: variantId,
        expectedRevision: await revision(call),
      });
      expect(await read(call, artifactId)).toContain("Variant wins");
    },
  },
  {
    name: "comments-and-tweaks",
    async run({ call, expect }) {
      const artifactId = await make(call, "Notes");
      await call("add_design_comment", {
        artifactId,
        text: "Make it warmer",
        author: "agent",
        expectedRevision: await revision(call),
      });
      const list = () => call("list_design_comments", { artifactId, status: "all" });
      const commentId = (await list()).comments[0].id;
      await call("update_design_comment", {
        artifactId,
        commentId,
        text: "Make it cooler",
        expectedRevision: await revision(call),
      });
      await call("resolve_design_comment", {
        artifactId,
        commentId,
        resolution: "Done",
        expectedRevision: await revision(call),
      });
      expect(JSON.stringify(await list())).toContain("Make it cooler");
      await call("delete_design_comment", {
        artifactId,
        commentId,
        expectedRevision: await revision(call),
      });
      expect((await list()).comments).toEqual([]);
      expect(JSON.stringify(await call("read_design_tweaks", { artifactId }))).toContain("first");
      await call("patch_design_tweaks", {
        artifactId,
        values: { label: "second" },
        expectedRevision: await revision(call),
      });
      expect(await read(call, artifactId)).toContain("second");
    },
  },
  {
    name: "decks",
    async run({ call, expect }) {
      const artifactId = await make(call, "Deck", deck, "deck");
      await call("set_design_slide_notes", {
        artifactId,
        slide: 1,
        notes: "Say hello",
        expectedRevision: await revision(call),
      });
      expect(JSON.stringify(await call("get_design_slide_notes", { artifactId }))).toContain(
        "Say hello",
      );
    },
  },
  {
    name: "supporting-files-and-project",
    async run({ call, expect, workspaceDirectory }) {
      const artifactId = await make(call, "Files");
      await call("write_design_file", { artifactId, path: "data/brief.md", content: "# Brief" });
      expect(JSON.stringify(await call("list_design_files", { artifactId }))).toContain(
        "data/brief.md",
      );
      expect(
        JSON.stringify(await call("read_design_file", { artifactId, path: "data/brief.md" })),
      ).toContain("# Brief");
      const saved = await call("save_design_to_project", { artifactId, folder: "design-out" });
      const onDisk = await readFile(path.join(workspaceDirectory, saved.folder, "index.html"), "utf8");
      expect(onDisk).toContain("First");
      await call("load_design_from_project", {
        artifactId,
        folder: saved.folder,
        expectedRevision: await revision(call),
      });
      await call("link_project_design_system", {});
      await call("unlink_project_design_system");
      await call("delete_design_file", { artifactId, path: "data/brief.md" });
      expect(JSON.stringify(await call("list_design_files", { artifactId }))).not.toContain(
        "data/brief.md",
      );
    },
  },
  {
    name: "preview-source",
    async run({ call, expect }) {
      const artifactId = await make(call, "Preview source");
      const server = http.createServer((request, response) => response.end("<h1>dev</h1>"));
      await new Promise((done) => server.listen(0, "127.0.0.1", done));
      try {
        const url = `http://127.0.0.1:${server.address().port}/`;
        await call("set_design_preview", { artifactId, mode: "connected-url", url });
        expect((await call("get_design_preview", { artifactId })).url).toBe(url);
        await call("set_design_preview", { artifactId, mode: "managed-file", url: null });
      } finally {
        server.close();
      }
    },
  },
  {
    name: "bundled-presets",
    async run({ call, expect }) {
      const listed = await call("list_design_presets", { kind: "system", limit: 200 });
      expect(listed.systems.map((item) => item.id)).toContain("claude");
      const preset = await call("get_design_preset", { kind: "system", id: "claude" });
      expect(preset.file.path).toBe("DESIGN.md");
    },
  },
  {
    name: "design-systems",
    async run({ call, expect }) {
      const artifactId = await make(call, "System target");
      const library = async () => (await call("list_design_systems")).systems;
      const idOf = async (name) => (await library()).find((item) => item.name === name)?.id;
      expect((await library()).length).toBeGreaterThan(0);
      await call("create_design_system", { name: "Suite system" });
      const id = await idOf("Suite system");
      const system = await call("read_design_system", { id });
      expect(system).toBeTruthy();
      await call("write_design_system_file", {
        id,
        file: "DESIGN.md",
        content: "---\nname: Suite\ncolors:\n  primary: '#2255ee'\n---\n\n## Overview\n\nSuite system.\n",
      });
      await call("validate_design_system", { id });
      await call("update_design_system", { id, name: "Suite system 2", description: "For tests" });
      await call("fork_design_system", { id, name: "Suite fork" });
      await call("apply_design_system", { id, artifactId });
      await call("export_design_system", { id });
      await call("import_design_system", {
        designMd: "---\nname: Imported\ncolors:\n  primary: '#000000'\n---\n\n## Overview\n\nImported.\n",
        name: "Imported system",
      });
      expect(await idOf("Imported system")).toBeTruthy();
      await call("delete_design_system", { id: await idOf("Suite fork") });
      expect(await idOf("Suite fork")).toBeUndefined();
    },
  },
  {
    name: "workspace-design-md-and-tokens",
    async run({ call, expect }) {
      const content = "---\nname: Workspace\ncolors:\n  primary: '#2255ee'\n---\n\n## Overview\n\nRules.\n";
      const before = await call("get_workspace_design_system");
      await call("set_workspace_design_system", { content, expectedRevision: before.revision });
      expect(JSON.stringify(await call("get_workspace_design_system"))).toContain("Rules.");
      await call("validate_design_md", { content });
      const css = ":root{--brand:#2255ee;--space-2:8px}";
      expect(JSON.stringify(await call("extract_design_tokens", { source: css }))).toContain(
        "2255ee",
      );
      for (const format of ["css", "tailwind", "dtcg"]) {
        const out = await call("export_design_tokens", { source: css, format });
        expect(out.content).toMatch(/2255ee/iu);
      }
    },
  },
  {
    name: "memory-questions-diagnostics",
    async run({ call, expect }) {
      await call("write_design_memory", { kind: "workspace", content: "- Blue is the brand." });
      expect((await call("read_design_memory")).workspace).toContain("Blue is the brand");
      const artifactId = await make(call, "Questions");
      const asked = await call("ask_design_question", {
        artifactId,
        questions: [{ id: "tone", type: "text-options", prompt: "Tone?", options: ["Calm", "Loud"] }],
      });
      expect(JSON.stringify(await call("list_design_questions"))).toContain("Tone?");
      await call("answer_design_question", {
        requestId: asked.requestId,
        status: "answered",
        answers: [{ questionId: "tone", value: "Calm" }],
      });
      expect(
        JSON.stringify(await call("read_design_answers", { requestId: asked.requestId })),
      ).toContain("Calm");
      await call("record_design_diagnostic", {
        level: "warn",
        code: "SUITE",
        source: "suite",
        message: "Suite diagnostic",
      });
      expect(JSON.stringify(await call("list_design_diagnostics"))).toContain("Suite diagnostic");
    },
  },
  {
    name: "research",
    async run({ call, expect }) {
      const artifactId = await make(call, "Research deck", deck, "deck");
      const source = await call("record_research_source", {
        url: "https://example.com/report",
        title: "Report",
        excerpt: "The market grew by ten percent in the year.",
        originalRead: true,
      });
      const sourceId = source.id ?? source.source?.id;
      const evidence = await call("record_research_evidence", {
        claim: "The market grew ten percent.",
        sourceIds: [sourceId],
        kind: "fact",
        quote: "The market grew by ten percent",
      });
      const evidenceId = evidence.id ?? evidence.evidence?.id;
      await call("link_research_slide", { artifactId, slideId: "one", evidenceIds: [evidenceId] });
      await call("export_research_sources", { artifactId });
      expect(JSON.stringify(await call("read_research_records"))).toContain("ten percent");
    },
  },
  // Needs a Chromium-family browser on the computer running Amble, as users' computers do.
  {
    name: "checks-and-rendered-exports",
    async run({ call, expect }) {
      const artifactId = await make(call, "Checked");
      await call("check_design_accessibility", { artifactId });
      const checked = await call("check_design", { artifactId });
      expect(checked.status).toBeTruthy();
      await call("decompose_to_ui_kit", {
        artifactId,
        slug: "kit",
        indexHtml: page("First"),
        components: [{ name: "Title", filename: "Title.tsx", source: "export const Title = () => <h1>First</h1>;" }],
        tokens: [{ name: "--brand", value: "#2255ee", type: "color" }],
      });
      await call("verify_ui_kit_parity", { artifactId, slug: "kit" });
      await call("verify_ui_kit_visual_parity", { artifactId, slug: "kit" });
      await call("get_export_capabilities");
      for (const format of ["html", "zip"]) {
        const out = await call("export_design_document", { artifactId, format });
        expect(out.bytes).toBeGreaterThan(0);
      }
      for (const format of ["png", "pdf"]) await call("export_design", { artifactId, format });
      const deckId = await make(call, "Export deck", deck, "deck");
      const pptx = await call("export_design_pptx", { artifactId: deckId, editable: true });
      expect(pptx.slides).toBe(2);
    },
  },
];
