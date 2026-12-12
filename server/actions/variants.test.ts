import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  adoptDesignVariant,
  createDesignVariant,
  designAgentOperationNames,
} from "../../shared/actions";
import { designStateSchema } from "../../shared/design";
import { variantGroupOf } from "../../shared/variants";
import { createDesignService, type DesignService } from "../design-service";
import { registerVariantActions } from "./variants";
import type { DesignActionContext } from "./context";

const scope = { projectId: "p", workspaceId: "w" };
const context = {
  paseo: {
    workspaces: {
      ref: (id: string) => ({ refresh: async () => ({ id, projectId: "p", archivingAt: null }) }),
    },
  },
} as unknown as PluginHandlerContext;

const BASE = "<!doctype html><html><body><h1>Original</h1></body></html>";
const BOLD =
  '<!doctype html><html><body><h1 style="font-size: 80px">Bold direction</h1></body></html>';

let dataDirectory: string;
let service: DesignService;
type DesignStateWithDocument = ReturnType<typeof designStateSchema.parse> & {
  document: NonNullable<ReturnType<typeof designStateSchema.parse>["document"]>;
};
let create: (input: unknown) => Promise<DesignStateWithDocument>;
let adopt: (input: unknown) => Promise<DesignStateWithDocument>;

beforeEach(async () => {
  dataDirectory = await mkdtemp(path.join(tmpdir(), "amble-design-variants-"));
  service = createDesignService({ dataDirectory, now: () => 1_700_000_000_000 });
  const handlers = new Map<string, (input: unknown, context: unknown) => unknown>();
  registerVariantActions(
    {
      handle: ((
        contract: { name: string },
        handler: (input: unknown, context: unknown) => unknown,
      ) => handlers.set(contract.name, handler)) as never,
    },
    { service } as DesignActionContext,
  );
  create = async (input) =>
    handlers.get("create_design_variant")!(
      createDesignVariant.input.parse(input),
      context,
    ) as DesignStateWithDocument;
  adopt = async (input) =>
    handlers.get("adopt_design_variant")!(
      adoptDesignVariant.input.parse(input),
      context,
    ) as DesignStateWithDocument;
});

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true });
});

async function seed(title = "Landing", html = BASE) {
  const snapshot = await service.snapshot(scope, context);
  const created = await service.create(scope, context, {
    title,
    kind: "page",
    html,
    expectedRevision: snapshot.revision,
  });
  return created;
}

