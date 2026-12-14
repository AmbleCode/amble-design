// Replaces Amble Design's entry in a checkout of AmbleCode/Amble's delivery inventory with the
// reviewed file list kept here, so packaging ships exactly what this repository lists.
//
//   node .github/package/use-product.mjs <Amble checkout>
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const product = JSON.parse(readFileSync(new URL("product.json", import.meta.url), "utf8"));
const file = path.resolve(process.argv[2], "scripts/built-extension-delivery/inventory.json");
const inventory = JSON.parse(readFileSync(file, "utf8"));
const at = inventory.products.findIndex((entry) => entry.id === product.id);
if (at < 0) throw new Error(`${product.id} is not in ${file}`);
inventory.products[at] = product;
writeFileSync(file, `${JSON.stringify(inventory, null, 2)}\n`);
