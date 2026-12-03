import {
  addDesignComment,
  deleteDesignComment,
  listDesignComments,
  patchDesignTweaks,
  readDesignTweaks,
  resolveDesignComment,
  updateDesignComment,
} from "../../shared/actions";
import { createCommentStore, type CommentStore } from "../comments-store";
import { patchTweaks, readTweaks } from "../tweaks-service";
import type { DesignActionContext, DesignActionServer } from "./context";

/**
 * Stream B: comment and tweak handlers. Comments are files under the plugin data directory;
 * without one (tests that pass no directory) the comment handlers refuse instead of guessing a
 * location.
 */
export function registerStreamBActions(
  server: DesignActionServer,
  { service, dataDirectory }: DesignActionContext,
): void {
  let store: CommentStore | null = null;
  function comments(): CommentStore {
    if (!dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    store ??= createCommentStore({ dataDirectory, service });
    return store;
  }

  server.handle(addDesignComment, async (input, context) => comments().add(input, context, input));
  server.handle(listDesignComments, async (input, context) =>
    comments().list(input, context, input),
  );
  server.handle(updateDesignComment, async (input, context) =>
    comments().update(input, context, input),
  );
  server.handle(resolveDesignComment, async (input, context) =>
    comments().resolve(input, context, input),
  );
  server.handle(deleteDesignComment, async (input, context) =>
    comments().remove(input, context, input),
  );
  server.handle(readDesignTweaks, (input, context) =>
    readTweaks(service, input, context, input.artifactId),
  );
  server.handle(patchDesignTweaks, (input, context) => patchTweaks(service, input, context, input));
}
