import {
  createDesignArtifact,
  deleteDesignArtifact,
  importDesignMarkup,
  listDesignArtifacts,
  readDesignArtifact,
  redoDesignEdit,
  renameDesignArtifact,
  undoDesignEdit,
  updateDesignArtifact,
} from "../../shared/actions";
import { searchDesignAttachments } from "../../shared/attachments";
import { searchDesignAttachments as searchAttachments } from "../attachments";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerArtifactActions(
  server: DesignActionServer,
  { service }: DesignActionContext,
): void {
  server.handle(listDesignArtifacts, (input, context) => service.snapshot(input, context));
  server.handle(readDesignArtifact, (input, context) =>
    service.read(input, context, input.artifactId),
  );
  server.handle(createDesignArtifact, (input, context) => service.create(input, context, input));
  server.handle(updateDesignArtifact, (input, context) => service.update(input, context, input));
  server.handle(renameDesignArtifact, (input, context) => service.rename(input, context, input));
  server.handle(deleteDesignArtifact, (input, context) => service.remove(input, context, input));
  server.handle(importDesignMarkup, (input, context) =>
    service.importMarkup(input, context, input),
  );
  server.handle(undoDesignEdit, (input, context) => service.undo(input, context, input));
  server.handle(redoDesignEdit, (input, context) => service.redo(input, context, input));
  server.handle(searchDesignAttachments, (input, context) =>
    searchAttachments(service, input, context),
  );
}
