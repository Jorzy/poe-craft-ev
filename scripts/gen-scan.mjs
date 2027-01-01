// Generates data/scan.json: fracture candidates for the "Fractured Bases" tab, chosen from data
// instead of by hand.
//
// Bases: for every armour slot (helmet, body armour, gloves, boots, shield) and defence type
//   (Ar, Ev, ES, Ar/Ev, Ar/ES, Ev/ES) the top-tier base that poe.ninja prices highest at ilvl 86
//   among bases with at least MIN_LISTINGS listings – i.e. the base crafters actually pay for.
// Mods: the mods worth having fractured on armour, where they can roll on that base (RePoE):
//   life, pure % defence, % defence + stun recovery hybrid, fire/cold/lightning/chaos resistance,
//   spell suppression, movement speed (boots) and the Hollow Fossil abyssal socket.
//   Flat defence only exists as hybrids on armour and is left out.
// Only the top tier (T1) is worth fracturing, so each candidate requires T1.
//
// Mod weights and bases only change with patches, so this runs weekly with compute-odds:
//   node scripts/gen-scan.mjs                 (downloads RePoE + poe.ninja)
//   REPOE_DIR=path node scripts/gen-scan.mjs  (local RePoE files)

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPOE = "https://repoe-fork.github.io";
const NINJA = "https://poe.ninja/poe1/api";
const UA = "poe-craft-ev/1.0 (static craft expected-value page)";
const ILVL = 86;
const MIN_LISTINGS = 100;

const SLOTS = { "Body Armour": "Body Armour", Helmet: "Helmet", Gloves: "Gloves", Boots: "Boots", Shield: "Shield" };
const DEFENCE = { str_armour: "Armour", dex_armour: "Evasion", int_armour: "Energy Shield", str_dex_armour: "Armour/Evasion", str_int_armour: "Armour/ES", dex_int_armour: "Evasion/ES" };
const DEF_PCT_TEXT = {
  "local_physical_damage_reduction_rating_+%": "#% increased Armour (Local)",
  "local_evasion_rating_+%": "#% increased Evasion Rating (Local)",
  "local_energy_shield_+%": "#% increased Energy Shield (Local)",
  "local_armour_and_evasion_+%": "#% increased Armour and Evasion (Local)",
  "local_armour_and_energy_shield_+%": "#% increased Armour and Energy Shield (Local)",
  "local_evasion_and_energy_shield_+%": "#% increased Evasion and Energy Shield (Local)",
};
const STUN = { stat: "base_stun_recovery_+%", text: "#% increased Stun and Block Recovery" };

// kind: how to find the mod group on the base, its trade text and the helper fossil that favours it
const KINDS = [
  { key: "life", label: "Life", type: "IncreasedLife", stat: "base_maximum_life", text: "+# to maximum Life", helper: "Pristine Fossil" },
  { key: "def", label: "% Defence", pure: true, helper: "Dense Fossil" },
  { key: "hybrid", label: "% Defence + Stun Recovery", hybrid: true, helper: "Dense Fossil" },
  { key: "fire", label: "Fire Res", type: "FireResistance", stat: "base_fire_damage_resistance_%", text: "+#% to Fire Resistance", helper: "Scorched Fossil" },
  { key: "cold", label: "Cold Res", type: "ColdResistance", stat: "base_cold_damage_resistance_%", text: "+#% to Cold Resistance", helper: "Frigid Fossil" },
  { key: "light", label: "Lightning Res", type: "LightningResistance", stat: "base_lightning_damage_resistance_%", text: "+#% to Lightning Resistance", helper: "Metallic Fossil" },
  { key: "chaos", label: "Chaos Res", type: "ChaosResistance", stat: "base_chaos_damage_resistance_%", text: "+#% to Chaos Resistance", helper: "Aberrant Fossil" },
  { key: "suppress", label: "Suppress", type: "ChanceToSuppressSpells", stat: "base_spell_suppression_chance_%", text: "+#% chance to Suppress Spell Damage" },
  { key: "ms", label: "Movement Speed", type: "MovementVelocity", stat: "base_movement_velocity_+%", text: "#% increased Movement Speed" },
];

async function load(name) {
  if (process.env.REPOE_DIR) return JSON.parse(await readFile(path.join(process.env.REPOE_DIR, `${name}.json`), "utf8"));
  const r = await fetch(`${REPOE}/${name}.min.json`);
  if (!r.ok) throw new Error(`RePoE ${name}: ${r.status}`);
  return r.json();
}

