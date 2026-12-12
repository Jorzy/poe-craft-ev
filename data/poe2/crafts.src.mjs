// PoE 2 crafts. `GAME=poe2 node scripts/build-crafts.mjs` turns this into site/data/poe2/crafts.json.
//
// Same model as data/crafts.src.mjs (sell, methods, base, stages, phases), with these differences:
//   - Prices are in exalted orbs, not chaos: a fixed base price (`base.chaos`) and `fallbackPrices` are
//     exalted here.
//   - Trade stat texts come from https://www.pathofexile.com/api/trade2/data/stats and drop the leading
//     "+" (e.g. "# to maximum Life"). Check them with
//       GAME=poe2 node scripts/build-crafts.mjs --check trade2-stats.json
//   - poe.ninja has no PoE 2 base-type prices, so a base is a `trade` search or a fixed price –
//     never `ninjaBase` / `ninjaCluster`.
//   - No influences, cluster jewels or Harvest.
//
// 1.0 (Conquerors of Wraeclast, 2026-12-11) – first crafts, all deterministic, so no mod weights needed
// (RePoE has no 1.0 data yet): buy a MAGIC base that already has one high-tier mod, then a Lesser/normal/
// Greater essence turns it rare and adds its guaranteed mod (poe2db 1.0 item text: "Upgrades a Magic
// item to a Rare item, adding a guaranteed modifier"). The essence's mod must have a free slot of its
// kind, and the base must not already have that mod family. From the craft notes: "magic base with a
// high tier + essence – look for popular builds where a slightly better tier sells for much more".
// Essence values from poe2db (1.0 class pages); trade's "Adds # to # Physical Damage" filters the
// average of the two numbers.

export const recipes = {};

export const fallbackPrices = {};

const PHYS = { text: "#% increased Physical Damage", min: 155 }; // T2 Tyrannical 155–169 (ilvl 75), T1 170–179 (ilvl 82)

const essence = (o) => ({
  id: o.id, name: o.name, group: "Gear", category: o.category, tier: o.tier || "$$", phases: ["start", "v1", "mid", "late"],
  summary: o.summary,
  steps: [`Buy a magic ${o.baseLabel} with ${o.buyLabel}.`, `${o.essence}: rare with ${o.addLabel} – no chance involved.`, "Optionally exalt the open slots before selling."],
  sell: { ...(o.type ? { type: o.type } : { category: o.tradeCategory }), rarity: "rare", mods: [o.buy, o.add] },
  methods: [{
    id: "ess", name: o.essence,
    base: { trade: { ...(o.type ? { type: o.type } : { category: o.tradeCategory }), rarity: "magic", mods: [o.buy] }, note: `Magic ${o.baseLabel} with ${o.buyLabel} (trade, 2nd cheapest)` },
    stages: [{ label: `${o.essence} (adds ${o.addLabel})`, cost: [[o.essence, 1]], chance: 1 }],
  }],
});

export const crafts = [
  essence({
    id: "p2-razor-qs-phys", name: "Razor Quarterstaff: T2+ % phys + Greater Abrasion", category: "Weapon", type: "Razor Quarterstaff",
    summary: "Phys quarterstaff for Monk / Martial Artist: magic Razor Quarterstaff with 155%+ increased Physical Damage, Greater Essence of Abrasion for flat phys.",
    baseLabel: "Razor Quarterstaff", buyLabel: "155%+ increased Physical Damage", buy: PHYS,
    essence: "Greater Essence of Abrasion", addLabel: "Adds (21–32) to (36–54) Physical Damage", add: { text: "Adds # to # Physical Damage", min: 28 },
  }),
  essence({
    id: "p2-gemini-xbow-phys", name: "Gemini Crossbow: T2+ % phys + Greater Abrasion", category: "Weapon", type: "Gemini Crossbow",
    summary: "Phys crossbow for Mercenary builds: magic Gemini Crossbow with 155%+ increased Physical Damage, Greater Essence of Abrasion for flat phys.",
    baseLabel: "Gemini Crossbow", buyLabel: "155%+ increased Physical Damage", buy: PHYS,
    essence: "Greater Essence of Abrasion", addLabel: "Adds (21–32) to (36–54) Physical Damage", add: { text: "Adds # to # Physical Damage", min: 28 },
  }),
  essence({
    id: "p2-warmonger-bow-phys", name: "Warmonger Bow: T2+ % phys + Greater Abrasion", category: "Weapon", type: "Warmonger Bow",
    summary: "Phys bow for Ranger / Deadeye: magic Warmonger Bow with 155%+ increased Physical Damage, Greater Essence of Abrasion for flat phys.",
    baseLabel: "Warmonger Bow", buyLabel: "155%+ increased Physical Damage", buy: PHYS,
    essence: "Greater Essence of Abrasion", addLabel: "Adds (16–24) to (28–42) Physical Damage", add: { text: "Adds # to # Physical Damage", min: 22 },
  }),
  essence({
    id: "p2-stalking-spear-as", name: "Stalking Spear: T2+ % phys + Greater Haste", category: "Weapon", type: "Stalking Spear",
    summary: "Spear for Huntress: magic Stalking Spear with 155%+ increased Physical Damage, Greater Essence of Haste for 23–25% attack speed.",
    baseLabel: "Stalking Spear", buyLabel: "155%+ increased Physical Damage", buy: PHYS,
    essence: "Greater Essence of Haste", addLabel: "(23–25)% increased Attack Speed", add: { text: "#% increased Attack Speed", min: 23 },
  }),
  essence({
    id: "p2-boots-ms-life", name: "Boots: 30%+ movement speed + Greater Body", category: "Boots", tradeCategory: "armour.boots", tier: "$",
    summary: "Boots every build wants: magic boots with 30%+ movement speed, Greater Essence of the Body for 100–119 life.",
    baseLabel: "boots (any base)", buyLabel: "30%+ increased Movement Speed", buy: { text: "#% increased Movement Speed", min: 30 },
    essence: "Greater Essence of the Body", addLabel: "+(100–119) to maximum Life", add: { text: "# to maximum Life", min: 100 },
  }),
  essence({
    id: "p2-amulet-spell-life", name: "Amulet: +3 Spell Skills + Greater Body", category: "Amulet", tradeCategory: "accessory.amulet",
    summary: "Caster amulet: magic amulet with +3 to Level of all Spell Skills, Greater Essence of the Body for 100–119 life.",
    baseLabel: "amulet", buyLabel: "+3 to Level of all Spell Skills", buy: { text: "# to Level of all Spell Skills", min: 3 },
    essence: "Greater Essence of the Body", addLabel: "+(100–119) to maximum Life", add: { text: "# to maximum Life", min: 100 },
  }),
  essence({
    id: "p2-amulet-minion-life", name: "Amulet: +3 Minion Skills + Greater Body", category: "Amulet", tradeCategory: "accessory.amulet",
    summary: "Minion amulet (Spirit Walker, Djinn builds): magic amulet with +3 to Level of all Minion Skills, Greater Essence of the Body for 100–119 life.",
    baseLabel: "amulet", buyLabel: "+3 to Level of all Minion Skills", buy: { text: "# to Level of all Minion Skills", min: 3 },
    essence: "Greater Essence of the Body", addLabel: "+(100–119) to maximum Life", add: { text: "# to maximum Life", min: 100 },
  }),
];
