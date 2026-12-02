/**
 * Bounded, prioritised loader for gallery thumbnails.
 *
 * Every card used to start its own document read the moment it mounted, so a gallery of 24
 * designs sent 24 reads at once and the cards the user was looking at waited behind the ones
 * below the fold. Here at most `THUMBNAIL_CONCURRENCY` reads run at a time, and cards that are on
 * screen go first. Cards below the fold still load, after the visible ones.
 */
export const THUMBNAIL_CONCURRENCY = 4;

export type ThumbnailPriority = "visible" | "background";

interface Waiting {
  priority: number;
  order: number;
  run(): Promise<unknown>;
  settle(): void;
}

export interface ThumbnailQueue {
  /**
   * Queue `run`. The returned function cancels it if it has not started. Resolves `done` once
   * the job has run (or failed), which is when its slot is given to the next card.
   */
  enqueue(
    priority: ThumbnailPriority,
    run: () => Promise<unknown>,
  ): { cancel(): void; done: Promise<void> };
}

const RANK: Record<ThumbnailPriority, number> = { visible: 0, background: 1 };

export function createThumbnailQueue(limit: number = THUMBNAIL_CONCURRENCY): ThumbnailQueue {
  const waiting: Waiting[] = [];
  let active = 0;
  let counter = 0;

  const pump = () => {
    while (active < limit && waiting.length > 0) {
      // Lowest rank first, then first come first served.
      let best = 0;
      for (let index = 1; index < waiting.length; index += 1) {
        const candidate = waiting[index]!;
        const current = waiting[best]!;
        if (
          candidate.priority < current.priority ||
          (candidate.priority === current.priority && candidate.order < current.order)
        ) {
          best = index;
        }
      }
      const [job] = waiting.splice(best, 1);
      if (!job) return;
      active += 1;
      void job
        .run()
        .catch(() => undefined)
        .finally(() => {
          active -= 1;
          job.settle();
          pump();
        });
    }
  };

  return {
    enqueue(priority, run) {
      let settle: () => void = () => undefined;
      const done = new Promise<void>((resolve) => {
        settle = resolve;
      });
      const job: Waiting = { priority: RANK[priority], order: (counter += 1), run, settle };
      waiting.push(job);
      pump();
      return {
        done,
        cancel() {
          const index = waiting.indexOf(job);
          if (index >= 0) {
            waiting.splice(index, 1);
            job.settle();
          }
        },
      };
    },
  };
}

/** The one queue every gallery card shares. */
export const thumbnailQueue = createThumbnailQueue();
