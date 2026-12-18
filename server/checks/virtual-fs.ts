import type { VirtualFs } from "./core";

/** The small file system upstream's tools read and write, held in memory and persisted afterwards. */
export function createVirtualFs(initial: Iterable<[string, string]>): VirtualFs & {
  written: Map<string, string>;
} {
  const files = new Map(initial);
  const written = new Map<string, string>();
  const put = (path: string, content: string) => {
    files.set(path, content);
    written.set(path, content);
    return { path };
  };
  return {
    written,
    view(path) {
      const content = files.get(path);
      return content === undefined ? null : { content, numLines: content.split("\n").length };
    },
    create: put,
    strReplace(path, oldText, newText) {
      return put(
        path,
        (files.get(path) ?? "").replace(oldText, () => newText),
      );
    },
    insert(path, line, text) {
      const lines = (files.get(path) ?? "").split("\n");
      lines.splice(line, 0, text);
      return put(path, lines.join("\n"));
    },
    listDir(directory) {
      const prefix = directory && directory !== "." ? `${directory.replace(/\/$/u, "")}/` : "";
      return [...files.keys()].filter((path) => path.startsWith(prefix));
    },
  };
}
