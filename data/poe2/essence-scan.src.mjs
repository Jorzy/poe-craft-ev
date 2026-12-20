// PoE 2 essence scan: every sensible "magic base with one good mod + essence" craft per item class,
// priced by trade like the hand-picked ones – the market shows which pay. All deterministic (an essence
// on a magic item makes it rare and adds its guaranteed mod), so no mod weights are needed.
//
// Values from poe2db's 1.0 item-class pages. The essence's mod family must differ from the bought mod.
// Buy minimums are the top one or two tiers. Trade's "Adds # to # Physical Damage" filters the average.
// Searches are by item class (category), not base type; the hand-picked crafts in crafts.src.mjs cover
// specific bases. These are fracture-scan-style entries (scan: true): grouped searches, their own quota.

const T = {
  phys: { text: "#% increased Physical Damage", min: 155, label: "155%+ increased Physical Damage" },
  proj4: { text: "# to Level of all Projectile Skills", min: 4, label: "+4 to Level of all Projectile Skills" },
  spell3: { text: "# to Level of all Spell Skills", min: 3, label: "+3 to Level of all Spell Skills" },
  spell4: { text: "# to Level of all Spell Skills", min: 4, label: "+4 to Level of all Spell Skills" },
  minion3: { text: "# to Level of all Minion Skills", min: 3, label: "+3 to Level of all Minion Skills" },
  minion2: { text: "# to Level of all Minion Skills", min: 2, label: "+2 to Level of all Minion Skills" },
  melee3: { text: "# to Level of all Melee Skills", min: 3, label: "+3 to Level of all Melee Skills" },
  // weapon prefix (RePoE 1.0.0.4): one-hand up to +4, two-hand up to +5, both at ilvl 81
  melee4: { text: "# to Level of all Melee Skills", min: 4, label: "+4 to Level of all Melee Skills" },
  melee5: { text: "# to Level of all Melee Skills", min: 5, label: "+5 to Level of all Melee Skills" },
  projA3: { text: "# to Level of all Projectile Skills", min: 3, label: "+3 to Level of all Projectile Skills" },
  life200: { text: "# to maximum Life", min: 200, label: "+200 or more maximum Life" },
  life140: { text: "# to maximum Life", min: 140, label: "+140 or more maximum Life" },
  life120: { text: "# to maximum Life", min: 120, label: "+120 or more maximum Life" },
  ms30: { text: "#% increased Movement Speed", min: 30, label: "30%+ increased Movement Speed" },
  as14: { text: "#% increased Attack Speed", min: 14, label: "14%+ increased Attack Speed" },
  allres15: { text: "#% to all Elemental Resistances", min: 15, label: "+15% or more to all Elemental Resistances" },
  fire41: { text: "#% to Fire Resistance", min: 41, label: "+41% or more to Fire Resistance" },
  cold41: { text: "#% to Cold Resistance", min: 41, label: "+41% or more to Cold Resistance" },
  light41: { text: "#% to Lightning Resistance", min: 41, label: "+41% or more to Lightning Resistance" },
};

// essence → mod added, per kind of item. family: what it clashes with on the base.
const E = {
  abrasion1: { essence: "Greater Essence of Abrasion", add: { text: "Adds # to # Physical Damage", min: 22 }, label: "Adds (16–24) to (28–42) Physical Damage", family: "flatphys" },
  abrasion2: { essence: "Greater Essence of Abrasion", add: { text: "Adds # to # Physical Damage", min: 28 }, label: "Adds (21–32) to (36–54) Physical Damage", family: "flatphys" },
  // on weapons attack speed is local – trade's "(Local)" stat; the plain text is the global one (gloves)
  hasteMelee: { essence: "Greater Essence of Haste", add: { text: "#% increased Attack Speed (Local)", min: 23 }, label: "(23–25)% increased Attack Speed", family: "as" },
  hasteRanged: { essence: "Greater Essence of Haste", add: { text: "#% increased Attack Speed (Local)", min: 14 }, label: "(14–16)% increased Attack Speed", family: "as" },
  alacrityWand: { essence: "Greater Essence of Alacrity", add: { text: "#% increased Cast Speed", min: 22 }, label: "(22–24)% increased Cast Speed", family: "cast" },
  alacrityStaff: { essence: "Greater Essence of Alacrity", add: { text: "#% increased Cast Speed", min: 34 }, label: "(34–37)% increased Cast Speed", family: "cast" },
  body100: { essence: "Greater Essence of the Body", add: { text: "# to maximum Life", min: 100 }, label: "+(100–119) to maximum Life", family: "life" },
  body120: { essence: "Greater Essence of the Body", add: { text: "# to maximum Life", min: 120 }, label: "+(120–139) to maximum Life", family: "life" },
  body80: { essence: "Essence of the Body", add: { text: "# to maximum Life", min: 80 }, label: "+(80–99) to maximum Life", family: "life" },
  insulation: { essence: "Greater Essence of Insulation", add: { text: "#% to Fire Resistance", min: 31 }, label: "+(31–35)% to Fire Resistance", family: "fire" },
  thawing: { essence: "Greater Essence of Thawing", add: { text: "#% to Cold Resistance", min: 31 }, label: "+(31–35)% to Cold Resistance", family: "cold" },
  grounding: { essence: "Greater Essence of Grounding", add: { text: "#% to Lightning Resistance", min: 31 }, label: "+(31–35)% to Lightning Resistance", family: "light" },
  enhancement: { essence: "Greater Essence of Enhancement", add: { text: "#% increased Armour, Evasion and Energy Shield", min: 68 }, label: "(68–79)% increased Armour, Evasion and Energy Shield", family: "def" },
};
const FAMILY = { phys: "pctphys", proj4: "proj", projA3: "proj", spell3: "spell", spell4: "spell", minion3: "minion", minion2: "minion", melee3: "melee", melee4: "melee", melee5: "melee", life200: "life", life140: "life", life120: "life", ms30: "ms", as14: "as", allres15: "allres", fire41: "fire", cold41: "cold", light41: "light" };
const RES = ["insulation", "thawing", "grounding"];

