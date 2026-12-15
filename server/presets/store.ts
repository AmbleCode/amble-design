import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  DESIGN_PRESET_KINDS,
  type DesignPresetDetail,
  type DesignPresetFile,
  type DesignPresetKind,
  type DesignPresetListQuery,
  type DesignPresetListResult,
  type DesignPresetStore,
  type DesignPresetSummary,
} from "../../shared/presets";
import { TEMPLATE_DISPLAY_NAMES } from "./display-names";

/** One entry of presets/index.json. Metadata only; contents live in presets/<kind>/<id>.json. */
export interface PresetIndexItem extends DesignPresetSummary {
  bytes: number;
}

interface PresetIndex {
  items: PresetIndexItem[];
}

interface PresetDocument {
  files: DesignPresetFile[];
}

export interface FilePresetStoreOptions {
  /** Directory holding index.json and the per-kind folders. Skips discovery when set. */
  directory?: string;
  /** The add-on's install directory, as reported by the host. Presets are in `<it>/presets`. */
  pluginDirectory?: string;
  /** How many parsed presets to keep. A system can be about a megabyte. Default 4. */
  cacheSize?: number;
}

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/u;
const UNAVAILABLE =
  "LYRE_DESIGN_PRESETS_UNAVAILABLE: The bundled presets folder could not be found. Reinstall Amble Design.";

function moduleDirectory(): string | null {
  // esbuild's CommonJS bundle replaces import.meta with an empty object, so url may be missing.
  const url =
    typeof import.meta === "undefined" ? undefined : (import.meta as { url?: string }).url;
  if (!url || !url.startsWith("file:")) return null;
  return path.dirname(fileURLToPath(url));
}

/** Where to look for the presets folder, most specific first. */
export function presetDirectoryCandidates(options: FilePresetStoreOptions = {}): string[] {
  const candidates: string[] = [];
  if (options.directory) candidates.push(options.directory);
  const fromEnvironment = process.env.LYRE_DESIGN_PRESETS_DIRECTORY;
  if (fromEnvironment) candidates.push(fromEnvironment);
  if (options.pluginDirectory) candidates.push(path.join(options.pluginDirectory, "presets"));
  const here = moduleDirectory();
  if (here) candidates.push(path.resolve(here, "..", "..", "presets"));
  return candidates;
}

/** The repository keeps each preset as JSON; the installed package carries it gzipped. */
async function presetText(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return gunzipSync(await readFile(`${file}.gz`)).toString("utf8");
  }
}

function matchesWords(haystack: string, words: readonly string[]): boolean {
  return words.every((word) => haystack.includes(word));
}

/** Lower number sorts first: exact id, name prefix, then name or id contains, then the rest. */
function rank(item: PresetIndexItem, text: string): number {
  const id = item.id.toLowerCase();
  const name = item.name.toLowerCase();
  if (id === text || name === text) return 0;
  if (name.startsWith(text) || id.startsWith(text)) return 1;
  if (name.includes(text) || id.includes(text)) return 2;
  return 3;
}

function compareByName(a: PresetIndexItem, b: PresetIndexItem): number {
  return a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id);
}

function summaryOf(item: PresetIndexItem): DesignPresetSummary {
  return {
    id: item.id,
    kind: item.kind,
    name: item.name,
    summary: item.summary,
    license: item.license,
    ...(item.category ? { category: item.category } : {}),
    fileCount: item.fileCount,
    entry: item.entry,
    creatable: item.creatable,
  };
}

function listKey(kind: DesignPresetKind): keyof Omit<DesignPresetListResult, "nextCursor"> {
  if (kind === "system") return "systems";
  if (kind === "skill") return "skills";
  if (kind === "template") return "templates";
  if (kind === "craft") return "craft";
  return "scaffolds";
}

/**
 * Preset store over presets/ on disk. The index (metadata for a few hundred presets) is read once;
 * a preset's files are read only when asked for, and only a few stay in memory.
 */
