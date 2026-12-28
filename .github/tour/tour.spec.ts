/**
 * Installs the packaged Amble Design add-on into the isolated test host and drives it, as agent
 * calls and in the screen. The CI workflow copies this file into app/packages/app/e2e/browser/ of
 * its Amble checkout for the run.
 */
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { expect, test, type Page } from "../support/fixtures";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { gotoWorkspace } from "../support/helpers/launcher";
import { openAgentRoute } from "../support/helpers/mock-agent";
import {
  connectNewWorkspaceDaemonClient,
  loadSessionMessageReaders,
} from "../support/helpers/new-workspace";
import { approveClientPluginsInUi } from "../support/helpers/plugin-execution-approval";
import { seedWorkspace } from "../support/helpers/seed-client";

const OUT = process.env.DESIGN_TOUR_OUT ?? "test-results/amble-design-tour";
const PACKAGE = process.env.DESIGN_TOUR_PACKAGE!;
// One of the ports the add-on looks on for a development server.
const DEV_SERVER_PORT = 5173;

test.use({
  e2eDaemonConfig: { version: 1, pluginsEnabled: true },
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});

// While set, reads of a design wait here, as they would on a slow computer.
let heldReads: Array<() => void> | null = null;

// Keeps the run off the network and away from the computer's provider accounts.
async function isolate(page: Page) {
  const local = (url: URL) => ["localhost", "127.0.0.1"].includes(url.hostname);
  await page.route(
    (url) => url.protocol.startsWith("http") && !local(url),
    (route) => route.abort(),
  );
  const daemonPort = getE2EDaemonPort();
  const frames = await loadSessionMessageReaders();
  await page.routeWebSocket(
    (url) => local(url) && url.port === daemonPort,
    (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        const request = frames.client(message);
        if (request && /usage/u.test(request.type)) return;
        if (heldReads && String(message).includes("read_design_artifact")) {
          heldReads.push(() => server.send(message));
          return;
        }
        server.send(message);
      });
      server.onMessage((message) => socket.send(message));
    },
  );
}

