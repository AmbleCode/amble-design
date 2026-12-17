/**
 * Replacing a stored file in one step (temporary file, then rename) so that it works on Windows,
 * which refuses the rename while anything has the target open. The add-on's own reads and writes of
 * one file take turns, and a rename refused because of anything else (a virus scanner, a backup) is
 * tried again for about a second.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const BUSY = new Set(["EPERM", "EACCES", "EBUSY"]);
/** The last read or write of each file that is still running or waiting. */
const turns = new Map<string, Promise<unknown>>();

function inTurn<T>(file: string, work: () => Promise<T>): Promise<T> {
  const resolved = path.resolve(file);
  const key = process.platform === "win32" ? resolved.toLowerCase() : resolved;
  const result = (turns.get(key) ?? Promise.resolve()).then(work);
  const settled: Promise<void> = result.then(done, done);
  function done() {
    if (turns.get(key) === settled) turns.delete(key);
  }
  turns.set(key, settled);
  return result;
}

async function move(temporary: string, target: string) {
  for (let wait = 10; ; wait *= 2) {
    try {
      await rename(temporary, target);
      return;
    } catch (error) {
      if (!BUSY.has((error as NodeJS.ErrnoException).code ?? "") || wait > 1000) throw error;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

/** Writes the file whole, creating its folder. A failure leaves the old file and nothing else. */
export function replaceFile(target: string, contents: string | Uint8Array): Promise<void> {
  return inTurn(target, async () => {
    await mkdir(path.dirname(target), { recursive: true });
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, contents);
      await move(temporary, target);
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
  });
}

/** Reads a file that `replaceFile` writes, never while it is being replaced. */
export function readReplaced(file: string): Promise<Buffer>;
export function readReplaced(file: string, encoding: "utf8"): Promise<string>;
export function readReplaced(file: string, encoding?: "utf8"): Promise<Buffer | string> {
  return inTurn<Buffer | string>(file, () => readFile(file, encoding));
}