describe("variants", () => {
  test("both operations are offered to agents and take expectedRevision", () => {
    expect(designAgentOperationNames).toEqual(
      expect.arrayContaining(["create_design_variant", "adopt_design_variant"]),
    );
    expect(createDesignVariant.input.safeParse({ ...scope, artifactId: "a" }).success).toBe(false);
    expect(
      createDesignVariant.input.safeParse({
        ...scope,
        artifactId: "a",
        expectedRevision: 1,
        extra: 1,
      }).success,
    ).toBe(false);
    expect(
      adoptDesignVariant.input.safeParse({ ...scope, artifactId: "../a", expectedRevision: 1 })
        .success,
    ).toBe(false);
  });

  test("a variant is a linked copy that keeps its own revisions", async () => {
    const base = await seed();
    const state = await create({
      ...scope,
      artifactId: "landing",
      expectedRevision: base.snapshot.revision,
    });
    expect(designStateSchema.safeParse(state).success).toBe(true);
    expect(state.document.artifact).toMatchObject({
      id: "landing-variant",
      title: "Landing variant",
      variantOf: "landing",
      revision: 1,
    });
    expect(state.document.html).toBe(BASE);
    // Editing the variant never touches the original.
    const edited = await service.update(scope, context, {
      artifactId: "landing-variant",
      html: BOLD,
      expectedRevision: state.snapshot.revision,
    });
    expect((await service.read(scope, context, "landing")).html).toBe(BASE);
    expect(edited.document?.artifact.variantOf).toBe("landing");
  });

  test("a variant of a variant links to the same original, and a plain copy is independent", async () => {
    const base = await seed();
    const first = await create({
      ...scope,
      artifactId: "landing",
      title: "Dark",
      expectedRevision: base.snapshot.revision,
    });
    const second = await create({
      ...scope,
      artifactId: "dark",
      expectedRevision: first.snapshot.revision,
    });
    expect(second.document.artifact.variantOf).toBe("landing");
    const copy = await service.duplicate(scope, context, {
      artifactId: "dark",
      expectedRevision: second.snapshot.revision,
    });
    expect(copy.document?.artifact.variantOf).toBeUndefined();
    const group = variantGroupOf(copy.snapshot.artifacts, "dark");
    expect(group?.base?.id).toBe("landing");
    expect(group?.variants.map((artifact) => artifact.id).sort()).toEqual(["dark", "dark-variant"]);
  });

  test("adopting copies the variant onto the original as one undoable revision", async () => {
    const base = await seed();
    const made = await create({
      ...scope,
      artifactId: "landing",
      expectedRevision: base.snapshot.revision,
    });
    const edited = await service.update(scope, context, {
      artifactId: "landing-variant",
      html: BOLD,
      expectedRevision: made.snapshot.revision,
    });
    const adopted = await adopt({
      ...scope,
      artifactId: "landing-variant",
      expectedRevision: edited.snapshot.revision,
    });
    expect(adopted.document.artifact).toMatchObject({ id: "landing", revision: 2 });
    expect(adopted.document.html).toBe(BOLD);
    // The variant stays, and shared undo steps the original back.
    expect(
      adopted.snapshot.artifacts.map((artifact: { id: string }) => artifact.id).sort(),
    ).toEqual(["landing", "landing-variant"]);
    const undone = await service.undo(scope, context, {
      artifactId: "landing",
      expectedRevision: adopted.snapshot.revision,
    });
    expect(undone.document?.html).toBe(BASE);
  });

  test("adopting refuses a design that is not a variant, a missing one and a stale revision", async () => {
    const base = await seed();
    await expect(
      adopt({ ...scope, artifactId: "landing", expectedRevision: base.snapshot.revision }),
    ).rejects.toThrow("LYRE_DESIGN_VARIANT_INVALID");
    await expect(
      adopt({ ...scope, artifactId: "nope", expectedRevision: base.snapshot.revision }),
    ).rejects.toThrow("LYRE_DESIGN_NOT_FOUND");
    const made = await create({
      ...scope,
      artifactId: "landing",
      expectedRevision: base.snapshot.revision,
    });
    await expect(
      adopt({ ...scope, artifactId: "landing-variant", expectedRevision: base.snapshot.revision }),
    ).rejects.toThrow("REVISION_CONFLICT");
    // Without its original, a variant cannot be adopted.
    const removed = await service.remove(scope, context, {
      artifactId: "landing",
      expectedRevision: made.snapshot.revision,
    });
    await expect(
      adopt({
        ...scope,
        artifactId: "landing-variant",
        expectedRevision: removed.snapshot.revision,
      }),
    ).rejects.toThrow(/original design .* no longer exists/u);
  });

  test("variant creation conflicts on a stale revision and keeps titles within the limit", async () => {
    const long = "L".repeat(118);
    const base = await seed(long);
    await expect(
      create({
        ...scope,
        artifactId: base.document!.artifact.id,
        expectedRevision: base.snapshot.revision + 3,
      }),
    ).rejects.toThrow("REVISION_CONFLICT");
    const made = await create({
      ...scope,
      artifactId: base.document!.artifact.id,
      expectedRevision: base.snapshot.revision,
    });
    expect(made.document.artifact.title.length).toBeLessThanOrEqual(120);
    expect(made.document.artifact.title.endsWith(" variant")).toBe(true);
  });
});