const script = (body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script type="text/babel">${body}</script></body></html>`;
const PHONE = script(
  'ReactDOM.createRoot(document.getElementById("root")).render(<IOSDevice title="Inbox">Hello frame</IOSDevice>);',
);
const CANVAS = script(
  'ReactDOM.createRoot(document.getElementById("root")).render(<DesignCanvas><DCSection title="Options"><DCArtboard label="Option A" width={320} height={200}>First board</DCArtboard></DCSection></DesignCanvas>);',
);

const DECK = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font-family:Arial,sans-serif}section{width:1280px;height:720px;padding:80px;box-sizing:border-box;background:#fff;color:#111}
h1{font-size:64px}.card{background:#c6613f;color:#fff;padding:24px;border-radius:12px;width:400px}
</style></head><body><section data-slide><h1>Quarterly review</h1><p>Revenue grew 18 percent.</p><div class="card">Three new markets</div></section>
<section data-slide><h1>Plan</h1><table><tr><th>Area</th><th>Owner</th></tr><tr><td>Launch</td><td>Sam</td></tr></table></section></body></html>`;

test("Amble Design tour", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(OUT, { recursive: true });
  await isolate(page);
  const client = await connectNewWorkspaceDaemonClient({ ownProjects: false });
  const workspace = await seedWorkspace({ repoPrefix: "design-tour-" });
  const server = createServer((_, response) => {
    response.setHeader("content-type", "text/html");
    response.end("<!doctype html><h1>Dev server page</h1><p>served by a local server</p>");
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(DEV_SERVER_PORT, "127.0.0.1", resolve);
  });
  const results: Record<string, unknown> = {};
  const pageErrors: string[] = [];
  results.pageErrors = pageErrors;
  // The harness's own setup script reads localStorage in every frame, sandboxed previews included.
  const harnessNoise = "Failed to read the 'localStorage' property from 'Window'";
  page.on("pageerror", (error) => {
    if (!error.message.startsWith(harnessNoise)) pageErrors.push(error.message.slice(0, 300));
  });
  const save = () => writeFile(`${OUT}/results.json`, JSON.stringify(results, null, 2));
  const scope = { projectId: workspace.projectId, workspaceId: workspace.workspaceId };
  /** An operation of the add-on, as an agent would call it. */
  async function call(method: string, input: object): Promise<any> {
    const value = await client.invokePluginRpc("amble-design", method, { ...scope, ...input });
    results[method] = JSON.stringify(value).slice(0, 1500);
    await save();
    return value;
  }
  try {
    await client.installDirectoryPlugin(PACKAGE);
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWorkspace(page, workspace.workspaceId);
    await approveClientPluginsInUi(page, ["amble-design"]);

    const empty = await call("list_design_artifacts", {});
    await call("create_design_artifact", {
      expectedRevision: empty.revision,
      title: "Quarterly deck",
      kind: "deck",
      html: DECK,
    });
    const artifactId = (await call("list_design_artifacts", {})).artifacts[0].id;
    const target = { artifactId };

    // With one design, the studio loads it as it opens. Its card is clicked before that load ends.
    await test.step("a card click during the first load", async () => {
      const root = page.locator(".codesign-root").first();
      heldReads = [];
      await page
        .getByRole("button", { name: "Design", exact: true })
        .first()
        .click({ timeout: 30_000 });
      await root.getByText("Quarterly deck").first().click({ timeout: 60_000 });
      await page.waitForTimeout(1_000);
      const held = heldReads ?? [];
      heldReads = null;
      for (const send of held) send();
      // Nothing has touched the tabs, so the page must still open in its own.
      await expect
        .soft(root.getByRole("button", { name: "index.html", exact: true }))
        .toBeVisible({ timeout: 30_000 });
      await page.screenshot({ path: `${OUT}/00-first-open.png` });
      await save();
      // A fresh app for the screens that follow.
      await gotoWorkspace(page, workspace.workspaceId);
    });

    await test.step("files beside a design", async () => {
      await call("write_design_file", {
        ...target,
        path: "DESIGN.md",
        content: "# Brand\n\nAccent #c6613f\n",
      });
      await call("write_design_file", {
        ...target,
        path: "data/sales.csv",
        content: "month,sales\nJan,10\n",
      });
      const listed = await call("list_design_files", target);
      expect(listed.files.map((file: { path: string }) => file.path).sort()).toEqual([
        "DESIGN.md",
        "data/sales.csv",
      ]);
      // A photo-sized attachment, as large as upstream takes them.
      const large = Buffer.alloc(5 * 1024 * 1024, 7).toString("base64");
      await client.invokePluginRpc("amble-design", "write_design_file", {
        ...scope,
        ...target,
        path: "photo.png",
        content: large,
        encoding: "base64",
      });
      const stored = (await client.invokePluginRpc("amble-design", "read_design_file", {
        ...scope,
        ...target,
        path: "photo.png",
      })) as { content: string };
      expect(stored.content.length).toBe(large.length);
      await call("delete_design_file", { ...target, path: "photo.png" });
      const preview = await call("preview_design_file", { ...target, path: "data/sales.csv" });
      expect(preview.fileName).toBe("sales.csv");
    });

    await test.step("self-check and UI kit", async () => {
      expect((await call("check_design", target)).status).toEqual(expect.any(String));
      const kit = await call("decompose_to_ui_kit", {
        ...target,
        slug: "deck",
        indexHtml: DECK,
        components: [
          { name: "Card", filename: "Card.tsx", source: "export const Card = () => null;\n" },
        ],
        tokens: [{ name: "accent", value: "#c6613f", category: "color" }],
      });
      expect(kit.componentCount).toBe(1);
      const parity = await call("verify_ui_kit_parity", { ...target, slug: "deck" });
      expect(parity.parityScore).toBeGreaterThan(0);
      const visual = await call("verify_ui_kit_visual_parity", { ...target, slug: "deck" });
      expect(visual.sourceScreenshotPath).toEqual(expect.any(String));
    });

    await test.step("design systems", async () => {
      const made = await call("create_design_system", { name: "Tour system" });
      const id = made.system.id;
      expect((await call("validate_design_system", { id })).system.status).toBe("ready");
      await call("delete_design_file", { ...target, path: "DESIGN.md" });
      expect((await call("apply_design_system", { id, artifactId })).files).toContain("DESIGN.md");
      expect((await call("export_design_system", { id })).filename).toBe("DESIGN.md");
      const listed = await call("list_design_systems", {});
      expect(listed.systems.map((system: { name: string }) => system.name)).toContain(
        "Tour system",
      );
    });

    await test.step("editable PowerPoint holds real text", async () => {
      const deck = await call("export_design_pptx", { ...target, editable: true });
      expect(deck.slides).toBe(2);
      const slide = execFileSync("unzip", ["-p", deck.path, "ppt/slides/slide1.xml"], {
        encoding: "utf8",
      });
      expect(slide).toContain("Quarterly review");
    });

    const url = `http://127.0.0.1:${DEV_SERVER_PORT}/`;
    await test.step("development server preview", async () => {
      await call("set_design_preview", { ...target, mode: "connected-url", url });
      expect((await call("get_design_preview", target)).url).toBe(url);
      const found = await call("detect_design_preview", target);
      expect(JSON.stringify(found.candidates)).toContain(String(DEV_SERVER_PORT));
    });

    await test.step("design files in the project folder", async () => {
      const saved = await call("save_design_to_project", target);
      expect(saved.files).toContain("index.html");
      const entry = `${workspace.repoPath}/${saved.folder}/index.html`;
      await writeFile(entry, (await readFile(entry, "utf8")).replace("18 percent", "21 percent"));
      const { revision } = await call("list_design_artifacts", {});
      await call("load_design_from_project", { ...target, expectedRevision: revision });
      expect((await call("read_design_artifact", target)).html).toContain("21 percent");
    });

    await test.step("design system from the project", async () => {
      await writeFile(
        `${workspace.repoPath}/tailwind.config.js`,
        "module.exports = { theme: { extend: { colors: { brand: '#c6613f' } } } };\n",
      );
      const linked = await call("link_project_design_system", {});
      expect(linked.colors.join(" ")).toContain("#c6613f");
      expect((await call("read_design_memory", {})).designSystem.sourceFiles).toContain(
        "tailwind.config.js",
      );
    });

    await test.step("research behind a deck", async () => {
      const { sourceId } = await call("record_research_source", {
        url: "https://example.com/report",
        title: "Annual report",
        excerpt: "Revenue grew 18 percent.",
        originalRead: true,
      });
      const { evidenceId } = await call("record_research_evidence", {
        claim: "Revenue grew 18 percent",
        sourceIds: [sourceId],
        kind: "fact",
        quote: "Revenue grew 18 percent.",
      });
      const made = await call("list_design_artifacts", {});
      await call("create_design_artifact", {
        expectedRevision: made.revision,
        title: "Research deck",
        kind: "deck",
        html: '<!doctype html><html><body><section data-slide-id="growth"><h1>Growth</h1></section></body></html>',
      });
      const tweakBase = await call("list_design_artifacts", {});
      await call("create_design_artifact", {
        expectedRevision: tweakBase.revision,
        title: "Tweak page",
        kind: "page",
        html: '<!doctype html><html><body><h1>Tweakable</h1><p id="tweak">Tweak: first</p><script>const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{"label":"first"}/*EDITMODE-END*/;document.getElementById("tweak").textContent = "Tweak: " + TWEAK_DEFAULTS.label;addEventListener("message", (event) => { if (event.data && event.data.type === "codesign:tweaks:update") document.getElementById("tweak").textContent = "Tweak: " + event.data.tokens.label; });</script></body></html>',
      });
      const added = (await call("list_design_artifacts", {})).artifacts.find(
        (item: { title: string }) => item.title === "Research deck",
      );
      await call("link_research_slide", {
        artifactId: added.id,
        slideId: "growth",
        evidenceIds: [evidenceId],
      });
      const sources = await call("export_research_sources", { artifactId: added.id });
      expect(sources.warnings).toEqual([]);
      expect(sources.markdown).toContain("https://example.com/report");
    });

    /** Opens an exported page on its own, as someone who received the file would. */
    async function standalone(name: string, html: string, text: string) {
      const made = await call("list_design_artifacts", {});
      await call("create_design_artifact", {
        expectedRevision: made.revision,
        title: name,
        kind: "page",
        html,
      });
      const added = (await call("list_design_artifacts", {})).artifacts.find(
        (item: { title: string }) => item.title === name,
      );
      const exported = await call("export_design_document", {
        artifactId: added.id,
        format: "html",
      });
      const document = Buffer.from(exported.base64, "base64").toString("utf8");
      const tab = await page.context().newPage();
      try {
        await tab.setContent(document);
        await expect(tab.getByText(text).first()).toBeVisible({ timeout: 60_000 });
        await tab.screenshot({ path: `${OUT}/export-${name.toLowerCase().replace(/ /gu, "-")}.png` });
      } finally {
        await tab.close();
      }
      return document;
    }

    await test.step("device frame and canvas components", async () => {
      await standalone("Phone frame", PHONE, "Inbox");
      await standalone("Canvas boards", CANVAS, "Option A");
    });

    await test.step("video plays in an exported page", async () => {
      const preset = await call("get_design_preset", {
        kind: "scaffold",
        id: "product-launch-video",
      });
      const source = preset.file.content;
      const document = await standalone(
        "Launch video",
        source,
        "Ship interactive prototypes",
      );
      expect(document).toContain("CODESIGN_VIDEO_STANDALONE_PLAYER");
    });

    const root = page.locator(".codesign-root").first();
    const press = (name: string | RegExp) =>
      root.getByRole("button", { name, exact: true }).first().click({ timeout: 20_000 });
    const openHub = () =>
      root.getByText("Designs", { exact: true }).first().click({ timeout: 20_000 });
    /** A screen step. A failure is reported and the tour carries on to the next screen. */
    const screen = async (name: string, run: () => Promise<unknown>) => {
      await test.step(name, async () => {
        let failure = "";
        try {
          await run();
        } catch (error) {
          failure = String(error).slice(0, 600);
        }
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${OUT}/${name}.png` });
        results[`screen ${name}`] = failure || "ok";
        await save();
        expect.soft(failure, name).toBe("");
      });
    };

    await screen("01-hub", async () => {
      await page
        .getByRole("button", { name: "Design", exact: true })
        .first()
        .click({ timeout: 30_000 });
      await expect(root.getByText("Quarterly deck").first()).toBeVisible({ timeout: 60_000 });
    });
    await screen("02-studio", () =>
      root.getByText("Quarterly deck").first().click({ timeout: 20_000 }),
    );
    await screen("03-dev-server", async () => {
      await press("Files");
      await expect
        .poll(
          async () => {
            for (const frame of page.frames()) {
              if (frame.url() === url) return true;
            }
            return false;
          },
          { timeout: 30_000 },
        )
        .toBe(true);
    });
    await call("set_design_preview", { ...target, mode: "managed-file", url: null });
    await screen("04-export", async () => {
      await press(/^Export/u);
      await expect(page.getByText(/PowerPoint|PPTX/u).first()).toBeVisible({ timeout: 10_000 });
    });
    await page.keyboard.press("Escape");

    // Before the inspector opens: with an element selected for editing, a click is not a comment.
    await screen("04b-comment", async () => {
      await press("index.html");
      await press("Comment mode");
      const where = async () => {
        for (const frame of page.frames()) {
          const locator = frame.getByRole("heading", { name: "Quarterly review" });
          if (!(await locator.isVisible().catch(() => false))) continue;
          const box = await locator.boundingBox().catch(() => null);
          if (box) return { x: box.x + 24, y: box.y + box.height / 2 };
        }
        return null;
      };
      let point = { x: 0, y: 0 };
      await expect
        .poll(
          async () => {
            const found = await where();
            const settled = found?.x === point.x && found?.y === point.y;
            if (found) point = found;
            return settled;
          },
          { timeout: 30_000, intervals: [1_000] },
        )
        .toBe(true);
      await page.mouse.click(point.x, point.y);
      const note = root.getByPlaceholder("Describe the change, or leave a note for yourself…");
      await expect(note).toBeVisible({ timeout: 20_000 });
      await note.fill("A note written on the screen");
      await root.getByRole("button", { name: "Save comment" }).first().click();
      await expect
        .poll(
          async () => JSON.stringify(await call("list_design_comments", { ...target, status: "all" })),
          { timeout: 20_000 },
        )
        .toContain("A note written on the screen");
      await press("Comment mode");
    });

    await screen("05-element-edit", async () => {
      await press("index.html");
      await press("Expand inspector");
      await root.getByRole("tab", { name: "Element" }).click({ timeout: 30_000 });
      const heading = () =>
        page
          .frames()
          .map((frame) => frame.getByRole("heading", { name: "Quarterly review" }))
          .reduce<Promise<{ x: number; y: number } | null>>(async (found, locator) => {
            const earlier = await found;
            if (earlier || !(await locator.isVisible().catch(() => false))) return earlier;
            const box = await locator.boundingBox().catch(() => null);
            // Near the left edge: a slide is wider than the preview, so its middle can sit
            // under the inspector.
            return box ? { x: box.x + 24, y: box.y + box.height / 2 } : null;
          }, Promise.resolve(null));
      // The preview reloads after the file tab opens: wait until the heading stays put.
      let point = { x: 0, y: 0 };
      await expect
        .poll(
          async () => {
            const found = await heading();
            const settled = found?.x === point.x && found?.y === point.y;
            if (found) point = found;
            return settled;
          },
          { timeout: 30_000, intervals: [1_000] },
        )
        .toBe(true);
      results.elementOnTop = await page.evaluate(({ x, y }) => {
        const node = document.elementFromPoint(x, y);
        return node ? `${node.tagName} ${node.getAttribute("class") ?? ""}` : null;
      }, point);
      // A real pointer click, as a person makes it.
      await page.mouse.click(point.x, point.y);
      const fields = root.locator('textarea, input:not([type]), input[type="text"]');
      const values = () =>
        fields.evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
      await expect.poll(values, { timeout: 20_000 }).toContain("Quarterly review");
      const field = fields.nth((await values()).indexOf("Quarterly review"));
      await field.fill("Edited in the inspector");
      await field.press("Control+Enter");
      await expect
        .poll(async () => (await call("read_design_artifact", target)).html, {
          timeout: 20_000,
        })
        .toContain("Edited in the inspector");
    });

    await screen("07-tweaks", async () => {
      const page2 = (await call("list_design_artifacts", {})).artifacts.find(
        (item: { title: string }) => item.title === "Tweak page",
      );
      await openHub();
      await root.getByText("Tweak page").first().click({ timeout: 20_000 });
      await press("index.html");
      await press("Expand inspector");
      await root.getByRole("tab", { name: "Page" }).click({ timeout: 20_000 });
      results.controlsTweaks = (
        await root
          .locator("input")
          .evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value))
      ).slice(0, 40);
      const field = root.locator('input[type="text"]');
      const values = () =>
        field.evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
      await expect.poll(values, { timeout: 20_000 }).toContain("first");
      const control = field.nth((await values()).indexOf("first"));
      await control.fill("second");
      await control.press("Enter");
      await expect
        .poll(
          async () => {
            for (const frame of page.frames()) {
              if (await frame.getByText("Tweak: second").isVisible().catch(() => false)) return true;
            }
            return false;
          },
          { timeout: 20_000 },
        )
        .toBe(true);
      await expect
        .poll(async () => (await call("read_design_artifact", { artifactId: page2.id })).html, {
          timeout: 20_000,
        })
        .toMatch(/"label":\s*"second"/u);
      await openHub();
      await root.getByText("Quarterly deck").first().click({ timeout: 20_000 });
    });

    // An HTML design opened before comes back from the cache, still under its own file name.
    await screen("07b-return-to-design", async () => {
      await expect(root.getByRole("button", { name: "index.html", exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(root.getByRole("button", { name: "App.jsx", exact: true })).toHaveCount(0);
    });

    await screen("10-question", async () => {
      const asked = await call("ask_design_question", {
        ...target,
        questions: [
          { id: "tone", type: "text-options", prompt: "Which tone?", options: ["Calm", "Bold"] },
        ],
      });
      await expect(root.getByText("Which tone?")).toBeVisible({ timeout: 30_000 });
      await page.screenshot({ path: `${OUT}/10-question-open.png` });
      await root.getByText("Bold", { exact: true }).click();
      await press("Answer");
      await expect
        .poll(
          async () => (await call("read_design_answers", { requestId: asked.requestId })).status,
          { timeout: 20_000 },
        )
        .toBe("answered");
    });

    await screen("11-project-buttons", async () => {
      const save = root.getByRole("button", { name: "Save to project", exact: true }).first();
      if (!(await save.isVisible())) await press("More preview actions");
      await save.click({ timeout: 20_000 });
      await expect(page.getByText(/Saved to designs\//u).first()).toBeVisible({ timeout: 20_000 });
    });

    await screen("12-settings", async () => {
      await press("Settings");
      await expect(root.getByText("Project design system")).toBeVisible();
      await expect(root.getByTestId("linked-design-system")).toContainText("tailwind.config.js");
      const memory = root.getByRole("textbox", { name: "This project" });
      await memory.fill("# Kept from the screen");
      await root.getByRole("button", { name: "Save", exact: true }).first().click();
      await expect
        .poll(async () => (await call("read_design_memory", {})).workspace, { timeout: 20_000 })
        .toBe("# Kept from the screen");
    });

    await screen("13-bundled-system", async () => {
      const bundled = await call("get_design_preset", { kind: "system", id: "claude" });
      await openHub();
      await press("Design systems");
      await root
        .getByText(bundled.preset.name, { exact: true })
        .first()
        .click({ timeout: 20_000 });
      await expect(page.getByText(/LYRE_|invalid_/u)).toHaveCount(0);
      expect(pageErrors).toEqual([]);
    });

    await screen("06-design-systems", async () => {
      await openHub();
      await press("Design systems");
      // The screen keeps the system that was open last.
      const back = root.getByRole("button", { name: "Back to systems" });
      if (await back.isVisible()) await back.click();
      await expect(root.getByText("Tour system", { exact: true }).first()).toBeVisible();
    });
    await screen("07-system-open", () =>
      root.getByText("Tour system", { exact: true }).first().click({ timeout: 20_000 }),
    );
    await screen("08-new-design", async () => {
      await openHub();
      await press("Recent");
      await root.getByText("Start a new design").first().click({ timeout: 20_000 });
      await expect(page.getByText("Design system (optional)")).toBeVisible();
      await expect(page.getByText(/LYRE_|invalid_/u)).toHaveCount(0);
    });
    await page.mouse.click(1200, 800);

    await screen("09-demo-pack", async () => {
      const known = new Set(
        (await call("list_design_artifacts", {})).artifacts.map((item: { id: string }) => item.id),
      );
      await press("Examples");
      await press("Use demo pack");
      let added: { id: string } | undefined;
      await expect
        .poll(
          async () => {
            added = (await call("list_design_artifacts", {})).artifacts.find(
              (item: { id: string }) => !known.has(item.id),
            );
            return Boolean(added);
          },
          { timeout: 30_000 },
        )
        .toBe(true);
      await expect
        .poll(
          async () =>
            (await call("list_design_files", { artifactId: added!.id })).files.map(
              (file: { path: string }) => file.path,
            ),
          { timeout: 20_000 },
        )
        .toContain("product-brief.md");
    });

    // The chat side: the slash command, the design beside the chat, and all comments at once.
    const agent = await workspace.client.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title: "Design chat",
      modeId: "load-test",
      model: "e2e-fast-stream",
    });
    const chatRoute = { workspaceId: workspace.workspaceId, agentId: agent.id };
    const composer = page.getByRole("textbox", { name: "Message agent..." }).first();
    const panes = page.locator('[data-testid^="workspace-pane-"]:visible');
    const slash = async (brief: string) => {
      // Sent before the add-on has registered it, the command would go to the agent as text.
      await composer.fill("/amble-des");
      await expect(
        page.getByText("Open Amble Design beside this chat and draft a design request").first(),
      ).toBeVisible({ timeout: 60_000 });
      await composer.fill(`/amble-design ${brief}`);
      // The send button, because Enter only adds a line on a narrow screen.
      await page.getByRole("button", { name: "Send message", exact: true }).click();
      // The request is drafted for the person to send; the command itself is gone.
      await expect(composer).toHaveValue(new RegExp(`${brief}[\\s\\S]*Amble Design scope`, "u"), {
        timeout: 30_000,
      });
      await expect(composer).not.toHaveValue(/\/amble-design/u);
    };
    const panel = page.locator(".codesign-root:visible").last();

    // From the full Design screen, with no Design tab in the workspace yet.
    await screen("14-send-all-comments", async () => {
      const { revision } = await call("list_design_comments", { ...target, status: "all" });
      await call("add_design_comment", {
        ...target,
        text: "A second note from an agent",
        target: null,
        author: "agent",
        expectedRevision: revision,
      });
      await openAgentRoute(page, chatRoute);
      await expect(composer).toBeEditable({ timeout: 30_000 });
      await composer.fill("Typed before");
      await page.getByRole("button", { name: "Design", exact: true }).first().click();
      await openHub();
      await press("All designs");
      await root.getByText("Quarterly deck").first().click({ timeout: 20_000 });
      await press(/^Send all comments \(2\)$/u);
      for (const text of [
        "Typed before",
        "A note written on the screen",
        "A second note from an agent",
      ]) {
        await expect(composer).toHaveValue(new RegExp(text, "u"), { timeout: 20_000 });
      }
      await expect(composer).toBeVisible();
      await expect(panes).toHaveCount(2);
      // The new tab shows the design the comments are on, not the gallery.
      await expect(
        panel.getByRole("button", { name: /^Send all comments \(2\)$/u }),
      ).toBeVisible({ timeout: 60_000 });
      await expect(panel.getByText("Quarterly deck").first()).toBeVisible();
    });

    await screen("15-slash-command", async () => {
      await composer.fill("");
      await slash("a pricing page");
      await expect(composer).toBeVisible();
      // The open Design tab is reused where it is.
      await expect(panes).toHaveCount(2);
    });

    await screen("16-narrow", async () => {
      await composer.fill("");
      await page.setViewportSize({ width: 420, height: 860 });
      await openAgentRoute(page, chatRoute);
      await expect(composer).toBeEditable({ timeout: 30_000 });
      await slash("a poster");
      // One pane here, so the chat and its draft stay in front of the design.
      await expect(composer).toBeInViewport();
      await expect(composer).toBeEditable();
    });
    await page.setViewportSize({ width: 1440, height: 900 });
  } finally {
    await save();
    await page.screenshot({ path: `${OUT}/99-end.png` }).catch(() => undefined);
    server.close();
    await client.removePlugin("amble-design").catch(() => undefined);
    await client.close();
    await workspace.cleanup();
  }
});
