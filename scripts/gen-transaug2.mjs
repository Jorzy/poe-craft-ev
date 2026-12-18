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

// One row per target. With `base`: that base type only. Without: the whole item class (trade category, any base) –
// the released bases are grouped by defence type (str/dex/int armour…) and the row uses the worst group's chance;
// if the mod can't roll on every group, the row uses the best group's highest base instead.
// The armour and jewellery targets are the mods the essence rows buy as magic bases (proven demand).
const PHYS = { stat: "local_physical_damage_+%", text: "#% increased Physical Damage", label: "increased phys", min: 110 };
const TARGETS = [
  { id: "greatsword-pct-phys", base: "Greatsword", category: "weapon.twosword", slot: "Weapon", ...PHYS, why: "the most played two-handed sword base" },
  { id: "razor-qs-pct-phys", base: "Razor Quarterstaff", category: "weapon.warstaff", slot: "Weapon", ...PHYS, why: "quarterstaff base the phys essence rows buy" },
  { id: "gemini-xbow-pct-phys", base: "Gemini Crossbow", category: "weapon.crossbow", slot: "Weapon", ...PHYS, why: "crossbow base the phys essence rows buy" },
  { id: "warmonger-bow-pct-phys", base: "Warmonger Bow", category: "weapon.bow", slot: "Weapon", ...PHYS, why: "bow base the phys essence rows buy" },
  { id: "stalking-spear-pct-phys", base: "Stalking Spear", category: "weapon.spear", slot: "Weapon", ...PHYS, why: "spear base the phys essence rows buy" },
  { id: "boots-ms30", cls: "Boots", category: "armour.boots", slot: "Boots", stat: "base_movement_velocity_+%", text: "#% increased Movement Speed", label: "movement speed", min: 30, why: "every build wants it; the boots essence rows buy it" },
  { id: "gloves-as14", cls: "Gloves", category: "armour.gloves", slot: "Gloves", stat: "attack_speed_+%", text: "#% increased Attack Speed", label: "attack speed", min: 14, why: "attack builds; the gloves essence row buys it" },
  { id: "body-life200", cls: "Body Armour", category: "armour.chest", slot: "Body Armour", stat: "base_maximum_life", text: "# to maximum Life", label: "life", min: 200, why: "the body armour essence rows buy it" },
  { id: "helmet-minion2", cls: "Helmet", category: "armour.helmet", slot: "Helmet", stat: "minion_skill_gem_level_+", text: "# to Level of all Minion Skills", label: "minion skill levels", min: 2, why: "minion builds; the helmet essence row buys it" },
  { id: "belt-life140", cls: "Belt", category: "accessory.belt", slot: "Belt", stat: "base_maximum_life", text: "# to maximum Life", label: "life", min: 140, why: "the belt essence rows buy it" },
  { id: "ring-allres15", cls: "Ring", category: "accessory.ring", slot: "Ring", stat: "base_resist_all_elements_%", text: "#% to all Elemental Resistances", label: "all res", min: 15, why: "the ring essence row buys it" },
  { id: "amulet-spell3", cls: "Amulet", category: "accessory.amulet", slot: "Amulet", stat: "spell_skill_gem_level_+", text: "# to Level of all Spell Skills", label: "spell skill levels", min: 3, why: "casters; the amulet essence rows buy it" },
  { id: "amulet-minion3", cls: "Amulet", category: "accessory.amulet", slot: "Amulet", stat: "minion_skill_gem_level_+", text: "# to Level of all Minion Skills", label: "minion skill levels", min: 3, why: "minion builds; the amulet essence rows buy it" },
];

const load = async (f) => JSON.parse(process.env.REPOE_DIR ? await readFile(path.join(process.env.REPOE_DIR, f), "utf8") : await (await fetch(`${REPOE}/${f}`)).text());
const [mods, bases] = await Promise.all([load("mods.min.json"), load("base_items.min.json")]);

const weightFor = (mod, tags) => { for (const s of mod.spawn_weights || []) if (tags.includes(s.tag)) return s.weight; return 0; };
const statKey = (mod) => (mod.stats || []).map((s) => s.id).join("+");
const AFFIX = Object.entries(mods).filter(([, m]) => m.domain === "item" && (m.generation_type === "prefix" || m.generation_type === "suffix") && !m.is_essence_only);

