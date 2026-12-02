/**
 * Streaming parser for `<artifact ...>...</artifact>` markup.
 *
 * Ported from Open CoDesign (MIT), packages/artifacts/src/parser.ts.
 * Copyright (c) 2026 OpenCoworkAI Contributors. Full licence:
 * ../LICENSE-open-codesign. Amble keeps the upstream algorithm and event shapes
 * so upstream fixes can be re-applied; only the file header and comments differ.
 *
 * Feed text deltas; iterate events. Tier 1 handles one artifact at a time with
 * no nested tags, matching the upstream parser.
 */

export interface ArtifactStartEvent {
  type: "artifact:start";
  identifier: string;
  artifactType: string;
  title: string;
}

export interface ArtifactChunkEvent {
  type: "artifact:chunk";
  identifier: string;
  delta: string;
}

export interface ArtifactEndEvent {
  type: "artifact:end";
  identifier: string;
  fullContent: string;
}

export interface TextEvent {
  type: "text";
  delta: string;
}

export type ArtifactEvent = ArtifactStartEvent | ArtifactChunkEvent | ArtifactEndEvent | TextEvent;

interface ParserState {
  inside: boolean;
  buffer: string;
  identifier: string;
  artifactType: string;
  title: string;
  content: string;
}

const OPEN_PREFIX = "<artifact";
const CLOSE_TAG = "</artifact>";

type OpenTagMatch =
  | { kind: "complete"; start: number; end: number; attrs: string }
  | { kind: "partial"; start: number }
  | { kind: "none" };

export function createArtifactParser() {
  const state: ParserState = {
    inside: false,
    buffer: "",
    identifier: "",
    artifactType: "",
    title: "",
    content: "",
  };

  function parseAttrs(raw: string): Record<string, string> {
    // Local regex instance: a module-level `/g` regex carries lastIndex state.
    const attrRe = /(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    const out: Record<string, string> = {};
    let match: RegExpExecArray | null = attrRe.exec(raw);
    while (match !== null) {
      const key = match[1] as string;
      const value = (match[2] ?? match[3] ?? "") as string;
      out[key] = value;
      match = attrRe.exec(raw);
    }
    return out;
  }

  function* feed(delta: string): Generator<ArtifactEvent> {
    state.buffer += delta;

    while (state.buffer.length > 0) {
      if (!state.inside) {
        const open = findOpenTag(state.buffer);
        if (open.kind === "none") {
          yield { type: "text", delta: state.buffer };
          state.buffer = "";
          return;
        }
        if (open.kind === "partial") {
          if (open.start > 0) {
            yield { type: "text", delta: state.buffer.slice(0, open.start) };
            state.buffer = state.buffer.slice(open.start);
          }
          return;
        }

        if (open.start > 0) {
          yield { type: "text", delta: state.buffer.slice(0, open.start) };
        }

        const attrs = parseAttrs(open.attrs);
        state.inside = true;
        state.identifier = attrs["identifier"] ?? "";
        state.artifactType = attrs["type"] ?? "";
        state.title = attrs["title"] ?? "";
        state.content = "";
        state.buffer = state.buffer.slice(open.end);

        yield {
          type: "artifact:start",
          identifier: state.identifier,
          artifactType: state.artifactType,
          title: state.title,
        };
        continue;
      }

      const closeIdx = state.buffer.indexOf(CLOSE_TAG);
      if (closeIdx === -1) {
        // Hold back enough to detect a partial close tag at the very end.
        const flushUpTo = state.buffer.length - (CLOSE_TAG.length - 1);
        if (flushUpTo > 0) {
          const chunk = state.buffer.slice(0, flushUpTo);
          state.content += chunk;
          state.buffer = state.buffer.slice(flushUpTo);
          yield { type: "artifact:chunk", identifier: state.identifier, delta: chunk };
        }
        return;
      }

      const finalChunk = state.buffer.slice(0, closeIdx);
      if (finalChunk.length > 0) {
        state.content += finalChunk;
        yield { type: "artifact:chunk", identifier: state.identifier, delta: finalChunk };
      }
      yield { type: "artifact:end", identifier: state.identifier, fullContent: state.content };

      state.buffer = state.buffer.slice(closeIdx + CLOSE_TAG.length);
      state.inside = false;
      state.identifier = "";
      state.artifactType = "";
      state.title = "";
      state.content = "";
    }
  }

  function* flush(): Generator<ArtifactEvent> {
    if (state.inside) {
      // Truncated artifact at end of stream: what we have is final content.
      if (state.buffer.length > 0) {
        state.content += state.buffer;
        yield { type: "artifact:chunk", identifier: state.identifier, delta: state.buffer };
        state.buffer = "";
      }
      yield { type: "artifact:end", identifier: state.identifier, fullContent: state.content };
    } else if (state.buffer.length > 0) {
      yield { type: "text", delta: state.buffer };
    }
    state.buffer = "";
    state.inside = false;
  }

  return { feed, flush };
}

export interface ParsedArtifact {
  identifier: string;
  type: string;
  title: string;
  content: string;
}

export interface ParsedArtifactMarkup {
  artifacts: ParsedArtifact[];
  text: string;
}

/**
 * Parse one complete markup block. Truncated `<artifact>` blocks are treated as
 * final content, exactly as the streaming parser does at end of stream. Text
 * outside artifacts is returned so callers can show what was ignored.
 */
export function parseArtifactMarkup(markup: string): ParsedArtifactMarkup {
  const parser = createArtifactParser();
  const artifacts: ParsedArtifact[] = [];
  const text: string[] = [];
  let current: ParsedArtifact | null = null;

  for (const event of [...parser.feed(markup), ...parser.flush()]) {
    if (event.type === "artifact:start") {
      current = {
        identifier: event.identifier,
        type: event.artifactType,
        title: event.title,
        content: "",
      };
      continue;
    }
    if (event.type === "artifact:chunk" && current) {
      current.content += event.delta;
      continue;
    }
    if (event.type === "artifact:end" && current) {
      artifacts.push({ ...current, content: event.fullContent });
      current = null;
      continue;
    }
    if (event.type === "text") text.push(event.delta);
  }

  return { artifacts, text: text.join("").trim() };
}

/**
 * Locate the next `<artifact ...>` open tag, scanning attribute values so a `>`
 * inside a quoted value does not terminate the tag early.
 */
function findOpenTag(buffer: string): OpenTagMatch {
  let from = 0;
  while (from <= buffer.length) {
    const idx = buffer.indexOf(OPEN_PREFIX, from);
    if (idx === -1) {
      const tail = buffer.lastIndexOf("<", buffer.length - 1);
      if (tail !== -1) {
        const slice = buffer.slice(tail);
        if (OPEN_PREFIX.startsWith(slice) && slice.length < OPEN_PREFIX.length) {
          return { kind: "partial", start: tail };
        }
      }
      return { kind: "none" };
    }

    const afterPrefix = idx + OPEN_PREFIX.length;
    const next = buffer.charAt(afterPrefix);
    if (next === "") return { kind: "partial", start: idx };
    if (!/\s/.test(next)) {
      // `<artifact>` or `<artifactual` is literal prose, not a tag.
      from = afterPrefix;
      continue;
    }

    let i = afterPrefix;
    let quote: '"' | "'" | null = null;
    while (i < buffer.length) {
      const c = buffer.charAt(i);
      if (quote !== null) {
        if (c === quote) quote = null;
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (c === ">") {
        return { kind: "complete", start: idx, end: i + 1, attrs: buffer.slice(afterPrefix, i) };
      }
      i++;
    }
    return { kind: "partial", start: idx };
  }
  return { kind: "none" };
}
