// Which base types a fractured mod sells on → data/poe2/fracture-bases.json (read by fracture() in crafts.src.mjs, which
// makes one row per type). The owner, 28 Dec 2026: "the base needs to be quite specific for it to sell" – his crossbow was
// a Siege Crossbow (base 2 div) while the page counted with the cheapest crossbow of any kind (0.04 div).
// A type counts when at least 2 of the cheapest fractured listings have it, at most 3 types per mod, and only for mods
// that sell for at least MIN_DIV. Types already in the file stay (their class search is gone, so it can't confirm them).
//
//   node scripts/gen-fracture-bases.mjs [trade.json]    (default: the live site's; then GAME=poe2 build-crafts)
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILE = path.join(ROOT, "data", "poe2", "fracture-bases.json");
const SITE = "https://jorzy.github.io/poe-craft-ev/data/poe2";
const MIN_DIV = Number(process.env.MIN_DIV || 8), MIN_SEEN = 2, MAX_TYPES = 3;
const get = async (f) => (await fetch(`${SITE}/${f}?t=${Date.now()}`)).json();
const trade = process.argv[2] ? JSON.parse(await readFile(process.argv[2], "utf8")) : await get("trade.json");
const divine = process.env.DIVINE ? Number(process.env.DIVINE) : (await get("prices.json")).divine;
let out = { types: {} };
try { out = JSON.parse(await readFile(FILE, "utf8")); } catch { /* first run */ }
for (const e of Object.values(trade.entries)) {
  const u = e.uses?.find((x) => x.craft.startsWith("p2-frac-") && x.role === "sell");
  const seen = e.types || e.seenBases;
  if (!u || e.body?.query?.type || !seen?.length || !(e.low >= MIN_DIV * divine)) continue;
  const n = {};
  for (const t of seen) n[t] = (n[t] || 0) + 1;
  const types = Object.entries(n).filter(([, k]) => k >= MIN_SEEN).sort((a, b) => b[1] - a[1]).slice(0, MAX_TYPES).map(([t]) => t);
  if (types.length) { out.types[u.craft.replace("p2-frac-", "")] = types; console.log(`${u.craft}: ${types.map((t) => `${t} ${n[t]}`).join(", ")} of ${seen.length}`); }
}
out.generatedAt = new Date().toISOString();
await writeFile(FILE, JSON.stringify(out, null, 1) + "\n");
