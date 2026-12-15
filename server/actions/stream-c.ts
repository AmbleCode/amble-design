import {
  duplicateDesignArtifact,
  getDesignSlideNotes,
  listDesignRevisions,
  readDesignRevision,
  reorderDesignArtifacts,
  restoreDesignRevision,
  setDesignSlideNotes,
} from "../../shared/actions";
import { DeckNotesError, parseDeck, setSlideNotes } from "../../shared/deck";
import type { DesignActionContext, DesignActionServer } from "./context";

/** Revisions, duplicate, reorder and deck notes. server/actions.ts already calls this. */
export function registerStreamCActions(
  server: DesignActionServer,
  { service }: DesignActionContext,
): void {
  server.handle(listDesignRevisions, (input, context) =>
    service.listRevisions(input, context, input.artifactId),
  );
  server.handle(readDesignRevision, (input, context) =>
    service.readRevision(input, context, input.artifactId, input.revision),
  );
  server.handle(restoreDesignRevision, (input, context) =>
    service.restoreRevision(input, context, input),
  );
  server.handle(duplicateDesignArtifact, (input, context) =>
    service.duplicate(input, context, input),
  );
  server.handle(reorderDesignArtifacts, (input, context) => service.reorder(input, context, input));

  server.handle(getDesignSlideNotes, async (input, context) => {
    const document = await service.read(input, context, input.artifactId);
    return {
      artifactId: document.artifact.id,
      revision: document.artifact.revision,
      slides: parseDeck(document.html).slides.map((slide) => ({
        index: slide.index,
        title: slide.title,
        notes: slide.notes,
      })),
    };
  });

  server.handle(setDesignSlideNotes, async (input, context) => {
    const document = await service.read(input, context, input.artifactId);
    let html: string;
    try {
      html = setSlideNotes(document.html, input.slide, input.notes);
    } catch (error) {
      if (error instanceof DeckNotesError) throw error;
      throw new Error(
        "LYRE_DESIGN_NOTES_UNSAFE: The notes could not be placed safely in this deck.",
        { cause: error },
      );
    }
    return service.update(input, context, {
      artifactId: input.artifactId,
      html,
      expectedRevision: input.expectedRevision,
    });
  });
}