// the chance for one base's tags, or null when the mod can't reach the wanted value there
function evaluate(t, tags) {
  const pool = AFFIX.map(([k, m]) => ({ k, m, w: weightFor(m, tags) })).filter((x) => x.w > 0);
  const tiers = pool.filter((x) => statKey(x.m) === t.stat && (x.m.stats[0].max ?? 0) >= t.min)
    .map((x) => ({ name: x.m.name, level: x.m.required_level, range: [x.m.stats[0].min, x.m.stats[0].max], side: x.m.generation_type, w: x.w }))
    .sort((a, b) => a.level - b.level);
  if (!tiers.length) return null;
  const side = tiers[0].side;
  const below82 = tiers.filter((x) => x.level < 82);
  const ilvl = below82.length ? below82[below82.length - 1].level : tiers[0].level;
  const greater = tiers.every((x) => x.level >= GREATER_MIN_LEVEL);
  const floor = greater ? GREATER_MIN_LEVEL : 0;
  const rollable = pool.filter((x) => x.m.required_level <= ilvl && x.m.required_level >= floor);
  const W = (s) => rollable.filter((x) => x.m.generation_type === s).reduce((a, x) => a + x.w, 0);
  const all = W("prefix") + W("suffix"), mine = W(side), other = all - mine;
  const wanted = tiers.filter((x) => x.level <= ilvl && x.level >= floor);
  const chance = wanted.reduce((a, x) => a + x.w / all + (other / all) * (x.w / mine), 0);
  return { side, ilvl, orbs: greater ? "greater" : "normal", tiers: wanted.map(({ name, level, range }) => ({ name, level, range })),
    pool: { prefix: W("prefix"), suffix: W("suffix") }, augShare: +(other / all).toFixed(4), chance: +chance.toFixed(4) };
}

const released = (b, k) => b.release_state === "released" && !/Demo|Unique/.test(k) && !(b.tags || []).includes("not_for_sale");
const DEF = ["str_dex_int_armour", "str_dex_armour", "str_int_armour", "dex_int_armour", "str_armour", "dex_armour", "int_armour"];
const out = [];
for (const t of TARGETS) {
  let row;
  if (t.base) {
    const base = Object.entries(bases).find(([k, b]) => b.name === t.base && released(b, k))?.[1];
    if (!base) throw new Error(`No base "${t.base}"`);
    const r = evaluate(t, base.tags);
    if (!r) throw new Error(`${t.id}: no tier reaches ${t.min}`);
    row = { ...r, type: t.base };
  } else {
    const groups = new Map();
    for (const [k, b] of Object.entries(bases)) {
      if (b.item_class !== t.cls || !released(b, k)) continue;
      const g = DEF.find((d) => b.tags.includes(d)) || "any";
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(b);
    }
    // armour: only the six usual defence groups with a few bases each (drops odd one-offs such as the Golden bases)
    for (const [g, list] of groups) if (list.length < 3 || (g === "any" && groups.size > 1)) groups.delete(g);
    const res = [...groups].map(([g, list]) => ({ g, list, r: evaluate(t, list.sort((a, b) => b.drop_level - a.drop_level)[0].tags) }));
    const ok = res.filter((x) => x.r);
    if (!ok.length) throw new Error(`${t.id}: no tier reaches ${t.min}`);
    if (ok.length === res.length) {
      const worst = ok.reduce((a, b) => (b.r.chance < a.r.chance ? b : a));
      const best = ok.reduce((a, b) => (b.r.chance > a.r.chance ? b : a));
      row = { ...worst.r, ilvl: Math.max(...ok.map((x) => x.r.ilvl)), chanceMax: best.r.chance, groups: ok.map((x) => x.g) };
    } else {
      const best = ok.reduce((a, b) => (b.r.chance > a.r.chance ? b : a));
      row = { ...best.r, type: best.list[0].name, onlyOn: ok.map((x) => x.g) };
    }
  }
  out.push({ id: t.id, base: row.type || null, category: t.category, slot: t.slot, text: t.text, label: t.label, min: t.min, why: t.why, ...row, type: undefined });
  console.log(`${t.id}: ${row.type || "any " + t.cls} ilvl ${row.ilvl}, ${row.orbs} orbs, ${row.tiers.map((x) => `${x.name} ${x.range.join("–")}`).join(" / ")}, pool ${row.pool.prefix}p/${row.pool.suffix}s → ${(row.chance * 100).toFixed(1)} %${row.chanceMax ? `–${(row.chanceMax * 100).toFixed(1)} %` : ""}${row.onlyOn ? " (only on " + row.onlyOn.join(", ") + ")" : ""}`);
}
const file = path.join(ROOT, "data/poe2/transaug-scan.json");
await writeFile(file, JSON.stringify({ generatedAt: new Date().toISOString(), note: "node scripts/gen-transaug2.mjs – see its header", candidates: out }, null, 1) + "\n");
console.log(`→ ${path.relative(ROOT, file)} (${out.length})`);
