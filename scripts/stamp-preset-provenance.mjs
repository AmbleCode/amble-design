// Re-derive presets/provenance.json digests and presets/index.json sizes from the preset files
// themselves. Run after any import or review edit to a preset wrapper:
//
//   node scripts/stamp-preset-provenance.mjs            # update in place
//   node scripts/stamp-preset-provenance.mjs --check    # fail if the catalogue is stale
//
// It never invents provenance. A preset file without an index or provenance entry fails with the
// kind and id, because only the importer knows that file's licence, source and copyright.
import { fileURLToPath } from "node:url";
import { stampPresets } from "./presets-stamp-lib.mjs";

const presetsDir = fileURLToPath(new URL("../presets", import.meta.url));
const check = process.argv.includes("--check");

try {
  const result = await stampPresets({ presetsDir, check, write: !check });
  for (const change of result.changes) {
    console.log(
      `${change.kind}/${change.id}: ${change.from} -> ${change.to} (${change.bytes} bytes)`,
    );
  }
  console.log(
    JSON.stringify({
      mode: check ? "check" : "stamp",
      changed: result.changes.length,
      stale: result.stale,
      counts: result.counts,
    }),
  );
  if (check && result.stale) {
    console.error("PRESET_PROVENANCE_STALE: run node scripts/stamp-preset-provenance.mjs");
    process.exit(1);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
