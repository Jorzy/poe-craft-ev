// Generates data/poe2/transaug-scan.json: PoE 2 "Transmute + Augment, sell the magic base" rows (crafts.src.mjs → transAug()).
//
// The owner's method (18 Dec 2026): buy a white base of a popular item at the lowest item level that can roll the
// wanted tiers, Greater Orb of Transmutation, then Greater Orb of Augmentation if the first mod landed on the other
// side, and sell the magic item with the wanted mod – buyers finish it with an essence. Greater orbs have a minimum
// modifier level of 44 (poe2db), so the low tiers drop out of the pool.
//
// Per target: the tiers of the mod that reach the wanted value, the item level to buy (the highest wanted tier below
// 82, so the dearer 82+ bases aren't needed), the orbs (Greater when every wanted tier is level 44+), and the chance
// per base: a prefix comes from the Transmute (its weight / all weights) or, when that gave a suffix, from the Augment
// (its weight / all prefix weights) – the other way round for a suffix.
//
// Weights: Craft of Exile's data (data/poe2/mod-weights.json, scripts/fetch-coe-weights.mjs), per class and per
// defence type for armour. Classes new in 1.0 (Two Hand Sword, Two Hand Axe, One Hand Sword…) have weight 1 for
// every mod there and on poe2db – the real weights aren't known – so a target can name a sister class (`weightsFrom`)
// whose pool is the same: Two Hand Mace, Warstaff and Spear all have % phys at 200 / 100 / 50 for T4 / T3 / T2
// against ~1000 for common mods. Tier names and value ranges come from RePoE.
//
//   node scripts/gen-transaug2.mjs                 (downloads RePoE PoE 2 for the tier names)
//   REPOE_DIR=path node scripts/gen-transaug2.mjs  (local mods.min.json)

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPOE = "https://repoe-fork.github.io/poe2";
const GREATER_MIN_LEVEL = 44;
const DEF = ["STR", "DEX", "INT", "STR/DEX", "STR/INT", "DEX/INT"];

// One row per target. With `base`: that base type only (trade "type"). Without: any base of the slot (trade category);
// armour uses the worst defence type's chance. `coe`: the Craft of Exile class (armour: + " (STR)" etc.).
// The armour and jewellery targets are the mods the essence rows buy as magic bases (proven demand).
const PHYS = { text: "#% increased Physical Damage", label: "increased phys", min: 110 };
const TARGETS = [
  { id: "greatsword-pct-phys", base: "Greatsword", coe: "Two Hand Sword", weightsFrom: "Two Hand Mace", category: "weapon.twosword", slot: "Weapon", ...PHYS, why: "the most played two-handed sword base" },
  { id: "razor-qs-pct-phys", base: "Razor Quarterstaff", coe: "Warstaff", category: "weapon.warstaff", slot: "Weapon", ...PHYS, why: "quarterstaff base the phys essence rows buy" },
  { id: "gemini-xbow-pct-phys", base: "Gemini Crossbow", coe: "Crossbow", category: "weapon.crossbow", slot: "Weapon", ...PHYS, why: "crossbow base the phys essence rows buy" },
  { id: "warmonger-bow-pct-phys", base: "Warmonger Bow", coe: "Bow", category: "weapon.bow", slot: "Weapon", ...PHYS, why: "bow base the phys essence rows buy" },
  { id: "stalking-spear-pct-phys", base: "Stalking Spear", coe: "Spear", category: "weapon.spear", slot: "Weapon", ...PHYS, why: "spear base the phys essence rows buy" },
  { id: "boots-ms30", coe: "Boots", armour: true, category: "armour.boots", slot: "Boots", text: "#% increased Movement Speed", label: "movement speed", min: 30, why: "every build wants it; the boots essence rows buy it" },
  { id: "gloves-as14", coe: "Gloves", armour: true, category: "armour.gloves", slot: "Gloves", text: "#% increased Attack Speed", label: "attack speed", min: 14, why: "attack builds; the gloves essence row buys it" },
  { id: "body-life200", coe: "Body Armour", armour: true, category: "armour.chest", slot: "Body Armour", text: "# to maximum Life", label: "life", min: 200, why: "the body armour essence rows buy it" },
  { id: "helmet-minion2", coe: "Helmet", armour: true, category: "armour.helmet", slot: "Helmet", text: "# to Level of all Minion Skills", label: "minion skill levels", min: 2, why: "minion builds; the helmet essence row buys it" },
  { id: "belt-life140", coe: "Belt", category: "accessory.belt", slot: "Belt", text: "# to maximum Life", label: "life", min: 140, why: "the belt essence rows buy it" },
  { id: "ring-allres15", coe: "Ring", category: "accessory.ring", slot: "Ring", text: "#% to all Elemental Resistances", label: "all res", min: 15, why: "the ring essence row buys it" },
  { id: "amulet-spell3", coe: "Amulet", category: "accessory.amulet", slot: "Amulet", text: "# to Level of all Spell Skills", label: "spell skill levels", min: 3, why: "casters; the amulet essence rows buy it" },
  { id: "amulet-minion3", coe: "Amulet", category: "accessory.amulet", slot: "Amulet", text: "# to Level of all Minion Skills", label: "minion skill levels", min: 3, why: "minion builds; the amulet essence rows buy it" },
];

