// Generates data/poe2/fracture-scan.json: the PoE 2 fracture candidates (crafts.src.mjs → fracture()).
//
// For every item class below and every mod worth having fractured on it, the top tier (T1) that can roll on
// at least one released base of the class (RePoE: the first spawn-weight tag a base has decides), its minimum
// value (two-number mods like "Adds # to # Physical Damage": the average, as trade filters it) and its side
// (prefix/suffix – the buy search wants a free slot on the other side). The bone column is from the old
// desecrate method (1 in 3, broken by 1.0's "4 fracturable mods" rule) and is no longer used. Only single-stat mods and flat damage; hybrids
// (e.g. % phys + accuracy) are left out.
//
// Mods and bases only change with patches:
//   node scripts/gen-fracture2.mjs                 (downloads RePoE PoE 2)
//   REPOE_DIR=path node scripts/gen-fracture2.mjs  (local mods.min.json + base_items.min.json)

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPOE = "https://repoe-fork.github.io/poe2";

// stat key (RePoE stat ids joined with +) → [trade text, short label]
const MODS = {
  "local_physical_damage_+%": ["#% increased Physical Damage", "% phys"],
  "local_minimum_added_physical_damage+local_maximum_added_physical_damage": ["Adds # to # Physical Damage", "flat phys"],
  // weapon attack speed and armour % evasion / % armour are local: trade lists them as "… (Local)", and the plain
  // text is the global stat – those searches found 0 items until 20 Dec 2026 (armour) or the wrong ones (weapons)
  "local_attack_speed_+%": ["#% increased Attack Speed (Local)", "attack speed"],
  "local_critical_strike_chance_+%": ["#% increased Critical Hit Chance (Local)", "crit chance"],
  "local_critical_strike_multiplier_+": ["#% to Critical Damage Bonus", "crit damage"],
  "projectile_skill_gem_level_+": ["# to Level of all Projectile Skills", "+proj levels"],
  "melee_skill_gem_level_+": ["# to Level of all Melee Skills", "+melee levels"],
  "spell_skill_gem_level_+": ["# to Level of all Spell Skills", "+spell levels"],
  "minion_skill_gem_level_+": ["# to Level of all Minion Skills", "+minion levels"],
  "fire_spell_skill_gem_level_+": ["# to Level of all Fire Spell Skills", "+fire spell levels"],
  "cold_spell_skill_gem_level_+": ["# to Level of all Cold Spell Skills", "+cold spell levels"],
  "lightning_spell_skill_gem_level_+": ["# to Level of all Lightning Spell Skills", "+lightning spell levels"],
  "chaos_spell_skill_gem_level_+": ["# to Level of all Chaos Spell Skills", "+chaos spell levels"],
  "physical_spell_skill_gem_level_+": ["# to Level of all Physical Spell Skills", "+physical spell levels"],
  "base_cast_speed_+%": ["#% increased Cast Speed", "cast speed"],
  "wand_mod_all_spell_damage_+%_final": ["#% increased Spell Damage", "% spell damage"],
  "staff_mod_all_spell_damage_+%_final": ["#% increased Spell Damage", "% spell damage"],
  "spell_damage_+%": ["#% increased Spell Damage", "% spell damage"],
  "non_skill_base_all_damage_%_to_gain_as_fire": ["Gain #% of Damage as Extra Fire Damage", "gain as fire"],
  "non_skill_base_all_damage_%_to_gain_as_cold": ["Gain #% of Damage as Extra Cold Damage", "gain as cold"],
  "non_skill_base_all_damage_%_to_gain_as_lightning": ["Gain #% of Damage as Extra Lightning Damage", "gain as lightning"],
  "base_maximum_life": ["# to maximum Life", "life"],
  "maximum_life_+%": ["#% increased maximum Life", "% life"],
  "local_energy_shield_+%": ["#% increased Energy Shield", "% ES"],
  "local_evasion_rating_+%": ["#% increased Evasion Rating (Local)", "% evasion"],
  "local_physical_damage_reduction_rating_+%": ["#% increased Armour (Local)", "% armour"],
  "base_movement_velocity_+%": ["#% increased Movement Speed", "movement speed"],
  "attack_speed_+%": ["#% increased Attack Speed", "attack speed"],
  "base_spirit_from_equipment": ["# to Spirit", "spirit"],
  "base_resist_all_elements_%": ["#% to all Elemental Resistances", "all res"],
};
const ATTACK = ["local_physical_damage_+%", "local_minimum_added_physical_damage+local_maximum_added_physical_damage", "local_attack_speed_+%", "local_critical_strike_chance_+%", "local_critical_strike_multiplier_+", "projectile_skill_gem_level_+", "melee_skill_gem_level_+"];
const CASTER = ["spell_skill_gem_level_+", "fire_spell_skill_gem_level_+", "cold_spell_skill_gem_level_+", "lightning_spell_skill_gem_level_+", "chaos_spell_skill_gem_level_+", "physical_spell_skill_gem_level_+", "base_cast_speed_+%", "wand_mod_all_spell_damage_+%_final", "staff_mod_all_spell_damage_+%_final", "non_skill_base_all_damage_%_to_gain_as_fire", "non_skill_base_all_damage_%_to_gain_as_cold", "non_skill_base_all_damage_%_to_gain_as_lightning"];
const DEF = ["base_maximum_life", "local_energy_shield_+%", "local_evasion_rating_+%", "local_physical_damage_reduction_rating_+%"];

