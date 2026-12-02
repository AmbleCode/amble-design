import { z } from "zod";

/** Every Amble Design RPC is scoped to one project workspace. */
export const designScopeSchema = z
  .strictObject({
    projectId: z.string().min(1).max(200),
    workspaceId: z.string().min(1).max(200),
  })
  .strict();

export const expectedRevision = z.number().int().min(1);
export const documentHtml = z.string().max(2_000_000);
