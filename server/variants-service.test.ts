import type { PluginHandlerContext } from "@amble/plugin/server";
import { describe, expect, test, vi } from "vitest";
import { adoptVariant, createVariant } from "./variants-service";

const scope = { projectId: "p", workspaceId: "w" };
const host = {} as PluginHandlerContext;

const artifact = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: id.toUpperCase(),
  kind: "page",
  revision: 1,
  ...extra,
});

function fakeService(artifacts: ReturnType<typeof artifact>[], html = "<p>variant</p>") {
  return {
    snapshot: vi.fn(async () => ({ artifacts, revision: 7 })),
    read: vi.fn(async (_s: unknown, _c: unknown, id: string) => ({
      artifact: artifacts.find((a) => a.id === id),
      html,
    })),
    update: vi.fn(async () => ({ updated: true })),
    duplicate: vi.fn(async () => ({ duplicated: true })),
  };
}

describe("createVariant", () => {
  test("duplicates through the service marked as a variant, keeping title and revision", async () => {
    const service = fakeService([]);
    const result = await createVariant(service as never, scope, host, {
      artifactId: "a",
      title: "Dark",
      expectedRevision: 3,
    });
    expect(result).toEqual({ duplicated: true });
    expect(service.duplicate).toHaveBeenCalledWith(scope, host, {
      artifactId: "a",
      title: "Dark",
      expectedRevision: 3,
      variant: true,
    });
  });

  test("passes through service failures such as a stale revision", async () => {
    const service = {
      duplicate: vi.fn(async () => {
        throw new Error("LYRE_DESIGN_REVISION_CONFLICT: stale");
      }),
    };
    await expect(
      createVariant(service as never, scope, host, { artifactId: "a", expectedRevision: 1 }),
    ).rejects.toThrow("REVISION_CONFLICT");
  });
});

describe("adoptVariant", () => {
  test("writes the variant's html onto its original with the caller's expected revision", async () => {
    const service = fakeService([artifact("base"), artifact("alt", { variantOf: "base" })]);
    await adoptVariant(service as never, scope, host, { artifactId: "alt", expectedRevision: 9 });
    expect(service.read).toHaveBeenCalledWith(scope, host, "alt");
    expect(service.update).toHaveBeenCalledWith(scope, host, {
      artifactId: "base",
      html: "<p>variant</p>",
      expectedRevision: 9,
    });
  });

  test("an unknown design is reported and nothing is written", async () => {
    const service = fakeService([artifact("base")]);
    await expect(
      adoptVariant(service as never, scope, host, { artifactId: "ghost", expectedRevision: 1 }),
    ).rejects.toThrow(/No design "ghost"/u);
    expect(service.update).not.toHaveBeenCalled();
  });

  test("a design that is not a variant is refused with the variant error code", async () => {
    const service = fakeService([artifact("base")]);
    await expect(
      adoptVariant(service as never, scope, host, { artifactId: "base", expectedRevision: 1 }),
    ).rejects.toThrow('LYRE_DESIGN_VARIANT_INVALID: "BASE" is not a variant of another design.');
    expect(service.update).not.toHaveBeenCalled();
  });

  test("a variant whose original was deleted is refused", async () => {
    const service = fakeService([artifact("alt", { variantOf: "gone" })]);
    await expect(
      adoptVariant(service as never, scope, host, { artifactId: "alt", expectedRevision: 1 }),
    ).rejects.toThrow(/LYRE_DESIGN_VARIANT_INVALID: .*no longer exists/u);
    expect(service.read).not.toHaveBeenCalled();
    expect(service.update).not.toHaveBeenCalled();
  });
});