// [RePoE item class, trade category, label, slot, bone, mods]
const CLASSES = [
  ["Bow", "weapon.bow", "Bow", "Weapon", "Preserved Jawbone", ATTACK],
  ["Crossbow", "weapon.crossbow", "Crossbow", "Weapon", "Preserved Jawbone", ATTACK],
  ["Warstaff", "weapon.warstaff", "Quarterstaff", "Weapon", "Preserved Jawbone", ATTACK],
  ["Spear", "weapon.spear", "Spear", "Weapon", "Preserved Jawbone", ATTACK],
  ["One Hand Mace", "weapon.onemace", "One-Handed Mace", "Weapon", "Preserved Jawbone", ATTACK],
  ["Two Hand Mace", "weapon.twomace", "Two-Handed Mace", "Weapon", "Preserved Jawbone", ATTACK],
  ["One Hand Sword", "weapon.onesword", "One-Handed Sword", "Weapon", "Preserved Jawbone", ATTACK],
  ["Two Hand Sword", "weapon.twosword", "Two-Handed Sword", "Weapon", "Preserved Jawbone", ATTACK],
  ["One Hand Axe", "weapon.oneaxe", "One-Handed Axe", "Weapon", "Preserved Jawbone", ATTACK],
  ["Two Hand Axe", "weapon.twoaxe", "Two-Handed Axe", "Weapon", "Preserved Jawbone", ATTACK],
  ["Flail", "weapon.flail", "Flail", "Weapon", "Preserved Jawbone", ATTACK],
  ["Talisman", "weapon.talisman", "Talisman", "Weapon", "Preserved Jawbone", [...ATTACK, "minion_skill_gem_level_+"]],
  ["Dagger", "weapon.dagger", "Dagger", "Weapon", "Preserved Jawbone", ATTACK],
  ["Wand", "weapon.wand", "Wand", "Weapon", "Preserved Jawbone", CASTER],
  ["Staff", "weapon.staff", "Staff", "Weapon", "Preserved Jawbone", CASTER],
  ["Sceptre", "weapon.sceptre", "Sceptre", "Weapon", "Preserved Jawbone", ["base_spirit_from_equipment", "minion_skill_gem_level_+", ...CASTER]],
  ["Body Armour", "armour.chest", "Body Armour", "Body Armour", "Preserved Rib", [...DEF, "base_spirit_from_equipment"]],
  ["Helmet", "armour.helmet", "Helmet", "Helmet", "Preserved Rib", [...DEF, "minion_skill_gem_level_+"]],
  ["Gloves", "armour.gloves", "Gloves", "Gloves", "Preserved Rib", [...DEF, "attack_speed_+%", "melee_skill_gem_level_+"]],
  ["Boots", "armour.boots", "Boots", "Boots", "Preserved Rib", [...DEF, "base_movement_velocity_+%"]],
  ["Shield", "armour.shield", "Shield", "Shield", "Preserved Rib", DEF],
  ["Focus", "armour.focus", "Focus", "Focus", "Preserved Rib", ["local_energy_shield_+%", "spell_skill_gem_level_+", "spell_damage_+%", "base_cast_speed_+%"]],
  ["Amulet", "accessory.amulet", "Amulet", "Amulet", "Preserved Collarbone", ["spell_skill_gem_level_+", "minion_skill_gem_level_+", "melee_skill_gem_level_+", "projectile_skill_gem_level_+", "base_spirit_from_equipment", "base_maximum_life", "maximum_life_+%"]],
  ["Ring", "accessory.ring", "Ring", "Ring", "Preserved Collarbone", ["base_maximum_life", "base_resist_all_elements_%", "attack_speed_+%", "base_cast_speed_+%"]],
  ["Belt", "accessory.belt", "Belt", "Belt", "Preserved Collarbone", ["base_maximum_life"]],
];

