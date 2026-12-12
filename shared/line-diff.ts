/**
 * Line diff for the revision browser. A small Myers O(ND) implementation with no dependencies.
 *
 * It is bounded so a huge or wholly rewritten document cannot stall the panel: common leading and
 * trailing lines are trimmed first, and when the remaining edit distance or the line counts pass
 * the limits the middle block is reported as one removal followed by one addition and `truncated`
 * is set. The result is always a valid edit script, only less minimal.
 */

export type DiffOpType = "equal" | "add" | "remove";

export interface DiffOp {
  type: DiffOpType;
  line: string;
  /** 1-based line number in the old text. Absent for additions. */
  oldLine?: number;
  /** 1-based line number in the new text. Absent for removals. */
  newLine?: number;
}

export interface LineDiff {
  ops: DiffOp[];
  added: number;
  removed: number;
  /** True when the texts are line-for-line identical. */
  identical: boolean;
  /** True when the minimal script was not computed because of the size limits. */
  truncated: boolean;
}

export interface DiffHunk {
  /** Index of the first op in `LineDiff.ops`. */
  start: number;
  ops: DiffOp[];
}

export interface DiffLimits {
  /** Largest edit distance the Myers search explores. */
  maxEditDistance: number;
  /** Largest middle block (old plus new lines) the search attempts at all. */
  maxMiddleLines: number;
}

export const DEFAULT_DIFF_LIMITS: DiffLimits = { maxEditDistance: 1000, maxMiddleLines: 40_000 };

export function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split(/\r\n|\n|\r/u);
  // A trailing newline ends the last line; it does not start an empty one.
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

interface RawEdit {
  type: DiffOpType;
  /** Index into the old array for equal and remove, into the new array for add. */
  index: number;
}

function myers(
  oldLines: readonly string[],
  newLines: readonly string[],
  maxEditDistance: number,
): RawEdit[] | null {
  const n = oldLines.length;
  const m = newLines.length;
  const max = Math.min(n + m, maxEditDistance);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= max && found < 0; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!)) {
        x = v[offset + k + 1]!;
      } else {
        x = v[offset + k - 1]! + 1;
      }
      let y = x - k;
      while (x < n && y < m && oldLines[x] === newLines[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
  }
  if (found < 0) return null;

  const edits: RawEdit[] = [];
  let x = n;
  let y = m;
  for (let d = found; d >= 0; d -= 1) {
    const previous = trace[d]!;
    const k = x - y;
    let previousK: number;
    if (k === -d || (k !== d && previous[offset + k - 1]! < previous[offset + k + 1]!)) {
      previousK = k + 1;
    } else {
      previousK = k - 1;
    }
    const previousX = d === 0 ? 0 : previous[offset + previousK]!;
    const previousY = d === 0 ? 0 : previousX - previousK;
    while (x > previousX && y > previousY) {
      edits.push({ type: "equal", index: x - 1 });
      x -= 1;
      y -= 1;
    }
    if (d > 0) {
      if (x === previousX) {
        edits.push({ type: "add", index: y - 1 });
        y -= 1;
      } else {
        edits.push({ type: "remove", index: x - 1 });
        x -= 1;
      }
    }
  }
  return edits.toReversed();
}

export function diffLines(
  oldText: string,
  newText: string,
  limits: DiffLimits = DEFAULT_DIFF_LIMITS,
): LineDiff {
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);

  let prefix = 0;
  const shortest = Math.min(oldLines.length, newLines.length);
  while (prefix < shortest && oldLines[prefix] === newLines[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < shortest - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const oldMiddle = oldLines.slice(prefix, oldLines.length - suffix);
  const newMiddle = newLines.slice(prefix, newLines.length - suffix);

  const ops: DiffOp[] = [];
  for (let index = 0; index < prefix; index += 1) {
    ops.push({ type: "equal", line: oldLines[index]!, oldLine: index + 1, newLine: index + 1 });
  }

  let truncated = false;
  let middle: RawEdit[] | null = null;
  if (oldMiddle.length === 0 || newMiddle.length === 0) {
    middle = [
      ...oldMiddle.map((_, index): RawEdit => ({ type: "remove", index })),
      ...newMiddle.map((_, index): RawEdit => ({ type: "add", index })),
    ];
  } else if (oldMiddle.length + newMiddle.length <= limits.maxMiddleLines) {
    middle = myers(oldMiddle, newMiddle, limits.maxEditDistance);
  }
  if (!middle) {
    truncated = true;
    middle = [
      ...oldMiddle.map((_, index): RawEdit => ({ type: "remove", index })),
      ...newMiddle.map((_, index): RawEdit => ({ type: "add", index })),
    ];
  }

  let oldCursor = prefix;
  let newCursor = prefix;
  let added = 0;
  let removed = 0;
  for (const edit of middle) {
    if (edit.type === "equal") {
      ops.push({
        type: "equal",
        line: oldMiddle[edit.index]!,
        oldLine: (oldCursor += 1),
        newLine: (newCursor += 1),
      });
    } else if (edit.type === "remove") {
      ops.push({ type: "remove", line: oldMiddle[edit.index]!, oldLine: (oldCursor += 1) });
      removed += 1;
    } else {
      ops.push({ type: "add", line: newMiddle[edit.index]!, newLine: (newCursor += 1) });
      added += 1;
    }
  }

  for (let index = 0; index < suffix; index += 1) {
    const oldIndex = oldLines.length - suffix + index;
    const newIndex = newLines.length - suffix + index;
    ops.push({
      type: "equal",
      line: oldLines[oldIndex]!,
      oldLine: oldIndex + 1,
      newLine: newIndex + 1,
    });
  }

  return { ops, added, removed, identical: added === 0 && removed === 0, truncated };
}

/**
 * Group changed lines with `context` unchanged lines around them. Hunks that touch merge, so the
 * UI shows a short list instead of the whole document.
 */
export function diffHunks(diff: LineDiff, context = 3): DiffHunk[] {
  const { ops } = diff;
  const keep = Array.from({ length: ops.length }, () => false);
  for (let index = 0; index < ops.length; index += 1) {
    if (ops[index]!.type === "equal") continue;
    const from = Math.max(0, index - context);
    const to = Math.min(ops.length - 1, index + context);
    for (let cursor = from; cursor <= to; cursor += 1) keep[cursor] = true;
  }
  const hunks: DiffHunk[] = [];
  let current: DiffHunk | null = null;
  for (let index = 0; index < ops.length; index += 1) {
    if (!keep[index]) {
      current = null;
      continue;
    }
    if (!current) {
      current = { start: index, ops: [] };
      hunks.push(current);
    }
    current.ops.push(ops[index]!);
  }
  return hunks;
}
