// Regenerates the bundled presets under presets/ from pinned upstream checkouts.
//
//   node scripts/import-open-design-presets.mjs --source <open-design checkout> \
//        [--codesign <open-codesign checkout>] [--allow-drift]
//
// The checkouts must match the commits pinned in scripts/presets-import-lib.mjs (checked with
// git unless --allow-drift). Output is deterministic. See NOTICE.md for licences.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runImport } from "./presets-import-lib.mjs";

const directory = fileURLToPath(new URL("../", import.meta.url));

function option(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const source = option("--source") ?? process.env.OPEN_DESIGN_SOURCE;
const codesign = option("--codesign") ?? process.env.OPEN_CODESIGN_SOURCE ?? null;
if (!source) {
  console.error("Pass --source <open-design checkout> or set OPEN_DESIGN_SOURCE.");
  process.exit(1);
}

const result = await runImport({
  source,
  codesign,
  out: path.join(directory, "presets"),
  licenseOut: path.join(directory, "LICENSE-open-design"),
  verifyPins: !process.argv.includes("--allow-drift"),
});
console.log(JSON.stringify(result));
