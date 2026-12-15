import {
  answerDesignQuestion,
  askDesignQuestion,
  listDesignDiagnostics,
  listDesignQuestions,
  readDesignAnswers,
  readDesignMemory,
  recordDesignDiagnostic,
  writeDesignMemory,
} from "../../shared/actions/studio-state";
import { createStudioStateStore } from "../state/store";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerStudioStateActions(
  server: DesignActionServer,
  context: DesignActionContext,
): void {
  let store: ReturnType<typeof createStudioStateStore> | undefined;
  function storage() {
    if (!context.dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    store ??= createStudioStateStore({
      dataDirectory: context.dataDirectory,
      service: context.service,
    });
    return store;
  }
  server.handle(readDesignMemory, (input, host) => storage().memory(input, host));
  server.handle(writeDesignMemory, (input, host) =>
    storage().remember(input, host, input.kind, input.content),
  );
  server.handle(askDesignQuestion, (input, host) => storage().ask(input, host, input));
  server.handle(readDesignAnswers, async (input, host) => {
    const until = Date.now() + (input.waitSeconds ?? 0) * 1000;
    for (;;) {
      const all = await storage().questions(input, host);
      const found = all.find((entry) => entry.requestId === input.requestId);
      if (!found) throw new Error("LYRE_DESIGN_QUESTION_NOT_FOUND: No such question.");
      if (found.status !== "pending" || Date.now() >= until) return found;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  });
  server.handle(listDesignQuestions, async (input, host) => ({
    requests: (await storage().questions(input, host)).filter(
      (entry) => entry.status === "pending",
    ),
  }));
  server.handle(answerDesignQuestion, (input, host) => storage().answer(input, host, input));
  server.handle(recordDesignDiagnostic, async (input, host) => ({
    id: await storage().record(input, host, input),
  }));
  server.handle(listDesignDiagnostics, async (input, host) => ({
    events: await storage().diagnostics(input, host),
  }));
}
