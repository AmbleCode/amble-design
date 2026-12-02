import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDesignService, type DesignScope, type DesignService } from "./design-service";
import { patchTweaks, readTweaks } from "./tweaks-service";

const scope: DesignScope = { projectId: "p", workspaceId: "w" };
const context = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

const WITH_TWEAKS = `<!doctype html><html><head><style>h1{color:var(--tweak-accent,#000)}</style></head><body><h1>Hi</h1><script>
const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "accent": "#2563eb",
  "radius": 12,
  "compact": false
}/*EDITMODE-END*/;
const TWEAK_SCHEMA = /*TWEAK-SCHEMA-BEGIN*/{"radius":{"kind":"number","min":0,"max":32,"step":2,"unit":"px"}}/*TWEAK-SCHEMA-END*/;
</script></body></html>`;

let directory: string;
let service: DesignService;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "amble-design-tweaks-"));
  service = createDesignService({ dataDirectory: directory });
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function seed(html: string) {
  const state = await service.create(scope, context, {
    title: "Tweaked",
    kind: "page",
    html,
    expectedRevision: 1,
  });
  return state;
}

describe("read_design_tweaks", () => {
  test("lists controls with kinds, ranges and values", async () => {
    await seed(WITH_TWEAKS);
    const result = await readTweaks(service, scope, context, "tweaked");
    expect(result).toMatchObject({
      artifactId: "tweaked",
      revision: 1,
      status: "ok",
      reason: null,
    });
    expect(result.tweaks).toEqual([
      { key: "accent", kind: "color", label: "Accent", value: "#2563eb" },
      {
        key: "radius",
        kind: "number",
        label: "Radius",
        value: 12,
        min: 0,
        max: 32,
        step: 2,
        unit: "px",
      },
      { key: "compact", kind: "boolean", label: "Compact", value: false },
    ]);
  });

  test("answers status none for a design without markers and invalid for a broken block", async () => {
    await seed("<h1>plain</h1>");
    expect(await readTweaks(service, scope, context, "tweaked")).toMatchObject({
      status: "none",
      tweaks: [],
    });
    const snapshot = await service.snapshot(scope, context);
    await service.update(scope, context, {
      artifactId: "tweaked",
      html: "/*EDITMODE-BEGIN*/{oops}/*EDITMODE-END*/",
      expectedRevision: snapshot.revision,
    });
    const broken = await readTweaks(service, scope, context, "tweaked");
    expect(broken.status).toBe("invalid");
    expect(broken.reason).toContain("JSON");
  });
});

describe("patch_design_tweaks", () => {
  test("writes values as a new revision that undo can reverse", async () => {
    const created = await seed(WITH_TWEAKS);
    const state = await patchTweaks(service, scope, context, {
      artifactId: "tweaked",
      values: { accent: "#ff0000", radius: 20 },
      expectedRevision: created.snapshot.revision,
    });
    expect(state.document!.artifact.revision).toBe(2);
    const after = await readTweaks(service, scope, context, "tweaked");
    expect(after.tweaks.map((tweak) => tweak.value)).toEqual(["#ff0000", 20, false]);
    // Only the marker JSON changed.
    expect(state.document!.html.replace(/\{[^}]*\}\/\*EDITMODE-END/u, "")).toBe(
      WITH_TWEAKS.replace(/\{[^}]*\}\/\*EDITMODE-END/u, ""),
    );
    const undone = await service.undo(scope, context, {
      artifactId: "tweaked",
      expectedRevision: state.snapshot.revision,
    });
    expect(undone.document!.html).toBe(WITH_TWEAKS);
  });

  test("rejects unknown keys, out-of-range values and a design without tweaks", async () => {
    const created = await seed(WITH_TWEAKS);
    const base = { artifactId: "tweaked", expectedRevision: created.snapshot.revision };
    await expect(
      patchTweaks(service, scope, context, { ...base, values: { nope: 1 } }),
    ).rejects.toThrow("LYRE_DESIGN_TWEAK_INVALID");
    await expect(
      patchTweaks(service, scope, context, { ...base, values: { radius: 99 } }),
    ).rejects.toThrow("LYRE_DESIGN_TWEAK_INVALID");
    await expect(patchTweaks(service, scope, context, { ...base, values: {} })).rejects.toThrow(
      "LYRE_DESIGN_TWEAK_INVALID",
    );
    const plain = await service.create(scope, context, {
      title: "Plain",
      kind: "page",
      html: "<p>x</p>",
      expectedRevision: created.snapshot.revision,
    });
    await expect(
      patchTweaks(service, scope, context, {
        artifactId: "plain",
        values: { a: 1 },
        expectedRevision: plain.snapshot.revision,
      }),
    ).rejects.toThrow("declares no tweaks");
  });

  test("uses the snapshot revision like every other update", async () => {
    await seed(WITH_TWEAKS);
    await expect(
      patchTweaks(service, scope, context, {
        artifactId: "tweaked",
        values: { radius: 4 },
        expectedRevision: 99,
      }),
    ).rejects.toThrow(/REVISION|CONFLICT/u);
  });
});
