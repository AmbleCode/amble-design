import { describe, expect, test } from "vitest";
import { createThumbnailQueue } from "./thumbnail-queue";

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function enqueueGated(
  queue: ReturnType<typeof createThumbnailQueue>,
  gate: { promise: Promise<void> },
  started: number[],
  index: number,
) {
  return queue.enqueue("visible", () => {
    started.push(index);
    return gate.promise;
  });
}

describe("thumbnail queue", () => {
  test("runs at most `limit` jobs at a time", async () => {
    const queue = createThumbnailQueue(2);
    const gates = [deferred(), deferred(), deferred()];
    const started: number[] = [];
    const jobs = gates.map((gate, index) => enqueueGated(queue, gate, started, index));
    expect(started).toEqual([0, 1]);
    gates[0]!.resolve();
    await jobs[0]!.done;
    expect(started).toEqual([0, 1, 2]);
    gates[1]!.resolve();
    gates[2]!.resolve();
    await Promise.all(jobs.map((job) => job.done));
  });

  test("serves visible jobs before background jobs, then first come first served", async () => {
    const queue = createThumbnailQueue(1);
    const first = deferred();
    const order: string[] = [];
    const running = queue.enqueue("background", () => {
      order.push("running");
      return first.promise;
    });
    const jobs = [
      queue.enqueue("background", async () => void order.push("background-1")),
      queue.enqueue("visible", async () => void order.push("visible-1")),
      queue.enqueue("visible", async () => void order.push("visible-2")),
    ];
    first.resolve();
    await running.done;
    await Promise.all(jobs.map((job) => job.done));
    expect(order).toEqual(["running", "visible-1", "visible-2", "background-1"]);
  });

  test("a cancelled job never runs and frees its place", async () => {
    const queue = createThumbnailQueue(1);
    const gate = deferred();
    const order: string[] = [];
    const blocker = queue.enqueue("visible", () => gate.promise);
    const skipped = queue.enqueue("visible", async () => void order.push("skipped"));
    const kept = queue.enqueue("visible", async () => void order.push("kept"));
    skipped.cancel();
    gate.resolve();
    await Promise.all([blocker.done, skipped.done, kept.done]);
    expect(order).toEqual(["kept"]);
  });

  test("a failing job still gives its slot to the next one", async () => {
    const queue = createThumbnailQueue(1);
    const failing = queue.enqueue("visible", () => Promise.reject(new Error("boom")));
    const next = queue.enqueue("visible", async () => undefined);
    await Promise.all([failing.done, next.done]);
  });
});