// [category, label, slot, [buy, essences[]]...]
const PLAN = [
  ["weapon.bow", "Bow", "Weapon", [["phys", ["abrasion1", "hasteRanged"]], ["proj4", ["abrasion1", "hasteRanged"]]]],
  ["weapon.crossbow", "Crossbow", "Weapon", [["phys", ["abrasion2", "hasteRanged"]], ["proj4", ["abrasion2", "hasteRanged"]]]],
  ["weapon.spear", "Spear", "Weapon", [["phys", ["abrasion1", "hasteMelee"]], ["proj4", ["abrasion1", "hasteMelee"]]]],
  ["weapon.warstaff", "Quarterstaff", "Weapon", [["phys", ["abrasion2", "hasteMelee"]]]],
  ["weapon.onemace", "One-Handed Mace", "Weapon", [["phys", ["abrasion1", "hasteMelee"]]]],
  ["weapon.twomace", "Two-Handed Mace", "Weapon", [["phys", ["abrasion2", "hasteMelee"]]]],
  ["weapon.flail", "Flail", "Weapon", [["phys", ["abrasion1", "hasteMelee"]]]],
  // Swords (new in 1.0; Eviscerate/Sandblast are among the most played skills). The +melee base is step 1–3 of a
  // Reddit endgame sword craft (17 Dec 2026, "One sword done, one to go!"): magic +5 melee sword → flat phys essence.
  ["weapon.onesword", "One-Handed Sword", "Weapon", [["phys", ["abrasion1", "hasteMelee"]], ["melee4", ["abrasion1", "hasteMelee"]]]],
  ["weapon.twosword", "Two-Handed Sword", "Weapon", [["phys", ["abrasion2", "hasteMelee"]], ["melee5", ["abrasion2", "hasteMelee"]]]],
  ["weapon.wand", "Wand", "Weapon", [["spell3", ["alacrityWand"]]]],
  ["weapon.staff", "Staff", "Weapon", [["spell4", ["alacrityStaff"]]]],
  ["accessory.amulet", "Amulet", "Amulet", ["spell3", "minion3", "melee3", "projA3"].map((b) => [b, ["body100", ...RES]])],
  ["accessory.ring", "Ring", "Ring", [["allres15", ["body80"]], ["life120", RES]]],
  ["accessory.belt", "Belt", "Belt", [["life140", RES], ["fire41", ["body120"]], ["cold41", ["body120"]], ["light41", ["body120"]]]],
  ["armour.chest", "Body Armour", "Body Armour", [["life200", ["enhancement", ...RES]]]],
  ["armour.helmet", "Helmet", "Helmet", [["minion2", ["body120", ...RES]]]],
  ["armour.gloves", "Gloves", "Gloves", [["as14", ["body100", ...RES]]]],
  ["armour.boots", "Boots", "Boots", [["ms30", ["body100", ...RES]]]],
];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const mod = (m) => ({ text: m.text, min: m.min });

// skip: "category|buyKey|essenceKey" already covered by a hand-picked craft
export function essenceScan(skip = new Set()) {
  const out = [];
  for (const [category, label, slot, pairs] of PLAN) {
    for (const [b, essences] of pairs) {
      for (const k of essences) {
        const buy = T[b], e = E[k];
        if (FAMILY[b] === e.family) continue;
        if (skip.has(`${category}|${b}|${k}`)) continue;
        out.push({
          id: `p2-es-${slug(label)}-${b}-${k}`,
          name: `${label}: ${buy.label} + ${e.essence}`,
          group: "Gear", category: slot, tier: "$$", phases: ["start", "v1", "mid", "late"], scan: true,
          source: "Essence scan (every magic base + essence pair per item class)",
          summary: `Magic ${label.toLowerCase()} with ${buy.label}, ${e.essence} for ${e.label}. Generated by the essence scan – check the listings before you start.`,
          steps: [`Buy a magic ${label.toLowerCase()} with ${buy.label}.`, `${e.essence}: rare with ${e.label} – no chance involved.`, "Optionally exalt the open slots before selling."],
          // the bought mod first: grouped searches vary the first mod (see runGroupSearch in update.mjs)
          sell: { category, rarity: "rare", mods: [mod(buy), mod(e.add)] },
          sellLow: true, // the weakest match of its sell search – see sellLow in crafts.src.mjs
          methods: [{
            id: "ess", name: e.essence,
            base: { trade: { category, rarity: "magic", mods: [mod(buy)] }, note: `Magic ${label.toLowerCase()} with ${buy.label} (trade, 2nd cheapest)` },
            stages: [{ label: `${e.essence} (adds ${e.label})`, cost: [[e.essence, 1]], chance: 1 }],
          }],
        });
      }
    }
  }
  return out;
}
