// Generates data/poe2/transaug-scan.json: PoE 2 "Transmute + Augment, sell the magic base" rows (crafts.src.mjs → transAug()).
//
// The owner's method (18 Dec 2026): buy a white base of a popular item at the lowest item level that can roll the
// wanted tiers, Greater Orb of Transmutation, then Greater Orb of Augmentation if the first mod landed on the other
// side, and sell the magic item with the wanted mod – buyers finish it with an essence. Greater orbs have a minimum
// modifier level of 44 (poe2db), so the low tiers drop out of the pool and the wanted mod comes up more often.
//
// Per target: the tiers of the stat that reach the wanted value, the item level to buy (the highest wanted tier
// below 82, so the dearer 82+ bases aren't needed), the orbs (Greater when every wanted tier is level 44+), and the
// chance per base: a prefix comes from the Transmute (weight share of all mods) or, when that gave a suffix, from
// the Augment (share of the prefixes) – and the other way round for a suffix.
//
// RePoE gives every PoE 2 mod a spawn weight of 1 (the real weights aren't exported), so the chances assume equal
// weights – shown as estimates on the site.
//
//   node scripts/gen-transaug2.mjs                 (downloads RePoE PoE 2)
//   REPOE_DIR=path node scripts/gen-transaug2.mjs  (local mods.min.json + base_items.min.json)

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPOE = "https://repoe-fork.github.io/poe2";
const GREATER_MIN_LEVEL = 44;

// id, base type (trade "type" and RePoE name), trade category, RePoE stat key, trade text, short label, wanted min value, why
const TARGETS = [
  ["greatsword-pct-phys", "Greatsword", "weapon.twosword", "local_physical_damage_+%", "#% increased Physical Damage", "% phys", 110, "the most played two-handed sword base"],
  ["razor-qs-pct-phys", "Razor Quarterstaff", "weapon.warstaff", "local_physical_damage_+%", "#% increased Physical Damage", "% phys", 110, "quarterstaff base the phys essence rows buy"],
  ["gemini-xbow-pct-phys", "Gemini Crossbow", "weapon.crossbow", "local_physical_damage_+%", "#% increased Physical Damage", "% phys", 110, "crossbow base the phys essence rows buy"],
  ["warmonger-bow-pct-phys", "Warmonger Bow", "weapon.bow", "local_physical_damage_+%", "#% increased Physical Damage", "% phys", 110, "bow base the phys essence rows buy"],
  ["stalking-spear-pct-phys", "Stalking Spear", "weapon.spear", "local_physical_damage_+%", "#% increased Physical Damage", "% phys", 110, "spear base the phys essence rows buy"],
];

const load = async (f) => JSON.parse(process.env.REPOE_DIR ? await readFile(path.join(process.env.REPOE_DIR, f), "utf8") : await (await fetch(`${REPOE}/${f}`)).text());
const [mods, bases] = await Promise.all([load("mods.min.json"), load("base_items.min.json")]);

const weightFor = (mod, tags) => { for (const s of mod.spawn_weights || []) if (tags.includes(s.tag)) return s.weight; return 0; };
const statKey = (mod) => (mod.stats || []).map((s) => s.id).join("+");

const out = [];
for (const [id, baseName, category, stat, text, label, min, why] of TARGETS) {
  const base = Object.entries(bases).find(([k, b]) => b.name === baseName && b.release_state !== "unreleased" && !/Demo|Unique/.test(k))?.[1];
  if (!base) throw new Error(`No base "${baseName}"`);
  const tags = base.tags;
  const pool = Object.entries(mods)
    .filter(([, m]) => m.domain === "item" && (m.generation_type === "prefix" || m.generation_type === "suffix") && !m.is_essence_only)
    .map(([k, m]) => ({ k, m, w: weightFor(m, tags) }))
    .filter((x) => x.w > 0);
  const tiers = pool.filter((x) => statKey(x.m) === stat && (x.m.stats[0].max ?? 0) >= min)
    .map((x) => ({ name: x.m.name, level: x.m.required_level, range: [x.m.stats[0].min, x.m.stats[0].max], side: x.m.generation_type, k: x.k, w: x.w }))
    .sort((a, b) => a.level - b.level);
  if (!tiers.length) throw new Error(`${id}: no tier of ${stat} reaches ${min}`);
  const side = tiers[0].side;
  const below82 = tiers.filter((t) => t.level < 82);
  const ilvl = below82.length ? below82[below82.length - 1].level : tiers[0].level;
  const greater = tiers.every((t) => t.level >= GREATER_MIN_LEVEL);
  const floor = greater ? GREATER_MIN_LEVEL : 0;
  const rollable = pool.filter((x) => x.m.required_level <= ilvl && x.m.required_level >= floor);
  const W = (s) => rollable.filter((x) => x.m.generation_type === s).reduce((a, x) => a + x.w, 0);
  const all = W("prefix") + W("suffix"), mine = W(side), other = all - mine;
  const wanted = tiers.filter((t) => t.level <= ilvl && t.level >= floor);
  const chance = wanted.reduce((a, t) => a + t.w / all + (other / all) * (t.w / mine), 0);
  out.push({
    id, base: baseName, category, text, label, min, why, side, ilvl, orbs: greater ? "greater" : "normal",
    tiers: wanted.map(({ name, level, range }) => ({ name, level, range })),
    pool: { prefix: W("prefix"), suffix: W("suffix") },
    augShare: +(other / all).toFixed(4), // how often the Augment is needed
    chance: +chance.toFixed(4),
  });
  console.log(`${id}: ilvl ${ilvl}, ${greater ? "Greater" : "normal"} orbs, ${wanted.map((t) => `${t.name} ${t.range.join("–")}`).join(" / ")}, pool ${W("prefix")}p/${W("suffix")}s → ${(chance * 100).toFixed(1)} % (1 in ${(1 / chance).toFixed(1)})`);
}
const file = path.join(ROOT, "data/poe2/transaug-scan.json");
await writeFile(file, JSON.stringify({ generatedAt: new Date().toISOString(), note: "node scripts/gen-transaug2.mjs – see its header", candidates: out }, null, 1) + "\n");
console.log(`→ ${path.relative(ROOT, file)} (${out.length})`);
