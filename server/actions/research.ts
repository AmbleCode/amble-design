import {
  exportResearchSources,
  linkResearchSlide,
  readResearchRecords,
  recordResearchEvidence,
  recordResearchSource,
} from "../../shared/actions/research";
import { createDesignFileStore } from "../files/store";
import { createResearchService } from "../research/service";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerResearchActions(
  server: DesignActionServer,
  context: DesignActionContext,
): void {
  let made: ReturnType<typeof createResearchService> | undefined;
  function research() {
    if (!context.dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    const options = { dataDirectory: context.dataDirectory, service: context.service };
    made ??= createResearchService({ ...options, files: createDesignFileStore(options) });
    return made;
  }
  server.handle(recordResearchSource, (input, host) => research().source(input, host, input));
  server.handle(recordResearchEvidence, (input, host) => research().evidence(input, host, input));
  server.handle(linkResearchSlide, (input, host) => research().link(input, host, input));
  server.handle(exportResearchSources, (input, host) =>
    research().export(input, host, input.artifactId),
  );
  server.handle(readResearchRecords, (input, host) =>
    research().records(input, host, input.offset),
  );
}