export function createFilePresetStore(options: FilePresetStoreOptions = {}): DesignPresetStore {
  const cacheSize = options.cacheSize ?? 4;
  let loaded: Promise<{ directory: string; items: PresetIndexItem[]; haystacks: string[] }> | null =
    null;
  const cache = new Map<string, PresetDocument>();

  async function load() {
    for (const directory of presetDirectoryCandidates(options)) {
      let text: string;
      try {
        text = await readFile(path.join(directory, "index.json"), "utf8");
      } catch {
        continue;
      }
      const presetIndex = JSON.parse(text) as PresetIndex;
      const items = presetIndex.items
        .filter((item) => DESIGN_PRESET_KINDS.includes(item.kind))
        .map((item) => {
          const name = item.kind === "template" ? TEMPLATE_DISPLAY_NAMES[item.id] : undefined;
          return name ? Object.assign({}, item, { name }) : item;
        });
      const haystacks = items.map((item) =>
        `${item.id} ${item.name} ${item.category ?? ""} ${item.summary}`.toLowerCase(),
      );
      return { directory, items, haystacks };
    }
    throw new Error(UNAVAILABLE);
  }

  function index() {
    if (!loaded) {
      loaded = load().catch((error: unknown) => {
        loaded = null; // let the next call retry
        throw error;
      });
    }
    return loaded;
  }

  async function document(directory: string, item: PresetIndexItem): Promise<PresetDocument> {
    const key = `${item.kind}/${item.id}`;
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      cache.set(key, cached);
      return cached;
    }
    // item.id comes from the index, never straight from the caller, so it cannot traverse.
    const text = await presetText(path.join(directory, item.kind, `${item.id}.json`));
    const parsed = JSON.parse(text) as PresetDocument;
    cache.set(key, parsed);
    while (cache.size > cacheSize) cache.delete(cache.keys().next().value as string);
    return parsed;
  }

  return {
    async list(query: DesignPresetListQuery = {}): Promise<DesignPresetListResult> {
      const { items, haystacks } = await index();
      const text = query.query?.trim().toLowerCase() ?? "";
      const words = text.split(/\s+/u).filter(Boolean);
      const result: DesignPresetListResult = {
        systems: [],
        skills: [],
        templates: [],
        craft: [],
        scaffolds: [],
        nextCursor: null,
      };
      const kinds = query.kind ? [query.kind] : DESIGN_PRESET_KINDS;
      for (const kind of kinds) {
        const matched: PresetIndexItem[] = [];
        for (let position = 0; position < items.length; position += 1) {
          const item = items[position];
          if (item.kind !== kind) continue;
          if (query.category && item.category !== query.category) continue;
          if (words.length > 0 && !matchesWords(haystacks[position], words)) continue;
          matched.push(item);
        }
        matched.sort(
          words.length > 0
            ? (a, b) => rank(a, text) - rank(b, text) || compareByName(a, b)
            : compareByName,
        );
        let page = matched;
        if (query.kind && query.limit) {
          const offset = Math.max(0, Number.parseInt(query.cursor ?? "0", 10) || 0);
          const end = offset + query.limit;
          if (end < matched.length) result.nextCursor = String(end);
          page = matched.slice(offset, end);
        }
        result[listKey(kind)] = page.map(summaryOf);
      }
      return result;
    },

    async get(kind, id, filePath): Promise<DesignPresetDetail> {
      const { directory, items } = await index();
      const item = ID_PATTERN.test(id)
        ? items.find((candidate) => candidate.kind === kind && candidate.id === id)
        : undefined;
      if (!item) throw new Error("LYRE_DESIGN_PRESET_NOT_FOUND: Unknown design preset.");
      const preset = await document(directory, item);
      const defaultPath = item.kind === "system" ? "DESIGN.md" : item.entry;
      const file = filePath
        ? preset.files.find((candidate) => candidate.path === filePath)
        : (preset.files.find((candidate) => candidate.path === defaultPath) ?? preset.files[0]);
      if (!file) throw new Error("LYRE_DESIGN_PRESET_FILE_NOT_FOUND: Unknown preset file.");
      return {
        preset: { ...summaryOf(item), files: preset.files.map((candidate) => candidate.path) },
        file: { path: file.path, mediaType: file.mediaType, content: file.content },
      };
    },
  };
}
