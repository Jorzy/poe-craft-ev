// Turns data/crafts.src.mjs into site/data/crafts.json.
// With --check <stats.json> it also verifies that every trade spec can be translated.
import { writeFile, readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crafts, recipes, fallbackPrices } from "../data/crafts.src.mjs";
import { buildQuery, setStats } from "./update.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const ids = new Set();
for (const c of crafts) {
  if (ids.has(c.id)) throw new Error(`Duplicate id: ${c.id}`);
  ids.add(c.id);
  c.methods.forEach((m, i) => (m.id ||= `m${i}`));
}
for (const c of crafts) for (const u of c.usedBy || []) if (!ids.has(u)) throw new Error(`${c.id}: usedBy unknown craft ${u}`);

const out = { generatedAt: new Date().toISOString(), recipes, fallbackPrices, crafts };
await mkdir(path.join(ROOT, "site", "data"), { recursive: true });
await writeFile(path.join(ROOT, "site", "data", "crafts.json"), JSON.stringify(out, null, 1));
console.log(`crafts.json: ${crafts.length} entries`);

const checkIdx = process.argv.indexOf("--check");
if (checkIdx > 0) {
  setStats(JSON.parse(await readFile(process.argv[checkIdx + 1], "utf8")));
  let bad = 0;
  for (const c of crafts) {
    const specs = [["sell", c.sell], ...c.methods.filter((m) => m.base?.trade).map((m) => [`base:${m.id}`, m.base.trade])];
    for (const [role, spec] of specs) {
      try {
        buildQuery(spec);
      } catch (e) {
        bad++;
        console.log(`ERROR ${c.id} ${role}: ${e.message}`);
      }
    }
  }
  // Every cost item must be a recipe, a poe.ninja name or a fallback price
  const known = new Set(Object.keys(recipes).concat(Object.keys(fallbackPrices)));
  const items = new Set();
  for (const c of crafts) for (const m of c.methods) for (const s of m.stages) for (const [it] of s.cost) if (!known.has(it)) items.add(it);
  for (const r of Object.values(recipes)) for (const [it] of r) items.add(it);
  console.log(`Specs with errors: ${bad}`);
  await writeFile(path.join(ROOT, ".items-used.json"), JSON.stringify([...items].sort(), null, 1));
}