async function ninjaBases(league) {
  if (process.env.NINJA_BASES) return JSON.parse(await readFile(process.env.NINJA_BASES, "utf8"));
  if (!league) {
    const r = await fetch(`${NINJA}/data/index-state`, { headers: { "User-Agent": UA } });
    league = (await r.json()).economyLeagues?.find((l) => !/standard|hardcore|ruthless|ssf/i.test(l.name))?.name;
  }
  const r = await fetch(`${NINJA}/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=BaseType`, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`poe.ninja BaseType: ${r.status}`);
  return r.json();
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function main({ mods, bases, essences, ninja }) {
  const byName = {};
  for (const b of Object.values(bases)) if (!byName[b.name] && b.release_state !== "unreleased") byName[b.name] = b;

  // 1. pick the base per slot + defence type
  const picks = {};
  for (const l of ninja.lines) {
    if (l.variant || l.levelRequired !== ILVL || (l.listingCount || 0) < MIN_LISTINGS) continue;
    const b = byName[l.baseType || l.name];
    if (!b || !SLOTS[b.item_class] || !b.tags.includes("top_tier_base_item_type")) continue;
    const def = Object.keys(DEFENCE).find((t) => b.tags.includes(t));
    if (!def) continue;
    const k = `${b.item_class}|${def}`;
    const cur = picks[k];
    if (!cur || l.chaosValue > cur.price || (l.chaosValue === cur.price && b.drop_level > cur.b.drop_level)) picks[k] = { b, def, price: l.chaosValue, listings: l.listingCount };
  }

  // 2. mods per base
  const deafening = Object.values(essences).filter((e) => e.name.startsWith("Deafening Essence"));
  const out = [];
  for (const { b, def, price, listings } of Object.values(picks).sort((x, y) => x.b.item_class.localeCompare(y.b.item_class) || x.def.localeCompare(y.def))) {
    const tags = new Set(b.tags);
    const pool = Object.entries(mods).filter(([, m]) => m.domain === "item" && ["prefix", "suffix"].includes(m.generation_type) && !m.is_essence_only &&
      m.required_level <= ILVL && (m.spawn_weights.find((x) => tags.has(x.tag))?.weight || 0) > 0);
    // The lowest item level that can still roll every mod on this base: 85 on gloves and helmets, 86 on
    // boots (35% movement speed), body armour and shields. Nobody pays more for a level above it.
    const need = Math.max(...pool.map(([, m]) => m.required_level));
    for (const k of KINDS) {
      let group = pool.filter(([, m]) => {
        const ids = m.stats.map((s) => s.id);
        if (k.pure) return ids.length === 1 && DEF_PCT_TEXT[ids[0]];
        if (k.hybrid) return ids.length === 2 && ids.some((i) => DEF_PCT_TEXT[i]) && ids.includes(STUN.stat);
        return m.type === k.type;
      });
      if (!group.length) continue;
      const type = group[0][1].type;
      group = group.filter(([, m]) => m.type === type);
      const stat = k.stat || group[0][1].stats.find((s) => DEF_PCT_TEXT[s.id]).id;
      const tiers = group.map(([, m]) => m.stats.find((s) => s.id === stat)).sort((x, y) => y.min - x.min);
      const min = tiers[0].min; // T1 only
      const top = tiers[0];
      const text = k.text || DEF_PCT_TEXT[stat];
      const label = k.pure ? `%${DEFENCE[def]}` : k.hybrid ? `%${DEFENCE[def]} + Stun Recovery` : k.label;
      // an essence that guarantees this mod at a high enough tier
      const ess = deafening.find((e) => { const m = mods[e.mods?.[b.item_class]]; return m && m.type === type && (m.stats.find((s) => s.id === stat)?.min ?? -1) >= min; });
      out.push({
        id: `fs-${slug(b.name)}-${k.key}`, scan: true, slot: SLOTS[b.item_class], defence: DEFENCE[def],
        name: `${b.name} – fractured ${label}`, base: b.name, baseIlvl: [need, ILVL], type: b.name,
        mod: text, min, short: `${label} (${min}–${top.max})`,
        target: { stat, min, type },
        ...(k.hybrid ? { extraMods: [{ text: STUN.text, min: group[0][1].stats.find((s) => s.id === STUN.stat).min }] } : {}),
        ...(ess ? { essence: ess.name } : {}),
        helpers: k.helper ? [[], [k.helper]] : [[]],
        basePrice: price, baseListings: listings,
      });
    }
    // Hollow Fossil abyssal socket (helmets, gloves, boots, body armour)
    if (b.item_class !== "Shield") {
      out.push({
        id: `fs-${slug(b.name)}-abyss`, scan: true, slot: SLOTS[b.item_class], defence: DEFENCE[def],
        name: `${b.name} – fractured Abyssal Socket`, base: b.name, baseIlvl: [need, ILVL], type: b.name,
        mod: "Has # Abyssal Sockets", min: 1, short: "the Abyssal Socket", hollow: true, helpers: [["Hollow Fossil"]],
        basePrice: price, baseListings: listings,
      });
    }
  }
  return { picks: Object.values(picks).map((p) => ({ slot: p.b.item_class, defence: DEFENCE[p.def], base: p.b.name, price: p.price, listings: p.listings })), candidates: out };
}

const [mods, bases, essences, ninja] = await Promise.all([load("mods"), load("base_items"), load("essences"), ninjaBases(process.env.LEAGUE)]);
const res = main({ mods, bases, essences, ninja });
for (const p of res.picks) console.log(`${p.slot.padEnd(12)} ${p.defence.padEnd(15)} ${p.base} (${p.price}c, ${p.listings} listed)`);
await writeFile(path.join(ROOT, "data", "scan.json"), JSON.stringify({ generatedAt: new Date().toISOString(), ...res }, null, 1));
console.log(`data/scan.json: ${res.picks.length} bases, ${res.candidates.length} candidates`);