const W = JSON.parse(await readFile(path.join(ROOT, "data/poe2/mod-weights.json"), "utf8")).classes;
const repoeMods = Object.values(JSON.parse(process.env.REPOE_DIR ? await readFile(path.join(process.env.REPOE_DIR, "mods.min.json"), "utf8") : await (await fetch(`${REPOE}/mods.min.json`)).text()));
const norm = (s) => s.replace(/^\+/, "").replace(/\[([^|\]]+\|)?([^\]]+)\]/g, "$2").replace(/\([\d.]+-[\d.]+\)|[\d.]+/g, "#").replace(/^\+/, "").replace(/\s+/g, " ").trim();
const repoeTier = (text, level, side) => repoeMods.find((m) => m.domain === "item" && m.generation_type === side && m.required_level === level && norm(m.text || "") === norm(text));

// chance on one class: weights from `wClass` (same mods, real weights), tiers and item levels from `cls`
function evaluate(t, cls, wClass) {
  const C = W[cls], CW = W[wClass || cls];
  if (!C || !CW) throw new Error(`${t.id}: no Craft of Exile class "${!C ? cls : wClass}"`);
  if (CW.noWeights) throw new Error(`${t.id}: "${wClass || cls}" has no real weights – set weightsFrom to a sister class`);
  const weightOf = (m, lvl) => CW.mods.find((x) => x.t === m.t && x.a === m.a)?.tiers.find((x) => x[0] === lvl)?.[1] ?? 0;
  const mod = C.mods.find((m) => m.t === t.text.replace(/^\+/, ""));
  if (!mod) throw new Error(`${t.id}: "${t.text}" doesn't roll on ${cls}`);
  const wantedAll = mod.tiers.filter(([, , top]) => top >= t.min);
  if (!wantedAll.length) throw new Error(`${t.id}: no tier of "${t.text}" reaches ${t.min}`);
  const below82 = wantedAll.filter(([l]) => l < 82);
  const ilvl = below82.length ? Math.max(...below82.map(([l]) => l)) : wantedAll[0][0];
  const greater = wantedAll.every(([l]) => l >= GREATER_MIN_LEVEL);
  const floor = greater ? GREATER_MIN_LEVEL : 0;
  const sum = (side) => C.mods.filter((m) => !side || m.a === side).reduce((a, m) => a + m.tiers.filter(([l]) => l <= ilvl && l >= floor).reduce((b, [l]) => b + weightOf(m, l), 0), 0);
  const all = sum(), mine = sum(mod.a), other = all - mine;
  const wanted = wantedAll.filter(([l]) => l <= ilvl && l >= floor).map(([l]) => ({ level: l, w: weightOf(mod, l) }));
  const chance = wanted.reduce((a, x) => a + x.w / all + (other / all) * (x.w / mine), 0);
  return {
    side: mod.a, ilvl, orbs: greater ? "greater" : "normal",
    tiers: wanted.map((x) => { const r = repoeTier(t.text, x.level, mod.a); return { name: r?.name || `level ${x.level}`, level: x.level, weight: x.w, range: r ? [r.stats[0].min, r.stats[0].max] : null }; }),
    pool: { prefix: sum("prefix"), suffix: sum("suffix") }, augShare: +(other / all).toFixed(4), chance: +chance.toFixed(4),
  };
}

const out = [];
for (const t of TARGETS) {
  let row;
  if (!t.armour) row = evaluate(t, t.coe, t.weightsFrom);
  else {
    const res = DEF.map((d) => { try { return { d, r: evaluate(t, `${t.coe} (${d})`) }; } catch { return null; } }).filter(Boolean);
    if (res.length < DEF.length) throw new Error(`${t.id}: doesn't roll on every defence type (${res.map((x) => x.d).join(", ")}) – give it a base`);
    const worst = res.reduce((a, b) => (b.r.chance < a.r.chance ? b : a)), best = res.reduce((a, b) => (b.r.chance > a.r.chance ? b : a));
    row = { ...worst.r, ilvl: Math.max(...res.map((x) => x.r.ilvl)), chanceMax: best.r.chance };
  }
  out.push({ id: t.id, base: t.base || null, category: t.category, slot: t.slot, text: t.text, label: t.label, min: t.min, why: t.why, ...(t.weightsFrom ? { weightsFrom: t.weightsFrom } : {}), ...row });
  console.log(`${t.id}: ${t.base || "any " + t.coe} ilvl ${row.ilvl}, ${row.orbs} orbs, ${row.tiers.map((x) => `${x.name} ${x.range?.join("–")} (w ${x.weight})`).join(" / ")}, pool ${row.pool.prefix}p/${row.pool.suffix}s → ${(row.chance * 100).toFixed(2)} %${row.chanceMax ? `–${(row.chanceMax * 100).toFixed(2)} %` : ""} (1 in ${Math.round(1 / row.chance)})`);
}
const file = path.join(ROOT, "data/poe2/transaug-scan.json");
await writeFile(file, JSON.stringify({ generatedAt: new Date().toISOString(), note: "node scripts/gen-transaug2.mjs – see its header", candidates: out }, null, 1) + "\n");
console.log(`→ ${path.relative(ROOT, file)} (${out.length})`);