async function load(file) {
  if (process.env.REPOE_DIR) return JSON.parse(await readFile(path.join(process.env.REPOE_DIR, file), "utf8"));
  const r = await fetch(`${REPOE}/${file}`, { headers: { "User-Agent": "poe-craft-ev/1.0 (static craft expected-value page)" } });
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return r.json();
}

const mods = await load("mods.min.json");
const bases = await load("base_items.min.json");
// Mods that also come on a hybrid (% phys + accuracy, % armour + life …): trade adds the two up, so a lower tier + a
// hybrid shows as T1. These are searched in the exact T1 range (max); % phys also without accuracy, since every
// % phys hybrid carries it (the owner, 23 Dec 2026).
const HYBRID = ["#% increased Physical Damage", "#% increased Armour (Local)", "#% increased Evasion Rating (Local)", "#% increased Energy Shield", "# to maximum Life"];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const out = [];
for (const [cls, category, label, slot, bone, want] of CLASSES) {
  const tagSets = Object.values(bases).filter((b) => b.item_class === cls && b.release_state === "released").map((b) => new Set(b.tags));
  if (!tagSets.length) { console.log(`${cls}: no released bases – skipped`); continue; }
  const rolls = (m) => tagSets.some((tags) => { for (const w of m.spawn_weights || []) if (tags.has(w.tag)) return w.weight > 0; return false; });
  const top = {};
  for (const m of Object.values(mods)) {
    if (m.domain !== "item" || !["prefix", "suffix"].includes(m.generation_type) || m.is_essence_only) continue;
    const key = (m.stats || []).map((s) => s.id).join("+");
    if (!want.includes(key) || !rolls(m)) continue;
    if (!top[key] || m.required_level > top[key].required_level) top[key] = m;
  }
  for (const key of want) {
    const m = top[key];
    if (!m) continue;
    const [text, short] = MODS[key];
    const min = Math.floor(m.stats.length === 2 ? (m.stats[0].min + m.stats[1].min) / 2 : m.stats[0].min);
    const range = m.stats.map((s) => (s.min === s.max ? `${s.min}` : `${s.min}–${s.max}`)).join(" to ");
    out.push({ id: `${slug(label)}-${slug(short.replace("%", "pct "))}`, label, slot, category, bone, side: m.generation_type, text, min, ...(HYBRID.includes(text) ? { max: Math.floor(m.stats[0].max) } : {}), modLabel: `T1 ${short} (${range}, ilvl ${m.required_level})` });
  }
  console.log(`${cls}: ${want.filter((k) => top[k]).length}/${want.length} mods`);
}
// one mod text per class once (wand/staff spell damage share a text with spell_damage)
const seen = new Set();
const list = out.filter((c) => { const k = `${c.category}|${c.text}`; if (seen.has(k)) return false; seen.add(k); return true; });
await writeFile(path.join(ROOT, "data", "poe2", "fracture-scan.json"), JSON.stringify({ generatedAt: new Date().toISOString(), source: "RePoE PoE 2 (repoe-fork.github.io/poe2)", candidates: list }, null, 1) + "\n");
console.log(`fracture-scan.json: ${list.length} candidates`);
