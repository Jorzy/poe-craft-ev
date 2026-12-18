// Downloads the PoE 2 mod spawn weights from Craft of Exile into data/poe2/mod-weights.json (read by gen-transaug2.mjs).
//
// RePoE gives every PoE 2 mod a weight of 1; the real weights differ a lot (the owner, 18 Dec 2026). Craft of Exile's
// public data file has them per item class and, for armour, per defence type ("Boots (STR/DEX)"). Kept: the normal
// prefix/suffix pool ("Base" mod group) of every equipment class – mod text, side and per tier [item level, weight,
// top of the first value range]. Craft of Exile (and poe2db) have weight 1 for every mod of the classes new in 1.0
// (Two Hand Sword, Two Hand Axe, One Hand Sword): those are flagged `noWeights` so the generator can use a sister class.
//
// Run by hand when a patch changes mods:
//   node scripts/fetch-coe-weights.mjs
//   COE_FILE=path node scripts/fetch-coe-weights.mjs   (a saved poec_data.json)

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const URL_ = "https://www.craftofexile.com/json/poe2/main/poec_data.json";
const SKIP = /Tablet|Jewel|Flask|Charm|Waystone|Relic|Tier|Ruby|Emerald|Sapphire|Grasping/;

let text = process.env.COE_FILE ? await readFile(process.env.COE_FILE, "utf8") : await (await fetch(URL_, { headers: { "User-Agent": "poe-craft-ev (mod weights, run by hand)" } })).text();
const d = JSON.parse(text.slice(text.indexOf("{")));
const mods = Object.fromEntries(d.modifiers.seq.map((m) => [m.id_modifier, m]));
const top = (nv) => { const v = JSON.parse(nv || "[]")[0]; return Array.isArray(v) ? v[1] : v ?? null; };

const out = { source: "Craft of Exile (poec_data.json)", fetchedAt: new Date().toISOString(), classes: {} };
for (const b of d.bases.seq) {
  if (b.base_type !== "master" || SKIP.test(b.name_base)) continue;
  const list = [];
  for (const id of d.basemods[b.id_base] || []) {
    const m = mods[id];
    if (!m || m.id_mgroup !== "1" || (m.affix !== "prefix" && m.affix !== "suffix")) continue;
    const tiers = (d.tiers[id]?.[b.id_base] || []).map((t) => [+t.ilvl, +t.weighting, top(t.nvalues)]);
    if (tiers.length) list.push({ t: m.name_modifier.replace(/^\+/, ""), a: m.affix, tiers });
  }
  const weights = new Set(list.flatMap((m) => m.tiers.map((t) => t[1])));
  out.classes[b.name_base] = { ...(weights.size <= 1 ? { noWeights: true } : {}), mods: list };
}
const file = path.join(ROOT, "data/poe2/mod-weights.json");
await writeFile(file, JSON.stringify(out) + "\n");
console.log(Object.entries(out.classes).map(([k, v]) => `${k}${v.noWeights ? " (no weights)" : ""}: ${v.mods.length}`).join("\n"));
console.log(`→ ${path.relative(ROOT, file)}`);
