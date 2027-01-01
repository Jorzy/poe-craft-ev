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

import { readFileSync } from "node:fs";

export const recipes = {};

// Incurable Hide until the first run reads poe.ninja's Forgemarks category (0.34 div on 21 Dec 2026)
export const fallbackPrices = { "Incurable Hide": 100 };

const PHYS = { text: "#% increased Physical Damage", min: 155 }; // T2 Tyrannical 155–169 (ilvl 75), T1 170–179 (ilvl 82)

const essence = (o) => ({
  id: o.id, name: o.name, group: "Gear", category: o.category, tier: o.tier || "$$", phases: ["start", "v1", "mid", "late"],
  summary: o.summary,
  steps: [`Buy a magic ${o.baseLabel} with ${o.buyLabel}.`, `${o.essence}: rare with ${o.addLabel} – no chance involved.`, "Optionally exalt the open slots before selling."],
  // finished items sell on their totals, not on single mods (the owner, 28 Dec 2026): weapons are searched on physical DPS
  // = the lowest rolls with 20% quality, from RePoE's base values
  sell: { ...(o.type ? { type: o.type } : { category: o.tradeCategory }), rarity: "rare", ...(o.pdps ? { pdps: o.pdps } : { mods: [o.buy, o.add] }) },
  // priced at the 2nd cheapest listing, not the lower quartile: the sell search matches any base with these two
  // mods, and the listings above the bottom have better bases or more good mods (16 Dec 2026: six body armours
  // listed at 2–200 ex didn't sell overnight; the quartile said ~50–145 ex)
  sellLow: true,
  methods: [{
    id: "ess", name: o.essence,
    base: { trade: { ...(o.type ? { type: o.type } : { category: o.tradeCategory }), rarity: "magic", mods: [o.buy] }, note: `Magic ${o.baseLabel} with ${o.buyLabel} (trade, 2nd cheapest)` },
    stages: [{ label: `${o.essence} (adds ${o.addLabel})`, cost: [[o.essence, 1]], chance: 1 }],
  }],
});

export const crafts = [
  essence({
    id: "p2-razor-qs-phys", name: "Razor Quarterstaff: T2+ % phys + Greater Abrasion", category: "Weapon", type: "Razor Quarterstaff", pdps: 460,
    summary: "Phys quarterstaff for Monk / Martial Artist: magic Razor Quarterstaff with 155%+ increased Physical Damage, Greater Essence of Abrasion for flat phys.",
    baseLabel: "Razor Quarterstaff", buyLabel: "155%+ increased Physical Damage", buy: PHYS,
    essence: "Greater Essence of Abrasion", addLabel: "Adds (21–32) to (36–54) Physical Damage", add: { text: "Adds # to # Physical Damage", min: 28 },
  }),
  essence({
    id: "p2-gemini-xbow-phys", name: "Gemini Crossbow: T2+ % phys + Greater Abrasion", category: "Weapon", type: "Gemini Crossbow", pdps: 480,
    summary: "Phys crossbow for Mercenary builds: magic Gemini Crossbow with 155%+ increased Physical Damage, Greater Essence of Abrasion for flat phys.",
    baseLabel: "Gemini Crossbow", buyLabel: "155%+ increased Physical Damage", buy: PHYS,
    essence: "Greater Essence of Abrasion", addLabel: "Adds (21–32) to (36–54) Physical Damage", add: { text: "Adds # to # Physical Damage", min: 28 },
  }),
  essence({
    id: "p2-warmonger-bow-phys", name: "Warmonger Bow: T2+ % phys + Greater Abrasion", category: "Weapon", type: "Warmonger Bow", pdps: 335,
    summary: "Phys bow for Ranger / Deadeye: magic Warmonger Bow with 155%+ increased Physical Damage, Greater Essence of Abrasion for flat phys.",
    baseLabel: "Warmonger Bow", buyLabel: "155%+ increased Physical Damage", buy: PHYS,
    essence: "Greater Essence of Abrasion", addLabel: "Adds (16–24) to (28–42) Physical Damage", add: { text: "Adds # to # Physical Damage", min: 22 },
  }),
  essence({
    id: "p2-stalking-spear-as", name: "Stalking Spear: T2+ % phys + Greater Haste", category: "Weapon", type: "Stalking Spear", pdps: 365,
    summary: "Spear for Huntress: magic Stalking Spear with 155%+ increased Physical Damage, Greater Essence of Haste for 23–25% attack speed.",
    baseLabel: "Stalking Spear", buyLabel: "155%+ increased Physical Damage", buy: PHYS,
    essence: "Greater Essence of Haste", addLabel: "(23–25)% increased Attack Speed", add: { text: "#% increased Attack Speed (Local)", min: 23 }, // weapon attack speed is local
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
  // More slots (essence values from poe2db 1.0 class pages). Not used: Essence of Sorcery ("#% more Spell
  // Damage" has three trade ids), Enhancement on an ES% base (same mod family), Greater Body on rings.
  essence({
    id: "p2-staff-spell-cast", name: "Staff: +4 Spell Skills + Greater Alacrity", category: "Weapon", tradeCategory: "weapon.staff",
    summary: "Caster staff: magic staff with +4 to Level of all Spell Skills, Greater Essence of Alacrity for 34–37% cast speed.",
    baseLabel: "staff", buyLabel: "+4 to Level of all Spell Skills", buy: { text: "# to Level of all Spell Skills", min: 4 },
    essence: "Greater Essence of Alacrity", addLabel: "(34–37)% increased Cast Speed", add: { text: "#% increased Cast Speed", min: 34 },
  }),
  essence({
    id: "p2-wand-spell-cast", name: "Wand: +3 Spell Skills + Greater Alacrity", category: "Weapon", tradeCategory: "weapon.wand",
    summary: "Caster wand: magic wand with +3 to Level of all Spell Skills, Greater Essence of Alacrity for 22–24% cast speed.",
    baseLabel: "wand", buyLabel: "+3 to Level of all Spell Skills", buy: { text: "# to Level of all Spell Skills", min: 3 },
    essence: "Greater Essence of Alacrity", addLabel: "(22–24)% increased Cast Speed", add: { text: "#% increased Cast Speed", min: 22 },
  }),
  essence({
    id: "p2-body-life-def", name: "Body Armour: 200+ life + Greater Enhancement", category: "Body Armour", tradeCategory: "armour.chest",
    summary: "Body armour: magic body with +200 or more life, Greater Essence of Enhancement for 68–79% increased Armour, Evasion and Energy Shield.",
    baseLabel: "body armour", buyLabel: "+200 or more to maximum Life", buy: { text: "# to maximum Life", min: 200 },
    essence: "Greater Essence of Enhancement", addLabel: "(68–79)% increased Armour, Evasion and Energy Shield", add: { text: "#% increased Armour, Evasion and Energy Shield", min: 68 },
  }),
  essence({
    id: "p2-belt-life-fire", name: "Belt: 140+ life + Greater Insulation", category: "Belt", tradeCategory: "accessory.belt", tier: "$",
    summary: "Belt: magic belt with +140 or more life, Greater Essence of Insulation for 31–35% fire resistance.",
    baseLabel: "belt", buyLabel: "+140 or more to maximum Life", buy: { text: "# to maximum Life", min: 140 },
    essence: "Greater Essence of Insulation", addLabel: "+(31–35)% to Fire Resistance", add: { text: "#% to Fire Resistance", min: 31 },
  }),
  essence({
    id: "p2-ring-allres-life", name: "Ring: 15%+ all res + Essence of the Body", category: "Ring", tradeCategory: "accessory.ring", tier: "$",
    summary: "Ring: magic ring with 15–16% to all Elemental Resistances, Essence of the Body for 80–99 life (Greater Body doesn't go on rings).",
    baseLabel: "ring", buyLabel: "+15% or more to all Elemental Resistances", buy: { text: "#% to all Elemental Resistances", min: 15 },
    essence: "Essence of the Body", addLabel: "+(80–99) to maximum Life", add: { text: "# to maximum Life", min: 80 },
  }),
  essence({
    id: "p2-gloves-as-life", name: "Gloves: T1 attack speed + Greater Body", category: "Gloves", tradeCategory: "armour.gloves", tier: "$",
    summary: "Attack gloves: magic gloves with 14–16% attack speed, Greater Essence of the Body for 100–119 life.",
    baseLabel: "gloves", buyLabel: "14% or more increased Attack Speed", buy: { text: "#% increased Attack Speed", min: 14 },
    essence: "Greater Essence of the Body", addLabel: "+(100–119) to maximum Life", add: { text: "# to maximum Life", min: 100 },
  }),
  essence({
    id: "p2-helmet-minion-life", name: "Helmet: +2 Minion Skills + Greater Body", category: "Helmet", tradeCategory: "armour.helmet", tier: "$",
    summary: "Minion helmet: magic helmet with +2 to Level of all Minion Skills, Greater Essence of the Body for 120–139 life.",
    baseLabel: "helmet", buyLabel: "+2 to Level of all Minion Skills", buy: { text: "# to Level of all Minion Skills", min: 2 },
    essence: "Greater Essence of the Body", addLabel: "+(120–139) to maximum Life", add: { text: "# to maximum Life", min: 120 },
  }),
  ...forge(),
  ...bloodvial(),
  ...bloodCombos(),
  ...thirdPhys(),
  ...voidFlux(),
  ...supportGems(),
  ...amulets(), ...oilAmulets(), ...resinSceptre(), ...crashCourse(), ...exceptionalBases(),
  ...bench(),
  ...combine(),
  ...gems(),
  ...fracture(),
  ...bloodforged(),
  ...transAug(),
];

// ---------------- +2 skill amulets from a low-level base (Sanguar Oil) ----------------
// The owner's best seller besides fractures (28 Dec 2026; the route is from r/Poe2BudgetCraftGuide). Sanguar Oil raises a
// mod one tier at the bench and fractures it, on amulets up to item level 35 (poe2db): +1 levels → +2, the Greater
// Essence's 100–119 life → 120–139, 90–104 mana → 105–124. Item level 33 is where the 38–42 spirit tier starts, so not lower (the owner).
// Priced on what every finished one has (the owner: levels, 120+ life, 34+ spirit; mana for spell). His sold for 23 div
// (+2 melee, 42 spirit, 26% armour, 5% life, 13% crit) and 6 div (+2 projectile, 137 life, 34 spirit, 19% fire).
// Spirit: with the other five mods fractured only one prefix is loose. Craft of Exile weights at level 35: a Chaos Orb gives
// 34+ spirit 3.8%, the Collarbone's three choices 10.8%, so ~14% a round. Hitting it while filling the item isn't counted.
function oilAmulets() {
  const both = ["explicit", "fractured"];
  const row = ([kind, stat, short, min, essence, given]) => {
    const LV = `# to Level of all ${kind} Skills`;
    return {
      id: `p2-oil-amulet-${kind.toLowerCase()}`, name: `Amulet: +2 ${kind}, ${min}+ ${short}, 34+ spirit (Sanguar Oil)`, category: "Amulet", group: "Gear", tier: "$$", phases: ["v1", "mid", "late"],
      needs: [`Magic amulet, +1 ${kind} Skills`, "Item level 33–35"],
      source: "The owner's method (28 Dec 2026); r/Poe2BudgetCraftGuide",
      summary: "The price only counts the levels, spirit and " + short + " that every finished one has. Good extra mods sell for much more: the owner got 23 and 6 div.",
      steps: [
        `Buy a magic amulet with +1 to Level of all ${kind} Skills, item level 33–35.`,
        `${essence} (${given} ${short}).`,
        "Gnawed Collarbone and Exalted Orbs until it is full.",
        "Sanguar Oil on everything except one bad prefix. Spirit already there: oil it too.",
        `Reforging Bench: +1 becomes +2, ${short} becomes ${min}+, and the oiled mods are fractured.`,
        "No spirit yet: Chaos Orb, then Gnawed Collarbone, until 34+ (about 7 rounds).",
      ],
      sell: { category: "accessory.amulet", rarity: "rare", counts: [
        { min: 1, mods: [{ text: LV, min: 2, max: 2, kinds: both }] },
        { min: 1, mods: [{ text: stat, min, kinds: both }] },
        { min: 1, mods: [{ text: "# to Spirit", min: 34, kinds: [...both, "desecrated"] }] },
      ] },
      sellLow: true,
      methods: [{
        id: "oil", name: "Essence, fill, Sanguar Oil",
        base: { trade: { category: "accessory.amulet", rarity: "magic", ilvl: [33, 35], mods: [{ text: LV, min: 1 }] }, note: `Magic amulet, ilvl 33–35, +1 ${kind}` },
        stages: [
          { label: essence, cost: [[essence, 1]], chance: 1 },
          { label: "Fill the last three or four mods", cost: [["Gnawed Collarbone", 2], ["Exalted Orb", 2]], chance: 1, est: true },
          { label: "Sanguar Oil on five mods + Reforging Bench", cost: [["Sanguar Oil", 5]], chance: 1 },
          { label: "Chaos Orb + Gnawed Collarbone until 34+ spirit (~14% a round)", cost: [["Chaos Orb", 1], ["Gnawed Collarbone", 1]], chance: 0.142, est: true },
        ],
      }],
    };
  };
  const LIFE = ["# to maximum Life", "life", 120, "Greater Essence of the Body", "100–119"];
  return [
    row(["Melee", ...LIFE]), row(["Projectile", ...LIFE]), row(["Minion", ...LIFE]),
    // spell builds stack mana / energy shield, so the owner uses the mana essence there
    row(["Spell", "# to maximum Mana", "mana", 105, "Greater Essence of the Mind", "90–104"]),
  ];
}

// The same trick on a sceptre (r/Poe2BudgetCraftGuide, 29 Dec 2026: 200 ex → 100 div, "mostly the +3 Sceptre craft"). RePoE: +2 minion
// levels roll from level 25, +3 from 55; Greater Essence of Command gives 75–89% allies' damage (poe2db), the next tier is 90–104%.
// Sanguar Resin raises a weapon mod a tier, item level 35 or lower (poe2db). The thread calls it Crimson Copper, which doesn't
// exist in 1.0 (the owner, 30 Dec); Crimson Iron is something else: it replaces the mod. Priced on those two mods only; the fill is left out.
function resinSceptre() {
  const both = ["explicit", "fractured"], LV = "# to Level of all Minion Skills";
  return [{
    id: "p2-resin-sceptre", name: "Rattling Sceptre: +3 Minion, 90%+ allies' damage (Sanguar Resin)", category: "Weapon", group: "Gear", tier: "$$", phases: ["v1", "mid", "late"],
    needs: ["Magic Rattling Sceptre, +2 Minion Skills", "Item level 25–35"],
    source: "r/Poe2BudgetCraftGuide (29 Dec 2026)",
    summary: "Only worth it with a base you gambled yourself: the bases on trade cost more than the finished sceptre. The price only counts the two mods every finished one has.",
    steps: [
      "Buy a magic Rattling Sceptre with +2 to Level of all Minion Skills, item level 25–35. Or gamble in act 2 (over 30 tries).",
      "Greater Essence of Command (75–89% increased damage for allies).",
      "Sanguar Resin on both mods, then the Reforging Bench: +3 and 90–104%, fractured.",
      "Fill the rest with Exalted Orbs and a Jawbone; Chaos Orb on what is bad.",
    ],
    sell: { type: "Rattling Sceptre", rarity: "rare", counts: [
      { min: 1, mods: [{ text: LV, min: 3, max: 3, kinds: both }] },
      { min: 1, mods: [{ text: "Allies in your Presence deal #% increased Damage", min: 90, kinds: both }] },
    ] },
    sellLow: true,
    methods: [{
      id: "resin", name: "Essence, Sanguar Resin",
      base: { trade: { type: "Rattling Sceptre", rarity: "magic", ilvl: [25, 35], mods: [{ text: LV, min: 2 }] }, note: "Magic Rattling Sceptre, ilvl 25–35, +2 Minion" },
      stages: [
        { label: "Greater Essence of Command", cost: [["Greater Essence of Command", 1]], chance: 1 },
        { label: "Sanguar Resin on both mods + Reforging Bench", cost: [["Sanguar Resin", 2]], chance: 1 },
        { label: "Fill the item", cost: [["Exalted Orb", 3], ["Gnawed Jawbone", 1]], chance: 1, est: true },
      ],
    }],
  }];
}

// ---------------- Level 21 skill gems ----------------
// Engrave cheap Uncut Skill Gems into the skill, give each 20 % quality and 4 support sockets (Greater Jeweller's Orb), Vaal
// them hoping for +1 level. A level 20 Uncut Skill Gem then raises the base level to 20, and the corruption's +1
// stays: a 21/20 gem. Confirmed in 1.0 by the owner on 16 Dec 2026 (data/poe2/gem-corrupt-log.json). Vaal Orb
// outcomes on gems (Maxroll, 1.0): nothing, +1/-1 level, +1/-1 support socket, -7% to +3% quality. The weights
// aren't published; 25 % per group is the usual figure, so +1 level is ~1/8 without an omen (the owner hit 1 in 20).
// Sockets can't be added after corruption, so every gem you Vaal needs them first: 5 sockets (Perfect Jeweller's
// Orb, ~150 ex each) costs far too much per hit, so this prices 4 sockets. Misses are left out of the sum: most
// are corrupted level 19 gems worth little (a +1 socket miss becomes a 20/5 gem with a level 20 uncut).
// Both uncut gems are on poe.ninja (UncutGems); the sell side is one trade search per skill: level 21, 4+
// sockets, corrupted. Skills: the most played damage skills on poe.ninja builds on 16 Dec 2026, plus a few
// mid-popularity ones from the Reddit guide this idea came from.
function gems() {
  // Gem level 20 requirements (poe2db 1.0 level tables; level 19 is 84 and 80/80 or 147). The gem has to be equipped
  // to level it with an uncut gem (the owner, 16 Dec 2026), so the last step needs character level 90 and these.
  const REQ = { str_dex: "86 Str + 86 Dex", dex: "157 Dex", int: "157 Int" };
  const SKILL_REQ = { Eviscerate: "str_dex", Sandblast: "str_dex", Snipe: "dex", "Ice Shot": "dex", "Frost Bomb": "int", "Lightning Arrow": "dex", Spark: "int", "Ember Fusillade": "int" };
  const REQ19 = { str_dex: "80 Str + 80 Dex", dex: "147 Dex", int: "147 Int" };
  // shown in bold on the row and first in the details (the owner, 23 Dec 2026: the minimum requirements were hard to find)
  const needs = (level, char, attrs) => [`Gem: level ${level}, 20% quality, 4 sockets, corrupted`, `You: character level ${char}, ${attrs}`];
  // The sell search asked for 4+ sockets until 27 Dec 2026. Nearly every level 21 gem for sale has 5 (Lightning Arrow 24 of 26, Eviscerate
  // ~234 of 241), so the 4-socket cost was set against 5-socket prices. Now exactly 4; the 5-socket gems have their own rows.
  const SKILLS = Object.keys(SKILL_REQ);
  const slug = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  // The owner's method (16 Dec 2026): the corruption's +1 stays whatever the base level, so the level 21 gem can start
  // from any cheap uncut gem – the level 20 uncut sets the base to 20 later. Every gem gets 20 % quality and 4 sockets
  // before the Vaal (corrupted gems can't be changed). PRISMS: Gemcutter's Prisms for 20 % – assumed 5 % each (poe2db
  // gives no amount; some sources say 1 %, which would make it 20).
  const PRISMS = 4;
  const prep = (uncut) => [[uncut, 1], ["Gemcutter's Prism", PRISMS], ["Greater Jeweller's Orb", 1], ["Vaal Orb", 1]];
  const STAGE19 = { label: "Level 19 uncut, 20% quality, 4 sockets, Vaal – until +1 level", cost: prep("Uncut Skill Gem (Level 19)"), chance: 0.125, est: true };
  const STAGE_LOW = { label: "Cheap uncut (level 18), 20% quality, 4 sockets, Vaal – until +1 level", cost: prep("Uncut Skill Gem (Level 18)"), chance: 0.125, est: true };
  // The hit on its own: a 19+1 gem plays as a level 20 gem and needs no equipping to make – only engraving the
  // level 19 uncut, which at character level 74 isn't possible (the owner can engrave up to level 17), so likely 84.
  // Sold against every corrupted level 20 gem with 4+ sockets (trade can't tell 19+1 from 20/20 corrupted).
  const hit = SKILLS.map((g) => ({
    id: `p2-gem20c-${slug(g)}`, name: `${g}: 19+1 corrupted gem (plays as level 20)`, group: "Gem", category: "Skill Gem", tier: "$", phases: ["v1", "mid", "late"],
    needs: needs(20, "84 (probably)", REQ19[SKILL_REQ[g]]),
    summary: "Vaal level 19 gems until one gets +1: it plays as level 20 without a level 20 uncut. +1 is ~1 in 8 (assumed).",
    steps: [
      `Engrave a level 19 uncut into ${g}.`,
      "20% quality and a Greater Jeweller's Orb BEFORE the Vaal.",
      "Vaal Orb. Repeat until one gets +1 (~1 in 8).",
      "Sell it, or keep it for a level 21.",
    ],
    sell: { type: g, rarity: "any", corrupted: true, gemLevel: [20, 20], gemSockets: [4, 4], quality: 20 },
    sellLow: true,
    methods: [{ id: "vaal", name: "Vaal level 19 gems", stages: [STAGE19] }],
  }));
  // Reshaping (new in 1.0): The Hooded One turns a skill gem into an uncut gem of the same level for gold. A reshape row
  // (any uncorrupted level 20 skill gem -> Uncut Skill Gem (Level 20)) was removed 17 Dec 2026: the ~1 alch level 20 gems
  // are Runeforged league gems (the owner), trade can't leave them out of one search, the uncut sells for ~586 ex (~2.4 div)
  // and a normal level 20 gem is cut from one, so it rarely lists below that. Level 19: the uncut is only ~17 ex.
  // More sockets (the owner, 27 Dec 2026: "4-6 sockets"). Perfect Jeweller's Orb sets 5 (RePoE 1.0 text), also on a level 20 gem –
  // no luck needed. 5 is the maximum, also when corrupting (the owner, 27 Dec 2026; Mobalytics: "Max 5 sockets").
  // Sockets and +1 both stay when an uncut gem raises the level, so the Vaal step uses cheap level 18 gems.
  const prep5 = [["Uncut Skill Gem (Level 18)", 1], ["Gemcutter's Prism", PRISMS], ["Perfect Jeweller's Orb", 1], ["Vaal Orb", 1]];
  const UNCUT20 = (what) => ({ label: `Level 20 uncut on the ${what} gem`, cost: [["Uncut Skill Gem (Level 20)", 1]], chance: 1 });
  const need = (level, sockets, corrupted, g) => [`Gem: level ${level}, 20% quality, ${sockets} sockets${corrupted ? ", corrupted" : ", not corrupted"}`, `You: character level 90, ${REQ[SKILL_REQ[g]]}`];
  const five = SKILLS.map((g) => ({
    id: `p2-gem20s5-${slug(g)}`, name: `${g}: level 20 gem with 5 sockets`, group: "Gem", category: "Skill Gem", tier: "$$", phases: ["v1", "mid", "late"], scan: true, source: "The owner's idea (27 Dec 2026)",
    needs: need(20, 5, false, g),
    summary: "No luck needed: cut it, add quality and 5 sockets, sell it.",
    steps: [`Cut a level 20 uncut into ${g}.`, "Gemcutter's Prisms to 20% quality.", "Perfect Jeweller's Orb: 5 sockets.", "Sell it uncorrupted."],
    sell: { type: g, rarity: "any", gemLevel: [20, 20], gemSockets: [5, 5], quality: 20 },
    sellLow: true,
    methods: [{ id: "orb", name: "Level 20 uncut + Perfect Jeweller's Orb", stages: [{ label: "Level 20 uncut, 20% quality, Perfect Jeweller's Orb", cost: [["Uncut Skill Gem (Level 20)", 1], ["Gemcutter's Prism", PRISMS], ["Perfect Jeweller's Orb", 1]], chance: 1 }] }],
  }));
  const five21 = SKILLS.map((g) => ({
    id: `p2-gem21s5-${slug(g)}`, name: `${g}: level 21 gem with 5 sockets`, group: "Gem", category: "Skill Gem", tier: "$$$", phases: ["mid", "late"], scan: true, source: "The owner's idea (27 Dec 2026)",
    needs: need(21, 5, true, g),
    summary: "As the level 21 craft, but every gem gets 5 sockets before the Vaal. +1 is ~1 in 8 (assumed).",
    steps: [`Cut cheap uncuts (level 17–18) into ${g}.`, "20% quality and a Perfect Jeweller's Orb on each BEFORE the Vaal.", "Vaal them all; keep the +1 level ones (~1 in 8).", "Equip a +1 gem and use a level 20 uncut on it: level 21."],
    sell: { type: g, rarity: "any", corrupted: true, gemLevel: [21, 21], gemSockets: [5], quality: 20 },
    sellLow: true,
    methods: [{ id: "vaal", name: "Vaal 5-socket gems, then a level 20 uncut", stages: [{ label: "Cheap uncut (level 18), 20% quality, 5 sockets, Vaal – until +1 level", cost: prep5, chance: 0.125, est: true }, UNCUT20("+1")] }],
  }));
  // Cheap ready-made gems for buyers who don't want to do it themselves (the owner, 27 Dec 2026): a level 19 uncut costs ~12 ex, a level 20
  // one ~1,180. The most used skills on poe.ninja builds that day (124,047 characters; main skills: Engage 27 %, Eviscerate 23 %,
  // Sandblast 22 %, Infernal Cry 16 %, Elemental Weakness 15 %, Blazing Vortex 13 %, Frost Bomb 13 %) plus the three bow/spell skills above.
  const POPULAR = ["Engage", "Eviscerate", "Sandblast", "Infernal Cry", "Elemental Weakness", "Blazing Vortex", "Frost Bomb", "Ice Shot", "Lightning Arrow", "Spark"];
  const lazy = [[5, "Perfect Jeweller's Orb"], [4, "Greater Jeweller's Orb"]].flatMap(([n, orb]) => POPULAR.map((g) => ({
    id: `p2-gem19s${n}-${slug(g)}`, name: `${g}: ready-made level 19 gem with ${n} sockets`, group: "Gem", category: "Skill Gem", tier: "$", phases: ["v1", "mid", "late"], source: "The owner's idea (27 Dec 2026)",
    needs: [`Gem: level 19, 20% quality, ${n} sockets, not corrupted`, "You: character level 84 (probably)"],
    summary: "For buyers who don't want to do it themselves. No luck needed – make one at a time.",
    steps: [`Cut a level 19 uncut into ${g}.`, "Gemcutter's Prisms to 20% quality.", `${orb}: ${n} sockets.`, "List it just under the cheapest. Make another when it sells."],
    sell: { type: g, rarity: "any", gemLevel: [19, 19], gemSockets: [n, n], quality: 20 },
    sellLow: true,
    methods: [{ id: "orb", name: `Level 19 uncut + ${orb}`, stages: [{ label: `Level 19 uncut, 20% quality, ${orb}`, cost: [["Uncut Skill Gem (Level 19)", 1], ["Gemcutter's Prism", PRISMS], [orb, 1]], chance: 1 }] }],
  })));
  return [...hit, ...lazy, ...five, ...five21, ...SKILLS.map((g) => ({
    id: `p2-gem21-${slug(g)}`, name: `${g}: level 21 gem with 4 sockets (cheap gem +1 corrupt, then level 20 uncut)`, group: "Gem", category: "Skill Gem", tier: "$$", phases: ["mid", "late"],
    needs: needs(21, 90, REQ[SKILL_REQ[g]]),
    summary: "Vaal cheap gems until one gets +1, then raise it with a level 20 uncut – the +1 stays. +1 is ~1 in 8 (assumed).",
    steps: [
      `Engrave cheap uncuts (level 17–18, under 1 ex) into ${g}.`,
      "20% quality and a Greater Jeweller's Orb on each BEFORE the Vaal.",
      "Vaal them all; keep the +1 ones (~1 in 8).",
      "Equip a +1 gem and use a level 20 uncut on it: level 21.",
    ],
    sell: { type: g, rarity: "any", corrupted: true, gemLevel: [21, 21], gemSockets: [4, 4], quality: 20 },
    sellLow: true,
    methods: [{
      id: "vaal", name: "Vaal cheap gems, then a level 20 uncut",
      stages: [
        STAGE_LOW,
        { label: "Level 20 uncut on the +1 gem", cost: [["Uncut Skill Gem (Level 20)", 1]], chance: 1 },
      ],
    }],
  }))];
}

// ---------------- Fracture: any item with the T1 mod and at most 4 mods, fill to 4, fracture at 1 in 4 ----------------
// 1.0 rule (patch notes, confirmed by the owner 17 Dec 2026): a Fracturing Orb needs a rare with at least 4
// FRACTURABLE mods, and desecrated mods can't be fractured – so the earlier trick (3 mods + an unrevealed desecrated
// mod, 1 in 3) no longer works. Now (the owner): buy any magic or rare item with the wanted mod and at most 4 mods,
// Augmentation / Regal / Exalt up to exactly 4 (only what it needs – the cost counts all three, ~2 ex), then
// Fracturing Orb: the wanted mod is fractured 1 time in 4. More than 4 mods would lower the odds, hence the max.
// A miss fractures another mod, so the next try needs a new base (restart). No mod weights needed (RePoE's PoE 2
// weights are placeholders). T1 values from RePoE.
function fracture() {
  // candidates: scripts/gen-fracture2.mjs → data/poe2/fracture-scan.json (every class × mod worth fracturing, T1
  // from RePoE PoE 2). Searched by item class (trade category), so one class's searches group into a few.
  const { candidates } = JSON.parse(readFileSync(new URL("./fracture-scan.json", import.meta.url), "utf8"));
  // On the "Fractured Bases" tab like PoE 1's (group "Fractured", named "Base – fractured mod" so the tab groups them by
  // slot and mod); weapons are their own slot there (Bow, Crossbow…), as in PoE 1
  const C = candidates.map((c) => [c.id, c.label, c.slot === "Weapon" ? c.label : c.slot, { category: c.category }, { text: c.text, min: c.min, max: c.max, label: c.modLabel }]);
  // % phys: lower tier + hybrid adds up to a T1 number on trade; every % phys hybrid carries accuracy, so leave those
  // out and search the exact T1 range (the owner, 23 Dec 2026). In the finished item's and the base's search.
  // Item level 82+: T1 can't be on a lower one. The run also reads the listings' mods and drops any with accuracy.
  const NO_ACC = { ilvl: [82], notMods: ["explicit", "fractured", "desecrated", "crafted"].flatMap((k) => [`${k}.stat_691932474`, `${k}.stat_803737631`]), notText: "No accuracy (a hybrid would fake the tier)" };
  // One row per base type that the fractured mod sells on, where that is known (scripts/gen-fracture-bases.mjs): item and
  // base are both searched on that type. The rest are searched on the whole class; the page then takes the base type most
  // of the fractured listings have (mainBase in site/app.js).
  const { types } = JSON.parse(readFileSync(new URL("./fracture-bases.json", import.meta.url), "utf8"));
  const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const T = C.flatMap(([id, label, slot, base, m]) => (types[id] ? types[id].map((t) => [`${id}-${slug(t)}`, t, slot, { ...base, type: t }, m, t]) : [[id, label, slot, base, m, null]]));
  return T.map(([id, label, slot, base, m, type]) => {
    const what = type || label.toLowerCase();
    const mod = { text: m.text, min: m.min, ...(m.max != null ? { max: m.max } : {}) };
    // Mods with a hybrid (they have a max): the run reads each listing's mod tiers and only counts a real T1 (genuineTier
    // in update.mjs). Magic-only bases were tried on 23 Dec 2026 – safe, but dearer (the owner).
    const noHybrid = m.text === "#% increased Physical Damage" ? NO_ACC : {};
    return {
      id: `p2-frac-${id}`, name: `${label} – fractured ${m.label}`, group: "Fractured", category: slot, tier: "$$$", phases: ["v1", "mid", "late"], scan: true,
      summary: "Buy one with the mod, fill it to exactly 4 mods, Fracturing Orb: 1 in 4. A miss needs a new base.",
      ...(type ? { needs: [`${type}${noHybrid.ilvl ? `, item level ${noHybrid.ilvl[0]}+` : ""}`, "At most 4 mods, not fractured"] } : {}),
      steps: [
        `Buy a magic or rare ${what} with the mod and at most 4 mods.${type ? "" : " The base type matters: buy one that others sell fractured."}${m.max != null ? " Check that it is one mod, not a lower tier + a hybrid." : ""}`,
        "Fill to exactly 4 (Augmentation / Regal / Exalt). Desecrated mods don't count.",
        "Fracturing Orb. Hit: sell the base. Miss: new base.",
      ],
      sell: { ...base, rarity: "rare", mods: [{ kind: "fractured", ...mod }], ...noHybrid },
      methods: [{
        id: "frac4", name: "Fill to 4 mods, Fracturing Orb (1/4)",
        base: { trade: { ...base, rarity: "nonunique", fractured: false, ...noHybrid, mods: [mod, { id: "pseudo.pseudo_number_of_affix_mods", max: 4 }] }, note: `Magic or rare ${what}, ${m.label}, at most 4 mods` },
        stages: [{ label: "Fill to 4 mods + Fracturing Orb (1 in 4)", cost: [["Orb of Augmentation", 1], ["Regal Orb", 1], ["Exalted Orb", 1], ["Fracturing Orb", 1]], chance: 1 / 4, restart: true }],
      }],
    };
  });
}

// ---------------- Transmute + Augment: sell the magic base ----------------
// The owner's method (18 Dec 2026): a white base of a popular item at the lowest item level that rolls the wanted
// tiers, Greater Orb of Transmutation (+ Greater Augmentation when the first mod went to the other side), and the
// magic item with the wanted mod is sold – buyers finish it with an essence. Targets, tiers, item levels and chances:
// scripts/gen-transaug2.mjs → data/poe2/transaug-scan.json, with Craft of Exile's mod weights (data/poe2/mod-weights.json).
// Two Hand Sword has no known weights (weight 1 everywhere, which gave the owner's 3.42 % per tier), so Two Hand Mace's
// are used: % phys T4/T3/T2 at 200/100/50 against ~1000 for common mods → ~2.3 % for T4–T2. Priced at the lowest wanted tier (the sell search takes
// any magic item with the mod at or above it), so the better tiers (the owner: T4 ~2 div, T2 4+ div) are a bonus.
// Hybrid % phys + accuracy isn't counted (the owner sold a T3 for 4 chaos).
function transAug() {
  const { candidates } = JSON.parse(readFileSync(new URL("./transaug-scan.json", import.meta.url), "utf8"));
  const G = (o) => (o === "greater" ? "Greater " : "");
  return candidates.map((c) => {
    const low = c.tiers[0], high = c.tiers[c.tiers.length - 1];
    const tierText = c.tiers.map((t) => (t.range ? `${t.name} ${t.range[0] === t.range[1] ? t.range[0] : t.range.join("–")}` : t.name)).join(", ");
    const other = c.side === "prefix" ? "suffix" : "prefix";
    const pct = (c.chance * 100).toFixed(1);
    const range = c.chanceMax && c.chanceMax > c.chance + 0.001 ? `${pct}–${(c.chanceMax * 100).toFixed(1)} % (by base type; the lower is used)` : `${pct} %`;
    const where = c.base ? { type: c.base } : { category: c.category };
    const what = c.base || c.slot;
    const whites = c.base ? `${c.base}s` : `${c.slot.toLowerCase()} (any base type)`;
    const want = c.text.startsWith("#%") ? `${c.min}%+ ${c.label}` : c.text.startsWith("# to Level") ? `+${c.min} ${c.label}` : `${c.min}+ ${c.label}`;
    return {
      id: `p2-ta-${c.id}`, name: `${what}: ${G(c.orbs)}Transmute + Augment for ${want} (sell magic)`, group: "Gear", category: c.slot, tier: "$", phases: ["v1", "mid", "late"],
      // scan quota, not the guide one: losing rows then refresh about daily (19 Dec 2026: as guide searches the 13 rows
      // pushed the PoE 2 scan from ~12 h to ~38 h old)
      scan: true,
      summary: `${want} (${tierText}) about ${range} of the time.${c.weightsFrom ? ` Weights borrowed from ${c.weightsFrom}.` : ""}${c.tiers.length > 1 ? ` Priced at the lowest tier; ${high.name} sells for more.` : ""}`,
      steps: [
        `Buy white ${whites}, item level ${c.ilvl}${c.tiers.length > 1 || high.level < 82 ? "–81 (cheapest)" : "+"}.`,
        `${G(c.orbs)}Orb of Transmutation. Hit: done. Another ${c.side}: miss.`,
        `A ${other}: ${G(c.orbs)}Orb of Augmentation – 1 in ${Math.round(c.pool[c.side] / c.tiers.reduce((a, t) => a + t.weight, 0))}.`,
        "Sell the hits magic, so the buyer can use an essence.",
      ],
      sell: { ...where, rarity: "magic", mods: [{ text: c.text, min: c.min }] },
      sellLow: true,
      methods: [{
        id: "ta", name: `${G(c.orbs)}Transmute + ${G(c.orbs)}Augment`,
        base: { trade: { ...where, rarity: "normal", ilvl: [c.ilvl] }, note: `White ${whites}, item level ${c.ilvl}+ (trade, 2nd cheapest)` },
        stages: [{ label: `${G(c.orbs)}Transmute (+ ${G(c.orbs)}Augment about ${Math.round(c.augShare * 100)} % of the time) – ${want} about ${pct} % (1 in ${Math.round(1 / c.chance)})`, cost: [[`${G(c.orbs)}Orb of Transmutation`, 1], [`${G(c.orbs)}Orb of Augmentation`, 1]], chance: c.chance, restart: true, est: true }],
      }],
    };
  });
}

// ---------------- Splinters: a full stack becomes the item ----------------
// From the 1.0 item texts (RePoE 1.0.0.4 base_items): "Combine 300 Splinters to create a Simulacrum." Both sides
// are on poe.ninja, so no trade searches. Breach Splinters make a Revelatory Wombgift, which poe.ninja doesn't
// price yet – add it when it does.
function combine() {
  return [["Simulacrum Splinter", 300, "Simulacrum", "Fragment"]].map(([from, n, to, category]) => ({
    id: `p2-combine-${to.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, name: `${n}× ${from} → ${to}`, group: "Combine", category, tier: "$", phases: ["v1", "mid", "late"],
    summary: `Buy ${n} ${from}s in bulk; a full stack becomes a ${to} (right-click the stack). Both prices from poe.ninja – sell the ${to} in bulk or run it yourself.`,
    steps: [`Buy ${n} ${from} (bulk exchange).`, `Right-click the full stack of ${n}: it becomes a ${to}.`, `Sell the ${to} on the exchange.`],
    sellNinja: to,
    methods: [{ id: "combine", name: `Combine ${n} → 1`, stages: [{ label: `${n}× ${from}`, cost: [[from, n]], chance: 1 }] }],
  }));
}

// ---------------- Reforging Bench: 3 → 1 recipes ----------------
// The 1.0 league bench (poe2db: Reforging_Bench, HideoutConquerorsCraftingBench) upgrades 3 of an item
// to 1 of the next tier. Both sides are on poe.ninja, so these cost no trade searches: `sellNinja` is the
// poe.ninja price of what comes out. Most steps lose money; the page shows when one turns profitable
// (on 12 Dec: 3 Liquid Envy → Liquid Disgust and 3 Liquid Despair → Concentrated Liquid Fear).
function bench() {
  const ESSENCES = ["Abrasion", "Alacrity", "Battle", "Command", "Electricity", "Enhancement", "Flames", "Grounding", "Haste", "Ice", "Insulation", "Opulence", "Ruin", "Seeking", "Sorcery", "Thawing", "the Body", "the Infinite", "the Mind"];
  const RUNES = ["Adept", "Body", "Charging", "Desert", "Glacial", "Inspiration", "Iron", "Mind", "Rebirth", "Resolve", "Robust", "Stone", "Storm", "Tempered", "Vision", "Ward"];
  const LIQUIDS = ["Diluted Liquid Ire", "Diluted Liquid Guilt", "Diluted Liquid Greed", "Liquid Paranoia", "Liquid Envy", "Liquid Disgust", "Liquid Despair", "Concentrated Liquid Fear", "Concentrated Liquid Suffering", "Concentrated Liquid Isolation"];
  const steps = [];
  for (const e of ESSENCES) steps.push(["Essence", `Lesser Essence of ${e}`, `Essence of ${e}`], ["Essence", `Essence of ${e}`, `Greater Essence of ${e}`]);
  for (const r of RUNES) steps.push(["Rune", `Lesser ${r} Rune`, `${r} Rune`], ["Rune", `${r} Rune`, `Greater ${r} Rune`]);
  for (let i = 0; i + 1 < LIQUIDS.length; i++) steps.push(["Delirium", LIQUIDS[i], LIQUIDS[i + 1]]);
  const slug = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  // The bench also reforges 3 essences of one tier into 1 RANDOM essence of that tier (RankedBoost, Dec 2026;
  // the same as in Early Access). Confirmed in 1.0 on 16 Dec 2026 by the owner, 28 Greater reforges so far
  // (data/poe2/bench-reforge-log.json): free, the 3 must be the SAME essence (mixed types are refused), and the result
  // can be the input type. Odds per type unknown – assumed equal; 28 results over 13 types fit that so far; they averaged ~2.3 ex, the equal-odds value without Opulence (not hit yet). Bought inputs also cost gold on the exchange (~470 gold per Greater Battle), which is not counted here. Low volume in the first week is expected: most players are still in the campaign.
  // The page prices it as 3 of the cheapest essence of the tier → the average price of all of them.
  const random = ["Lesser ", "", "Greater ", "Perfect "].map((t) => ({
    id: `p2-bench-random-${(t.trim() || "normal").toLowerCase()}-essence`, name: `3× cheapest ${t}Essence → random ${t}Essence`, group: "Bench", category: "Essence", tier: "$", phases: ["start", "v1", "mid", "late"],
    summary: `Reforging Bench: 3 ${t}Essences become 1 random ${t}Essence. Buy the cheapest type, hope for an expensive one. Confirmed in 1.0: free, the 3 must be the same essence (mixed types are refused), and the result can be the same type. The odds per type are unknown: each type is assumed equally likely. A cheap result can only go back in once you have 3 of it.`,
    steps: [`Buy 3 of the cheapest ${t}Essence – all the same type (the bench refuses mixed types).`, "Reforging Bench: reforge them into 1 random essence of the same tier (free).", "Sell the good results; save cheap ones until you have 3 of a kind and reforge those."],
    sellNinjaAvg: ESSENCES.map((e) => `${t}Essence of ${e}`).filter((n) => !(t === "Lesser " && n === "Lesser Essence of Battle")),
    methods: [{ id: "bench", name: "Reforging Bench: 3 → 1 random", stages: [{ label: `3× cheapest ${t}Essence`, cost: [[`cheapest:${t}Essence`, 3]], chance: 1, est: true }] }],
  }));
  return [...random, ...steps.map(([category, from, to]) => ({
    id: `p2-bench-${slug(to)}`, name: `3× ${from} → ${to}`, group: "Bench", category, tier: "$", phases: ["start", "v1", "mid", "late"],
    summary: `Reforging Bench: 3 ${from} become 1 ${to}. Both prices from poe.ninja.`,
    steps: [`Buy 3 ${from} (bulk).`, `Reforging Bench: combine into ${to}.`, `Sell ${to} in bulk.`],
    sellNinja: to,
    methods: [{ id: "bench", name: "Reforging Bench 3 → 1", stages: [{ label: `3× ${from}`, cost: [[from, 3]], chance: 1 }] }],
  }))];
}

// ---------------- Desecrate + Forgemark (the owner's method, 21 Dec 2026) ----------------
// Buy a rare that already has the slot's key mods and open prefixes. Desecrate a prefix (Preserved Rib + Omen of
// Sinistral Necromancy, best of 3 at the Well of Souls) hoping for armour or life. A miss gets an Incurable Hide
// (poe2db: "Applies a Greater Forgemark in place of a modifier of your choice on an Armour or Belt") – an item can
// only have one desecrated mod, so marking the bad one is also what allows the next desecration. When the prefixes
// are full, a prefix desecration removes a random prefix (poe2db: "If modifiers are full then a random modifier is
// also removed"), so with two marks and one good prefix it hits a mark 2 times in 3 (the owner's "gamble"). Finish:
// Greater Exalted Orb + Omen of Greater Exaltation (2 mods), Incurable Hide on the bad mods, Reforging Bench (each
// mark becomes a random fractured mod – one reforge per item).
// Estimates (est): 15.9 % per desecration to reveal armour or life at tier 3+ (the owner, Craft of Exile – first read
// as 45 %, corrected the same day); only Incurable Hide is used (Undying Hide isn't worth it, the owner); a miss
// costs a Hide; ~2 Hides on the last step. The bench itself seems free (no source gives a cost). Not modelled: the
// slot limit (after two misses the next prefix try is the 2/3 gamble) and how good the reforged mods are.
// Sell target (the owner, 22 Dec 2026 – the result is so random that only a GOOD finished item says anything): body:
// two T2 armour mods (92%+ and 249+ flat), T3+ life (180+), two T3+ elemental resistances (31+ each → 2 res and 62+
// total), T1 armour-to-elemental; boots: 35% MS, a T2 armour mod (80%+ or 128+ flat), T3+ life (100+), the same res,
// T1 armour-to-elemental (38+). At most T2 on everything the base doesn't bring (the owner, 23 Dec 2026: the search
// showed triple-T1 boots – possible, not realistic), so the ranges have a max. MS and armour-to-elemental are the
// base's own mods: normal mods only. Kept to ~12 filters: 16 got "Query is too complex" from GGG.
// Armour mods on armour are the "(Local)" trade stats. Thresholds from data/poe2/mod-weights.json (STR classes): body % armour T2 92+, flat armour T2 249+, life T3 180+,
// "% of Armour also applies to Elemental Damage" T1 44+ (body) / 38+ (boots), resistance 26–30 tier → 28+ as the
// owner wrote; boots movement speed T1 35, life T3 100+, % armour T3 68+, flat armour T3 128+.
function forge() {
  const ELE = (min) => ({ text: "#% of Armour also applies to Elemental Damage", min });
  const RES_OR_STR = ["#% to Fire Resistance", "#% to Cold Resistance", "#% to Lightning Resistance", "# to Strength"].map((text) => ({ text, min: 28 }));
  const BASE_EXTRA = { rarity: "rare", fractured: false, anyOf: RES_OR_STR, notMods: ["pseudo.pseudo_number_of_desecrated_mods"] };
  const OPEN_PREFIX = { id: "pseudo.pseudo_number_of_empty_prefix_mods", text: "# open prefix", min: 1 };
  const stages = [
    { label: "Desecrate a prefix until armour or life T3+ (a miss: Incurable Hide, try again)", cost: [["Preserved Rib", 1], ["Omen of Sinistral Necromancy", 1], ["Incurable Hide", 0.841]], chance: 0.159, est: true },
    { label: "Greater Exalted Orb + Omen of Greater Exaltation (2 more mods)", cost: [["Greater Exalted Orb", 1], ["Omen of Greater Exaltation", 1]], chance: 1 },
    { label: "Incurable Hide on ~2 bad mods + Reforging Bench (random fractured mods)", cost: [["Incurable Hide", 2]], chance: 1, est: true },
  ];
  const steps = (buy) => [
    `Buy ${buy}`,
    "Desecrate a prefix (Preserved Rib + Omen of Sinistral Necromancy). You want armour or life.",
    "Miss: Incurable Hide on it, then desecrate again.",
    "Prefixes full: the next one lands in the suffixes. Hide a bad one the same way.",
    "Good suffixes, two marked prefixes? Another prefix desecration removes a mark 2 times in 3.",
    "Greater Exalted Orb + Omen of Greater Exaltation (2 mods).",
    "Incurable Hide on the bad mods, then the Reforging Bench (once per item).",
  ];
  const row = (o) => ({
    id: o.id, name: o.name, group: "Gear", category: o.category, tier: "$$", phases: ["mid", "late"],
    source: "The owner's method (21 Dec 2026)",
    summary: o.summary,
    steps: steps(o.buy),
    sell: o.sell,
    sellLow: true,
    methods: [{ id: "forge", name: "Desecrate + Forgemark", base: { trade: o.base, note: `${o.baseNote} (trade, 2nd cheapest)` }, stages }],
  });
  const BODY_ARMOUR = { min: 1, mods: [{ text: "#% increased Armour (Local)", min: 92 }, { text: "# to Armour (Local)", min: 249 }] };
  const bodyBase = { category: "armour.chest", ...BASE_EXTRA, counts: [{ ...BODY_ARMOUR, mods: BODY_ARMOUR.mods.map((m) => ({ ...m, kinds: ["explicit"] })) }], mods: [ELE(44), OPEN_PREFIX] };
  const bodyBuy = "a rare body armour: T2+ armour, T1 armour-to-elemental (44%+), 28%+ res or strength, open prefix, no desecrated mod.";
  const RES2 = [{ id: "pseudo.pseudo_count_elemental_resistances", text: "# elemental resistances", min: 2 }, { id: "pseudo.pseudo_total_elemental_resistance", text: "+#% total Elemental Resistance", min: 62, max: 80 }];
  const LIFE = (min, max) => ({ min: 1, mods: [{ text: "# to maximum Life", min, max }] });
  const ARMOUR = (n, pct, flat) => ({ min: n, mods: [{ text: "#% increased Armour (Local)", min: pct[0], max: pct[1] }, { text: "# to Armour (Local)", min: flat[0], max: flat[1] }] });
  const bootsBase = { category: "armour.boots", ...BASE_EXTRA, mods: [{ text: "#% increased Movement Speed", min: 35 }, ELE(38), OPEN_PREFIX] };
  const bootsBuy = "rare boots: 35% movement speed, T1 armour-to-elemental (38%+), 28%+ res or strength, open prefix, no desecrated mod.";
  return [
    row({
      id: "p2-forge-body", name: "Body Armour: desecrate + Forgemark → 2× T2 armour, life, 2 res", category: "Body Armour",
      summary: "Desecrate for armour or life, mark the misses, double exalt, reforge. Very random – priced against a good but realistic result (T2–T3 mods).",
      buy: bodyBuy, base: bodyBase, baseNote: "Rare body: T2+ armour, T1 armour-to-elemental, 28%+ res or str, open prefix",
      sell: { category: "armour.chest", rarity: "rare", mods: [ELE(44), ...RES2], counts: [ARMOUR(2, [92, 100], [249, 277]), LIFE(180, 224)] },
    }),
    row({
      id: "p2-forge-boots", name: "Boots: desecrate + Forgemark → MS, T2 armour, life, 2 res", category: "Boots",
      summary: "Desecrate for armour or life, mark the misses, double exalt, reforge. Very random – priced against a good but realistic result (T2–T3 mods).",
      buy: bootsBuy, base: bootsBase, baseNote: "Rare boots: 35% MS, T1 armour-to-elemental, 28%+ res or str, open prefix",
      sell: { category: "armour.boots", rarity: "rare", mods: [{ text: "#% increased Movement Speed", min: 35 }, ELE(38), ...RES2], counts: [ARMOUR(1, [80, 91], [128, 159]), LIFE(100, 139)] },
    }),
  ];
}

// ---------------- Bloodvial: Bloodforged wands (the owner, 21 Dec 2026) ----------------
// Bloodvial of Komaki (poe2db): "Applies a Bloodmark in place of a suffix modifier of your choice on a Weapon" – magic
// items too. The Reforging Bench turns the mark into a random Bloodforged mod from the weapon's pool, and it is
// FRACTURED; one Bloodmark per item (showgamer.com Bloodmark list, 14 Dec 2026). Wands and staves have 3:
// Physical Spell Hits inflict Bleeding / Trigger Elemental Discharge when you Consume Ignite / Trigger Accelerated
// Growth when you Drench – 1 in 3 if equal, but the owner got 1 hit in 11 on 26 Dec 2026 after a
// feeling of ~1 in 4 before: 1 in 6 is used, a guess between the two until more tries are counted.
// All 10 misses were Physical Spell Hits inflict Bleeding, none Accelerated Growth: weighted, like rings and belts. Bought +levels wands break even at ~1 in 12.
// Sold MAGIC, so the buyer can keep crafting (the owner): +levels prefix + the fractured Bloodforged suffix. They sell
// slowly but they sell (the owner).
// Perfect Orb of Augmentation: minimum modifier level 70 (poe2db). On a wand (Craft of Exile weights, class Wand) that
// leaves, at item level 75–79: 5 × "+4 to Level of all <element> Spell Skills" (250 each), maximum Mana (1000) and
// "% more Spell Damage" (100) = 2350, so +4 fire/cold/lightning is 750/2350 ≈ 32 %. From item level 80 the level-80
// prefixes join (+1650) and it drops to 19 %, so the method buys ilvl 75–79. "+# to Level of all Spell Skills" can't
// come from it (its top tier is level 60).
// The Bloodforged mods are explicit/fractured stats on trade (stat_2083919829 for Elemental Discharge, list of 22 Dec).
function bloodvial() {
  const ED = "Trigger Elemental Discharge when you Consume Ignite";
  // +4 of one element or +3 to all; +3 / +2 aren't good enough (the owner, 26 Dec 2026)
  const LEVELS = { min: 1, mods: [
    { text: "# to Level of all Spell Skills", min: 3, kinds: ["explicit"] },
    ...["Fire", "Cold", "Lightning"].map((e) => ({ text: `# to Level of all ${e} Spell Skills`, min: 4, kinds: ["explicit"] })),
  ] };
  const KOMAKI = { label: "Bloodvial of Komaki + Reforging Bench: Elemental Discharge ~1 in 6", cost: [["Bloodvial of Komaki", 1]], chance: 1 / 6, restart: true, est: true };
  return [{
    id: "p2-blood-wand-ed", name: "Dueling Wand: +levels + Bloodforged Elemental Discharge (magic)", category: "Weapon", group: "Gear", tier: "$$", phases: ["mid", "late"],
    source: "The owner's idea (21 Dec 2026)",
    needs: ["Wand: +4 fire/cold/lightning or +3 all spells"],
    summary: "Bloodvial of Komaki turns a suffix into Elemental Discharge about 1 time in 6 (from the owner's tries). Sold magic; sells slowly.",
    steps: [
      "Buy a magic Dueling Wand with +4 fire/cold/lightning or +3 all spells and a suffix – or an item level 75–79 one with only a suffix, then Perfect Orb of Augmentation until +4 fire/cold/lightning (~32%).",
      "Bloodvial of Komaki on the suffix, then the Reforging Bench.",
      "Hit (~1 in 6): sell it magic. Miss: start over.",
    ],
    sell: { type: "Dueling Wand", rarity: "magic", counts: [{ min: 1, mods: [{ text: ED, kinds: ["fractured"] }] }, LEVELS] },
    sellLow: true,
    methods: [
      {
        id: "buy-levels", name: "Buy +levels, then Komaki",
        base: { trade: { type: "Dueling Wand", rarity: "magic", fractured: false, ilvl: [65], counts: [LEVELS], mods: [{ id: "pseudo.pseudo_number_of_suffix_mods", text: "# suffix", min: 1 }] }, note: "Magic Dueling Wand with +4 fire/cold/lightning or +3 all spells and a suffix (trade, 2nd cheapest)" },
        stages: [KOMAKI],
      },
      {
        id: "perfect-aug", name: "Perfect Augmentation, then Komaki",
        base: { trade: { type: "Dueling Wand", rarity: "magic", fractured: false, ilvl: [75, 79], mods: [{ id: "pseudo.pseudo_number_of_suffix_mods", text: "# suffix", min: 1 }, { id: "pseudo.pseudo_number_of_empty_prefix_mods", text: "# open prefix", min: 1 }] }, note: "Magic Dueling Wand, item level 75–79, a suffix and no prefix (trade, 2nd cheapest)" },
        stages: [
          { label: "Perfect Orb of Augmentation: +4 fire/cold/lightning ~32%", cost: [["Perfect Orb of Augmentation", 1]], chance: 750 / 2350, restart: true },
          KOMAKI,
        ],
      },
    ],
  }];
}

// ---------------- Cut support gems (Reddit, 26 Dec 2026: "100D+/H selling support gems on trade") ----------------
// Cut an uncut support gem into one that few people list and sell it: some buyers don't cut their own. The gems are the 12 dearest
// non-lineage supports on PoE Overlay, 27 Dec 2026 (25th percentile of 10–43 listings): Atmospheric Mana, Fire Exposure and Raging
// Cry ~1 div, the rest 9–21 chaos. The top three rose 12–27× in 2–3 days (from ~15–31 ex), right as the thread came up: asking
// prices, perhaps copycats or a price fix – hence our own 2nd cheapest listing and sales tracking before trusting it.
// Uncut level per gem: the number poe2db shows after the name (read as the uncut level; the page doesn't say so).
function supportGems() {
  const GEMS = [["Atmospheric Mana", 5], ["Fire Exposure", 4], ["Raging Cry", 2], ["Beguiling Shades", 3], ["Ancestral Inferno", 4], ["Ice Bite II", 3],
    ["Stun II", 4], ["Impale", 4], ["Excision", 3], ["Inner Rage", 5], ["Defy II", 5], ["Eternal Flame II", 3]];
  return GEMS.map(([g, n]) => ({
    id: `p2-support-${g.toLowerCase().replace(/ /g, "-")}`, name: `${g}: cut a support gem and sell it`, group: "Gem", category: "Support Gem", tier: "$", phases: ["v1", "mid", "late"], scan: true,
    source: "Reddit (26 Dec 2026), PoE Overlay prices",
    needs: [`Uncut Support Gem (Level ${n})`],
    summary: "Some buyers don't cut their own. Prices jump from day to day – cut a few at a time.",
    steps: ["Check the cheapest listings first.", `Cut an Uncut Support Gem (Level ${n}) into ${g}.`, "List it just under the cheapest. Cut more when it sells."],
    sell: { type: g, rarity: "any" },
    sellLow: true,
    methods: [{ id: "cut", name: "Cut it", stages: [{ label: `Uncut Support Gem (Level ${n})`, cost: [[`Uncut Support Gem (Level ${n})`, 1]], chance: 1 }] }],
  }));
}

// ---------------- Bloodvial on a good staff or one-handed sword (the owner, 27 Dec 2026: "add staff and sword too") ----------------
// The dearest Bloodforged mods in the scan next to the wand (26 Dec 2026, any base): staff Elemental Discharge ~4 div (11 listed),
// one-handed sword Strikes Splash 8–35 div (only 4 listed). Here on a magic item that already has a good prefix. Staves have the
// wand's three mods, so its odds are used (1 in 6, a guess from the owner's wands); swords have three mods and no tests: 1 in 3 if equal.
// Staff levels: the top tiers (+5 element / +4 all spells, level 78), as the owner wants the top tiers on wands.
function bloodCombos() {
  const SUFFIX = { id: "pseudo.pseudo_number_of_suffix_mods", text: "# suffix", min: 1 };
  const row = (o) => ({
    id: o.id, name: o.name, category: "Weapon", group: "Gear", tier: "$$", phases: ["mid", "late"], source: "The owner's idea (27 Dec 2026)",
    needs: [o.needs], summary: o.summary,
    steps: [`Buy a magic ${o.item} with ${o.good} and a suffix, item level 65+.`, "Bloodvial of Komaki on the suffix, then the Reforging Bench.", "Hit: sell it magic. Miss: start over."],
    sell: { category: o.category, rarity: "nonunique", counts: [{ min: 1, mods: [{ text: o.mod, kinds: ["fractured"] }] }, o.prefix], maxMods: 4 },
    sellLow: true,
    methods: [{
      id: "vial", name: "Buy the prefix, then Komaki",
      base: { trade: { category: o.category, rarity: "magic", fractured: false, ilvl: [65], counts: [o.prefix], mods: [SUFFIX] }, note: `Magic ${o.item} with ${o.good} and a suffix (trade, 2nd cheapest)` },
      stages: [{ label: `Bloodvial of Komaki + Reforging Bench: ${o.hit}`, cost: [["Bloodvial of Komaki", 1]], chance: o.chance, restart: true, est: true }],
    }],
  });
  return [
    row({
      id: "p2-blood-staff-ed-levels", name: "Staff: +levels + Bloodforged Elemental Discharge (magic)", item: "staff", category: "weapon.staff",
      good: "+5 fire/cold/lightning or +4 all spells", needs: "Staff: +5 fire/cold/lightning or +4 all spells", mod: "Trigger Elemental Discharge when you Consume Ignite", hit: "Elemental Discharge ~1 in 6", chance: 1 / 6,
      prefix: { min: 1, mods: [{ text: "# to Level of all Spell Skills", min: 4, kinds: ["explicit"] }, ...["Fire", "Cold", "Lightning"].map((e) => ({ text: `# to Level of all ${e} Spell Skills`, min: 5, kinds: ["explicit"] }))] },
      summary: "As the Dueling Wand craft. About 1 in 6, a guess from the owner's wands. Few are listed.",
    }),
    row({
      id: "p2-blood-sword-splash-phys", name: "One-Handed Sword: high % phys + Bloodforged Strikes Splash (magic)", item: "one-handed sword", category: "weapon.onesword",
      good: "110%+ increased phys", needs: "One-handed sword: 110%+ increased phys", mod: "Strikes deal Splash Damage", hit: "Strikes Splash 1 in 3 if equal", chance: 1 / 3,
      prefix: { min: 1, mods: [{ text: "#% increased Physical Damage", min: 110, kinds: ["explicit"] }] },
      summary: "1 in 3 if the three mods are equal – not tested, it may be rarer. Very few are listed, so the price is uncertain.",
    }),
  ];
}

// ---------------- Greatsword: the third phys prefix with a Forgemark (the owner, 27 Dec 2026) ----------------
// Buy 600+ pDPS with % phys + hybrid, no flat phys and one bad or open prefix; a Forgemark on the bad one can become flat phys.
// Forgemarks keep the side (prefix/suffix), only work on rares without a fracture, and an item is reforged once (poe2crafting.com, vhpg.com).
// Bloodmarks only replace suffixes. Sanguine Iron: minimum modifier level 35, Sovereign Iron 50 (same sources).
// Odds, Two Hand Mace weights (greatswords have none on Craft of Exile), two phys prefixes kept: Sanguine flat 2300 of 15680 =
// 14.7 %; Sovereign 1300 of 9980 = 13.0 % and 6.6× dearer, so Sanguine. Crimson Iron (no minimum): any flat 17.7 %, level 46+ only
// 6.5 %, ~1 ex, but it has a maximum item level (64 per playera.com; the owner saw the line in game, 27 Dec 2026) – not for these swords.
// What a flat roll adds with +245 % phys and 20 % quality: +93 (level 46) … +237 (level 75) pDPS, weighted ~125: 600 → ~725.
// Open prefix: Greater Exalted Orb (minimum level 35) + Omen of Sinistral Exaltation has the same 14.7 % for ~20 ex; a miss is a bad
// prefix, so Sanguine is a second try: 27 %. Attack speed on a marked suffix: 1300 of 30550 = 4 % (level 45+ 2.6 %), hence the
// third row's 17 %: one more Sanguine buys little.
// First version (the owner: "around 500 pDPS"): 480+ in, 600+ out. Prices of 27 Dec: 600+ only 1–2 div, a miss ~0.1 div, so every
// row lost ~0.5 div. The owner agreed to try 600+ in, 700+ out (the lowest flat tier Sanguine gives already adds ~93).
// Priced as good result (700+ pDPS) and floor (600+ with a fracture: a miss is still the sword you bought).
// Trade can't tell the hybrid from % phys + accuracy, so "bad prefix" = elemental damage only.
function thirdPhys() {
  const FLAT = ["explicit.stat_1940865751", "desecrated.stat_1940865751"], AS = "explicit.stat_210067635";
  const LEVELS = ["explicit.stat_9187492", "fractured.stat_9187492", "desecrated.stat_9187492", "explicit.stat_3035140377", "fractured.stat_3035140377", "crafted.stat_3035140377"]; // melee and attack skills
  const BAD = { min: 1, mods: ["Adds # to # Fire Damage", "Adds # to # Cold Damage", "Adds # to # Lightning Damage", "#% increased Elemental Damage with Attacks"].map((text) => ({ text, kinds: ["explicit"] })) };
  const OPEN = { id: "pseudo.pseudo_number_of_empty_prefix_mods", text: "# open prefix", min: 1 };
  const base = { type: "Greatsword", rarity: "rare", fractured: false, ilvl: [75], pdps: 600 };
  const row = (o) => ({
    id: o.id, name: o.name, category: "Weapon", group: "Gear", tier: "$$$", phases: ["mid", "late"], source: "The owner's idea (27 Dec 2026)",
    needs: ["600+ physical DPS, no flat phys", ...o.needs], summary: o.summary, steps: o.steps,
    sell: { type: "Greatsword", rarity: "rare", pdps: 700 },
    floor: { type: "Greatsword", rarity: "rare", pdps: 600, fractured: true },
    goodChance: o.p, sellLow: true,
    methods: [{ id: "mark", name: o.method, base: { trade: o.base, note: `${o.note} (trade, 2nd cheapest)` }, stages: o.stages }],
  });
  const ONCE = "Reforging Bench. One try per item: the result is fractured.";
  return [
    row({
      id: "p2-sword-third-phys-open", name: "Greatsword: exalt, then Forgemark for the third phys prefix (open prefix)", p: 0.27, needs: ["An open prefix"],
      summary: "Two tries at flat phys: ~27% to land one, worth ~125 physical DPS on average. The cheapest way in.",
      steps: ["Buy a rare Greatsword with an open prefix.", "Omen of Sinistral Exaltation + Greater Exalted Orb: flat phys ~15%.", "Miss: Sanguine Iron on the new prefix, ~15% again.", ONCE],
      method: "Exalt, then Sanguine Iron on a miss", base: { ...base, mods: [OPEN], notMods: FLAT }, note: "Rare Greatsword, 600+ physical DPS, open prefix, no flat phys",
      stages: [{ label: "Greater Exalted Orb + Omen of Sinistral Exaltation; Sanguine Iron on a miss", cost: [["Greater Exalted Orb", 1], ["Omen of Sinistral Exaltation", 1], ["Sanguine Iron", 0.853]], chance: 1, est: true }],
    }),
    row({
      id: "p2-sword-third-phys-bad", name: "Greatsword: Forgemark a bad prefix for the third phys prefix", p: 0.147, needs: ["One elemental prefix"],
      summary: "~15% to land flat phys, worth ~125 physical DPS on average.",
      steps: ["Buy a rare Greatsword with one elemental prefix.", "Sanguine Iron on that prefix.", ONCE],
      method: "Sanguine Iron on the bad prefix", base: { ...base, counts: [BAD], notMods: FLAT }, note: "Rare Greatsword, 600+ physical DPS, an elemental prefix, no flat phys",
      stages: [{ label: "Sanguine Iron + Reforging Bench", cost: [["Sanguine Iron", 1]], chance: 1, est: true }],
    }),
    row({
      id: "p2-sword-third-phys-speed", name: "Greatsword: Forgemark a bad prefix and a bad suffix (flat phys or attack speed)", p: 0.17, needs: ["One elemental prefix", "No attack speed"],
      summary: "Flat phys ~15%, attack speed ~4%. The second mark adds little for its price.",
      steps: ["Buy a rare Greatsword with one elemental prefix, a bad suffix and no attack speed.", "Sanguine Iron on the prefix and on the bad suffix.", ONCE],
      method: "Two Sanguine Irons", base: { ...base, counts: [BAD], notMods: [...FLAT, AS] }, note: "Rare Greatsword, 600+ physical DPS, an elemental prefix, no flat phys or attack speed",
      stages: [{ label: "2× Sanguine Iron + Reforging Bench", cost: [["Sanguine Iron", 2]], chance: 1, est: true }],
    }),
    // Prices with any two-handed sword (27 Dec): 700+ from 8 div, 3683 listed. The owner needs the Greatsword base, best with
    // melee levels, else levels crafted on. Perfect Essence of Battle: "+3 to Level of all Attack Skills" on two-handed swords, a suffix;
    // The essence adds a suffix, so it only removes a suffix: no Omen of Dextral Crystallisation (~66 ex) needed, open suffix or not
    // (the owner, 27 Dec 2026). A year-old Reddit comment ("What's the point of crystallization omens?") says that only holds with
    // three suffixes. Not tested, so an optional step fills an open suffix first (~1 ex; the prefixes are full, so it can't miss).
    // One crafted mod per item (Mobalytics, ConquestCapped, RankedBoost), and an essence's mod is crafted: a sword whose phys came from
    // an essence can't take this one. The first prices (27 Dec: 11 div in, 26 out) didn't leave those out. The rune Astrid's
    // Creativity allows one more (Mobalytics' caster staff guide; Reddit: the same for Perfect Essence of Battle).
    // It is socket-bound since 1.0, so it stays and costs a Greater Iron Rune (18 % phys, poe2db): ~5 % of the pDPS, so that base needs 735+.
    // Prices 27 Dec: 26 div without a crafted mod (55 listed), 11 with one (483), 26 with +3 levels.
    // Mobalytics: a Perfect Essence can't go on an item with the same kind of mod, so the base has no +levels.
    // Not fractured: a used Forgemark leaves a fracture, and the owner wants to Forgemark the sword himself (27 Dec 2026).
    {
      id: "p2-sword-attack-levels", name: "Greatsword 700+ physical DPS: add +3 Attack Skills with a Perfect Essence", category: "Weapon", group: "Gear", tier: "$$", phases: ["mid", "late"],
      source: "The owner's request (27 Dec 2026), poe2db",
      needs: ["700+ physical DPS (735+ with Astrid's Creativity)", "Three prefixes", "No +levels yet", "Not fractured", "No crafted mod, or Astrid's Creativity", "A suffix you can lose"],
      summary: "Perfect Essence of Battle always gives +3 to Level of all Attack Skills. It removes a suffix, so no omen is needed.",
      steps: ["Buy a rare Greatsword with 700+ physical DPS and no +levels, uncorrupted. Not fractured, so a Forgemark still works on it.", "Perfect Essence of Battle: a random suffix becomes +3 Attack Skills.", "Already a crafted mod? Socket Astrid's Creativity first: it allows one more, but stays in its socket (~5% less physical DPS).", "To be safe: fill an open suffix with an Exalted Orb first (~1 ex)."],
      sell: { type: "Greatsword", rarity: "rare", pdps: 700, counts: [{ min: 1, mods: ["# to Level of all Attack Skills", "# to Level of all Melee Skills"].map((text) => ({ text, min: 3, kinds: ["explicit", "fractured", "desecrated", "crafted"] })) }] },
      sellLow: true,
      methods: [{
        id: "essence", name: "No crafted mod: Perfect Essence of Battle",
        base: { trade: { type: "Greatsword", rarity: "rare", fractured: false, pdps: 700, notMods: [...LEVELS, "pseudo.pseudo_number_of_crafted_mods"], mods: [{ id: "pseudo.pseudo_number_of_prefix_mods", text: "# prefix", min: 3 }] }, note: "Rare Greatsword, 700+ physical DPS, three prefixes, no +levels, no crafted mod, not fractured (trade, 2nd cheapest)" },
        stages: [{ label: "Perfect Essence of Battle", cost: [["Perfect Essence of Battle", 1]], chance: 1 }],
      }, {
        id: "astrid", name: "Has a crafted mod: Astrid's Creativity first",
        base: { trade: { type: "Greatsword", rarity: "rare", fractured: false, pdps: 735, notMods: LEVELS, mods: [{ id: "pseudo.pseudo_number_of_prefix_mods", text: "# prefix", min: 3 }, { id: "pseudo.pseudo_number_of_crafted_mods", text: "# crafted mod", min: 1 }] }, note: "Rare Greatsword, 735+ physical DPS, three prefixes, one crafted mod, no +levels, not fractured (trade, 2nd cheapest)" },
        stages: [{ label: "Astrid's Creativity in a socket, then Perfect Essence of Battle", cost: [["Astrid's Creativity", 1], ["Perfect Essence of Battle", 1]], chance: 1 }],
      }],
    },
  ];
}

// ---------------- Bloodforged scan (the owner, 26 Dec 2026: more crafts like the Dueling Wand one) ----------------
// Every Bloodforged mod per item class, priced as a fractured base: a Bloodvial on any magic/rare item with a suffix,
// then the Reforging Bench. Pools from RePoE 1.0 (domain "conquerors", "of Blood", level 65). Every weight there is 1, but
// that is a placeholder: players' tests (Reddit, read through Google's snippets, 26 Dec 2026) are far from equal.
//   Rings, 45 Rithva: 12 speed in storms, 11 armour break, 3 wind skills, 0 reservation efficiency (so ~19 storm resistance).
//   Belts, close to 50 Sevira: almost all Purity of Fire/Ice; 1 ring bonus, 1 charm slot, 1 Blood Nova.
// Those odds are used below (5th field; 0 seen = 1 in 100, a guess). The other pools have no test: 1 in the pool's size,
// so a dear mod there is probably rarer than shown. Amulets: which vial gives which mod is from RankedBoost (Rithva 6, Sevira 5) –
// poe2crafting.com says the pool only depends on the item (1 in 9). Body armour: 4 mods on all + 1 per pure defence.
// Left out: sceptres (in the data, but players report the bench refuses them) and traps. Reddit (Dec 2026): a runeforged
// item loses a Bloodforged skill, and Sevira on belts is "easy currency" as nearly every outcome sells.
// The base costs ~2 ex (any magic one), so no base search. Misses aren't counted, though many sell too.
function bloodforged() {
  const K = "Bloodvial of Komaki", E = "Bloodvial of Eldra", R = "Bloodvial of Rithva", V = "Bloodvial of Sevira";
  const SPLASH = ["Strikes deal Splash Damage", "Strikes Splash"], ICE = ["Trigger Ice Fragments when you Hit a Frozen enemy", "Ice Fragments"],
    MOON = ["Spend a Power Charge if able when you Hit an enemy to Trigger Moonbeams", "Moonbeams"], STONE = ["Trigger Skittering Stone on Slam", "Skittering Stone"],
    CRATER = ["Spend an Endurance Charge if able when you Slam to Trigger Crater", "Crater"], CHUNKS = ["Trigger Flesh Chunks on kill", "Flesh Chunks"],
    BLADE = ["Trigger Impaling Blade when you Heavy Stun an enemy", "Impaling Blade"], PUSTULE = ["Trigger Toxic Pustule when you Poison an enemy", "Toxic Pustule"];
  const skill = (s) => [`Grants Skill: ${s}`, s];
  const MACE = [SPLASH, ["Impales # time on Hit with Slam Skills", "Slams Impale"], CRATER, STONE];
  const SWORD = [SPLASH, CHUNKS, BLADE];
  const CASTER = [["Physical Spell Hits inflict Bleeding", "Physical Spells Bleed", , 0.8], ["Trigger Elemental Discharge when you Consume Ignite", "Elemental Discharge", , 1 / 6], ["Trigger Accelerated Growth when you Drench an enemy", "Accelerated Growth", , 1 / 30]];
  // [name, slot, trade category, vial, pool size, mods]
  const POOLS = [
    ["Bow", "Bow", "weapon.bow", K, 4, [["#% chance to Poison on Hit with Attacks", "Always Poison", 100], ["#% chance to gain Nature's Archon when your Plants Overgrow", "Nature's Archon"], ["Repeatable Attacks have #% chance to Repeat an additional time", "Attacks Repeat"], PUSTULE]],
    ["Crossbow", "Crossbow", "weapon.crossbow", K, 3, [["#% chance to double Projectiles of Merging Skills", "Merging Projectiles"], ["The final bolt of Crossbow Attacks inflicts Bleeding on Hit", "Final Bolt Bleeds"], ICE]],
    ["Dagger", "Dagger", "weapon.dagger", K, 4, [["Trigger Engulf In Darkness on Hit with Chaos Skills", "Engulf In Darkness"], BLADE, PUSTULE]],
    ["Spear", "Spear", "weapon.spear", K, 4, [["Inflicts Corrupted Blood equal to #% of Physical Hit Damage", "Corrupted Blood"], SPLASH, ICE, MOON]],
    ["Quarterstaff", "Quarterstaff", "weapon.warstaff", K, 6, [["Freeze you inflict can be Consumed # times before being removed", "Freeze Consumed +1"], SPLASH, ICE, MOON, STONE]],
    ["One-Handed Mace", "One-Handed Mace", "weapon.onemace", K, 4, MACE],
    ["Two-Handed Mace", "Two-Handed Mace", "weapon.twomace", K, 4, MACE],
    ["One-Handed Sword", "One-Handed Sword", "weapon.onesword", K, 3, SWORD],
    ["Two-Handed Sword", "Two-Handed Sword", "weapon.twosword", K, 4, [...SWORD, ["Your Sand Disks are Vampiric", "Vampiric Sand Disks"]]],
    ["Talisman", "Talisman", "weapon.talisman", K, 7, [["Lunar Blessing remains active in Bear and Wyvern Forms", "Lunar Blessing"], ["Walking Calamity remains active in Werewolf and Wyvern Forms", "Walking Calamity"], SPLASH, CHUNKS, MOON, CRATER, STONE]],
    ["Wand", "Wand", "weapon.wand", K, 3, CASTER],
    ["Staff", "Staff", "weapon.staff", K, 3, CASTER],
    ["Body Armour", "Body Armour", "armour.chest", E, 5, [skill("Withering Presence"), skill("Heart of Ice"), ["Corrupted Blood cannot be inflicted on you", "No Corrupted Blood"], ["Gain #% of maximum Life as Extra maximum Energy Shield", "Life as Extra ES"], ["#% reduced Armour Break taken", "No Armour Break"], ["#% of Evasion Rating also grants Elemental Damage reduction", "Evasion to Elemental"], ["#% of Elemental Damage taken Recouped as Life", "Elemental Recoup"]]],
    ["Helmet", "Helmet", "armour.helmet", E, 3, [["Shrine Buffs you gain become Vampiric Shrine Buffs", "Vampiric Shrines"], ["Curse Skills have #% increased Skill Effect Duration", "Curse Duration"], ["Skills generate # Glory when you Warcry", "Glory on Warcry"]]],
    ["Gloves", "Gloves", "armour.gloves", E, 4, [["Critical Strikes have Culling Strike", "Crit Culling Strike"], ["Pinned you inflict on Rare or Unique targets can be Consumed # time before being removed", "Pin Consumed +1"], ["Inflict Haunted for # second on Blinding an enemy", "Haunted on Blind"], ["#% increased Blind Effect", "Blind Effect"]]],
    ["Boots", "Boots", "armour.boots", E, 3, [["Immune to Chill", "Chill Immune"], ["Cannot be Frozen", "Freeze Immune"], skill("Decompose")]],
    ["Ring", "Ring", "accessory.ring", R, 5, [["# to Level of all Wind Skill Gems", "+1 Wind Skills", , 3 / 45], ["Enemies in your Storms have #% to all Elemental Resistances", "Storm Resistance", , 19 / 45], ["#% increased Skill Speed while in Storm Skills you use yourself", "Speed in Storms", , 12 / 45], ["Break #% of Armour on Heavy Stunning an Enemy", "Armour Break on Stun", , 11 / 45], ["#% increased Reservation Efficiency of Skills", "Reservation Efficiency", , 1 / 100]]],
    ["Amulet", "Amulet", "accessory.amulet", R, 6, [skill("Unleash"), skill("Impurity"), skill("Spellslinger"), skill("Sigil of Power"), ["# to Level of all Warcry Skill Gems", "+2–3 Warcry Skills"], ["Warcries inflict Blind", "Warcry Blind"]]],
    ["Amulet", "Amulet", "accessory.amulet", V, 5, [["Gain # Darkness on Hit with Chaos Skills", "Darkness on Hit"], ["Opening Blows Leech #% of Physical Attack Damage as Life", "Opening Blow Leech"], ["Skills which can be boosted by Elemental Ground Surfaces can\nalso be Boosted by Blood Ground", "Blood Ground Boost"]]],
    ["Belt", "Belt", "accessory.belt", V, 8, [["# Charm Slot (Global)", "+1 Charm Slot", , 1 / 50], ["#% increased bonuses gained from left Equipped Ring", "Left Ring Bonus", , 1 / 100], ["#% increased bonuses gained from right Equipped Ring", "Right Ring Bonus", , 1 / 100], ["Trigger Blood Nova when you use a Life Flask", "Blood Nova", , 1 / 50], ...["Fire", "Ice", "Lightning"].map((x) => [...skill(`Purity of ${x}`), , 0.3])]],
    // the eighth belt mod: one of 14 Legacies , each its own trade filter; any of them guessed at 1 in 50
    ["Belt", "Belt", "accessory.belt", V, 50 * 14, ["Amethyst", "Basalt", "Bismuth", "Diamond", "Gold", "Granite", "Jade", "Quicksilver", "Ruby", "Sapphire", "Silver", "Stibnite", "Sulphur", "Topaz"].map((x) => [`Legacy of ${x}`, `Legacy of ${x}`, , 1 / 700])],
  ];
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return POOLS.flatMap(([label, category, cat, vial, n, mods]) => mods.map(([text, name, min, p]) => ({
    id: `p2-blood-${slug(label)}-${slug(name)}`, name: `${label} – fractured ${name} (Bloodforged)`, group: "Fractured", category, tier: "$$", phases: ["v1", "mid", "late"], scan: true,
    summary: `${vial}, then the bench: ${p ? `about 1 in ${+(1 / p).toFixed(1)} (${p < 0.02 ? "a guess: none or one in a player's ~50 tries" : vial === K ? "from the owner's wands" : "from a player's ~50 tries"})` : `1 in ${n} if all are equal – not tested, the good ones may be rarer`}. Misses aren't counted.`,
    steps: [
      `Any magic ${label.toLowerCase()}, item level 65+, with a suffix. A good prefix makes it sell for more.`,
      `${vial} on the suffix, then the Reforging Bench.`,
      "Sell it magic. Don't runeforge it: that can remove a Bloodforged skill.",
    ],
    sell: { category: cat, rarity: "nonunique", mods: [{ kind: "fractured", text, ...(min != null ? { min } : {}) }] },
    methods: [{
      id: "vial", name: `${vial} (${p ? "~" : ""}1 in ${p ? +(1 / p).toFixed(1) : n})`,
      base: { chaos: 2, note: `Any magic ${label.toLowerCase()}, item level 65+, with a suffix` },
      stages: [{ label: `${vial} + Reforging Bench`, cost: [[vial, 1]], chance: p ?? 1 / n, restart: true, est: true }],
    }],
  })));
}

// ---------------- Void Flux: elemental → chaos resistance (the owner, 26 Dec 2026) ----------------
// "Transforms a random Fire, Cold or Lightning Resistance modifier on an item to an equivalent Chaos resistance modifier"
// (RePoE 1.0). One random modifier since 1.0 (poe2wiki), so the bases have two high ones and either gives the same result.
// Tiers (poe2wiki): T1 (41–45) → T1 chaos (24–27), T2 (36–40) → T2 (20–23); T4–T3 go up one tier: the owner's gloves, 31% lightning
// from an essence (T3), became T2 chaos in game – so T3 (31%+) is enough here, only T1 gives more. Not known: fractured and corrupted ones, or an item that already has
// chaos resistance – left out of the base searches. Reddit (before 1.0): a desecrated elemental + chaos hybrid became T1
// chaos at any item level; not checked in 1.0. The same slot, life and resistances before and after, so the price gap is
// what the chaos resistance adds; it has to beat the flux (~36 ex).
function voidFlux() {
  // explicit only: with every kind the searches pass 11 filters ("Query is too complex")
  const res = (min) => ["Fire", "Cold", "Lightning"].map((e) => ({ text: `#% to ${e} Resistance`, min, kinds: ["explicit"] }));
  // First prices (26 Dec 2026, two resistances, 2nd cheapest, flux 36 ex): ring 15 → 45 ex, boots 15 → 45, belt 15 → 30: the
  // flux eats the gap. Amulets, gloves, helmets and body armours were 1–5 ex on both sides and were dropped. The chaos
  // version is ~3× dearer, so better items may pay: three high resistances, and faster boots.
  const LIFE = "# to maximum Life", MS = "#% increased Movement Speed";
  // [name, slot, category, other mods, elemental resistances before]
  const SLOTS = [
    ["Ring", "Ring", "accessory.ring", [[LIFE, 80]], 2], ["Belt", "Belt", "accessory.belt", [[LIFE, 100]], 2], ["Boots", "Boots", "armour.boots", [[MS, 30], [LIFE, 100]], 2],
    ["Ring, three resistances", "Ring", "accessory.ring", [[LIFE, 80]], 3], ["Belt, three resistances", "Belt", "accessory.belt", [[LIFE, 100]], 3],
    ["Boots, three resistances", "Boots", "armour.boots", [[MS, 30], [LIFE, 100]], 3], ["Boots, 35% speed", "Boots", "armour.boots", [[MS, 35], [LIFE, 120]], 2],
  ];
  return SLOTS.map(([name, slot, category, core, n]) => {
    const N = n === 3 ? "three" : "two";
    const mods = core.map(([text, min]) => ({ text, min }));
    const coreTxt = core.map(([t, m]) => (t.startsWith("#%") ? `${m}%+ movement speed` : `${m}+ life`)).join(", ");
    return {
      id: `p2-flux-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, name: `${name}: Void Flux elemental → chaos resistance`, category: slot, group: "Gear", tier: "$", phases: ["v1", "mid", "late"], scan: true,
      source: "The owner's idea (26 Dec 2026); tiers from poe2wiki",
      needs: [`${n === 3 ? "Fire, cold and lightning" : "Two of fire/cold/lightning"} resistance at 31%+, ${coreTxt}`],
      summary: "Void Flux turns one random elemental resistance into chaos resistance: 31–40% becomes 20–23%, 41%+ becomes 24–27%.",
      steps: [
        `Buy ${slot === "Boots" ? "rare" : "a rare"} ${slot.toLowerCase()} with ${N} elemental resistances at 31%+ and no chaos resistance.`,
        "Void Flux: one of them becomes 20–27% chaos resistance.",
        "Sell it. Better other mods make the gap bigger.",
      ],
      sell: { category, rarity: "rare", mods: [...mods, { text: "#% to Chaos Resistance", min: 20 }], counts: [{ min: n - 1, mods: res(31) }] },
      sellLow: true,
      methods: [{
        id: "flux", name: `Buy ${N} high resistances, Void Flux`,
        base: { trade: { category, rarity: "rare", fractured: false, mods, counts: [{ min: n, mods: res(31) }], notMods: ["explicit.stat_2923486259"], notText: "No chaos resistance yet" }, note: `Rare ${slot.toLowerCase()}, ${coreTxt}, ${N} elemental resistances at 31%+` },
        stages: [{ label: "Void Flux", cost: [["Void Flux", 1]], chance: 1 }],
      }],
    };
  });
}

// ---------------- +4 skill amulet with spirit (the owner's endgame craft, 21 Dec 2026) ----------------
// Fractured +3 to Level of all Spell (or Melee) Skills → Essence of the Breach (poe2db: "Removes a random modifier and
// augments a Rare item with a new guaranteed Fractured Crafted modifier", jewellery "+20% to Maximum Quality") →
// Chaos Orb for spirit → resistance catalysts + Greater Exalted Orb with Dextral / Greater / Catalysing Exaltation omens
// (2 suffixes, resistances favoured) → Preserved Collarbone on the last prefix → Sibilant (spell) or Reaver (melee)
// Catalysts to 34 %+ quality: quality rounds DOWN, so +3 × 1.34 = 4.02 → +4 (Mobalytics "+4 Spells and Spirit" guide,
// 18 Dec 2026). +2 can't become +3 (needs 50 %, the cap is 40 %). Projectile has no matching catalyst.
// Chaos odds from Craft of Exile weights (class Amulet, ilvl 82, without the +levels group already on it): T3+ spirit
// (38+) 1400 of 173650 = 1 in 124; T2+ would be 1 in 193 (the guide's "~200 Chaos Orbs" agrees).
// Estimates (est): catalysts give 1–2 % each at this item level, so ~30 to fill 40 % and ~26 for 34 % (after the
// Catalysing omen consumed the first quality); two Annulments down to one removable mod before the essence; the
// exalt and desecration outcomes are taken as they come (the owner: "hope it hits something fun").
// One row per base (the owner, 23 Dec 2026: "Finished item" showed any amulet), and a cheaper +2 row to compare with:
// the same craft without Essence of the Breach and the level catalysts (+2 can't reach +3), fractured or bought
// fractured – the owner didn't want the Sanguar Oil route (item level 35 or lower) there; that one is only on the
// General page. No annuls: Chaos swaps one of the three loose mods at a time, then the double exalt fills the item.
function amulets() {
  const BASES = ["Solar Amulet", "Gold Amulet", "Stellar Amulet"]; // spirit / rarity / all attributes implicit
  const slug = (t) => t.split(" ")[0].toLowerCase();
  // Priced against a good result (the owner, 25 Dec 2026), at the odds of getting one; a miss sells for the floor
  // (`floor`: levels + spirit only). Good: 60%+ total elemental resistance and a good prefix. Odds from the Craft of
  // Exile weights (class Amulet, Greater Exalted Orb = level 35+): two suffixes give 60%+ 5.5–8% of the time, ~24% when
  // the catalysts make cold/all resistance 5× as likely (poe2wiki: 5× at 20% quality; 40% isn't documented). +4: × ~28%
  // for 100+ life or 5%+ life among the Collarbone's 3 choices → ~1 in 15. +2: the essence always gives the prefix, but
  // a leftover suffix often leaves only one open → ~1 in 20.
  const SPIRIT = { min: 1, mods: [{ text: "# to Spirit", min: 38, kinds: ["explicit", "desecrated"] }] };
  const RES = [{ id: "pseudo.pseudo_total_elemental_resistance", text: "+#% total Elemental Resistance", min: 60 }];
  const LIFE_PCT = { text: "#% increased maximum Life", min: 5, kinds: ["explicit", "desecrated"] };
  const DEFENCES = { text: "#% increased Global Armour, Evasion and Energy Shield", min: 20, kinds: ["explicit", "crafted"] };
  // +4 leaves global defences out: no essence there, and with them (11 filters) GGG answered "Query is too complex"
  // on every try, 25–26 Dec 2026; 9 filters pass.
  const kinds = [["Spell", "Sibilant Catalyst", "caster"], ["Melee", "Reaver Catalyst", "attack"]];
  const plus4 = ([kind, catalyst, tag], t) => {
    const LV = `# to Level of all ${kind} Skills`;
    const after = [
      { label: "Annul to one removable mod (~2), then Essence of the Breach (+20% max quality)", cost: [["Orb of Annulment", 2], ["Essence of the Breach", 1]], chance: 1, est: true },
      { label: "Chaos Orb until T3+ spirit (38+)", cost: [["Chaos Orb", 1]], chance: 1400 / 173650 },
      { label: "~30 resistance catalysts + Greater Exalted Orb with 3 omens (2 suffixes)", cost: [["Tul's Catalyst", 30], ["Greater Exalted Orb", 1], ["Omen of Dextral Exaltation", 1], ["Omen of Greater Exaltation", 1], ["Omen of Catalysing Exaltation", 1]], chance: 1, est: true },
      { label: "Preserved Collarbone on the last prefix", cost: [["Preserved Collarbone", 1]], chance: 1 },
      { label: `~26 ${catalyst}s to 34%: +3 becomes +4`, cost: [[catalyst, 26]], chance: 1, est: true },
    ];
    return {
      id: `p2-amulet4-${kind.toLowerCase()}-${slug(t)}`, name: `${t}: +4 ${kind} with spirit`, category: "Amulet", group: "Gear", tier: "$$$", phases: ["late"],
      source: "The owner's endgame craft; Mobalytics +4 Spells and Spirit guide",
      summary: `Fractured +3, 40% max quality from Essence of the Breach, then ${catalyst}s: at 34% the +3 shows as +4. Good result about 1 in 15; the rest sell for the floor.`,
      steps: [
        `${t}, item level 82 (75+ works) with +3 ${kind}: fill to exactly 4 mods and Fracturing Orb (1 in 4), or buy it fractured.`,
        "Annul to one removable mod, then Essence of the Breach.",
        "Chaos Orb until T3+ spirit (1 in 124; T2+ 1 in 193).",
        "Resistance catalysts to 40%, then Greater Exalted Orb with Omens of Dextral, Greater and Catalysing Exaltation.",
        "Desecrate the last prefix (Preserved Collarbone).",
        `${catalyst}s to 34%+ ${tag} quality.`,
      ],
      sell: { type: t, rarity: "rare", mods: RES, counts: [{ min: 1, mods: [{ text: LV, min: 4, kinds: ["explicit", "fractured"] }] }, SPIRIT, { min: 1, mods: [{ text: "# to maximum Life", min: 100, kinds: ["explicit", "desecrated"] }, LIFE_PCT] }] },
      floor: { type: t, rarity: "rare", counts: [{ min: 1, mods: [{ text: LV, min: 4, kinds: ["explicit", "fractured"] }] }, { min: 1, mods: [{ text: "# to Spirit", min: 38 }] }] },
      goodChance: 1 / 15,
      sellLow: true,
      methods: [
        {
          id: "fracture", name: "Fracture the +3 yourself",
          base: { trade: { type: t, rarity: "rare", fractured: false, ilvl: [75], mods: [{ text: LV, min: 3 }], maxMods: 4 }, note: `Rare ${t}, ilvl 75+, +3 ${kind}, at most 4 mods` },
          stages: [{ label: "Fill to 4 mods + Fracturing Orb (1 in 4)", cost: [["Exalted Orb", 1], ["Fracturing Orb", 1]], chance: 0.25, restart: true }, ...after],
        },
        {
          id: "buy-fractured", name: "Buy a fractured +3",
          base: { trade: { type: t, rarity: "rare", ilvl: [75], counts: [{ min: 1, mods: [{ text: LV, min: 3, kinds: ["fractured"] }] }] }, note: `Rare ${t}, ilvl 75+, fractured +3 ${kind}` },
          stages: after,
        },
      ],
    };
  };
  const plus2 = ([kind], t) => {
    const LV = `# to Level of all ${kind} Skills`;
    const after = [
      { label: "Chaos Orb until T3+ spirit (38+)", cost: [["Chaos Orb", 1]], chance: 1400 / 173650 },
      { label: "Perfect Essence of Enhancement + Omen of Dextral Crystallisation (20–30% global defences)", cost: [["Perfect Essence of Enhancement", 1], ["Omen of Dextral Crystallisation", 1]], chance: 1, est: true },
      { label: "Greater Exalted Orb + Omens of Dextral and Greater Exaltation (suffixes)", cost: [["Greater Exalted Orb", 1], ["Omen of Dextral Exaltation", 1], ["Omen of Greater Exaltation", 1]], chance: 1 },
    ];
    return {
      id: `p2-amulet2-${kind.toLowerCase()}-${slug(t)}`, name: `${t}: +2 ${kind} with spirit (cheaper)`, category: "Amulet", group: "Gear", tier: "$$", phases: ["v1", "mid", "late"],
      source: "The owner's +4 craft, cheaper version",
      summary: "Like the +4 row but from a fractured +2, without Breach and catalysts (+2 can't reach +3). Good result about 1 in 20; the rest sell for the floor.",
      steps: [
        `${t}, item level 60+, with +2 ${kind}: fill to exactly 4 mods and Fracturing Orb (1 in 4), or buy it fractured.`,
        "Chaos Orb until T3+ spirit (1 in 124).",
        // EssenceGlobalDefences1 is a prefix (RePoE), like spirit; the omen makes the essence take a suffix (poe2db).
        // The owner did it without the omen (23 Dec 2026).
        "Perfect Essence of Enhancement (20–30% global defences) with Omen of Dextral Crystallisation, so it removes a suffix and never the spirit. Needs an open prefix and a loose suffix.",
        "Greater Exalted Orb with Omens of Dextral and Greater Exaltation: hope for resistances.",
      ],
      sell: { type: t, rarity: "rare", mods: RES, counts: [{ min: 1, mods: [{ text: LV, min: 2, max: 2, kinds: ["explicit", "fractured"] }] }, SPIRIT, { min: 1, mods: [LIFE_PCT, DEFENCES] }] },
      floor: { type: t, rarity: "rare", counts: [{ min: 1, mods: [{ text: LV, min: 2, max: 2, kinds: ["explicit", "fractured"] }] }, { min: 1, mods: [{ text: "# to Spirit", min: 38 }] }] },
      goodChance: 1 / 20,
      sellLow: true,
      methods: [
        {
          id: "fracture", name: "Fracture the +2 yourself",
          base: { trade: { type: t, rarity: "nonunique", fractured: false, ilvl: [60], mods: [{ text: LV, min: 2, max: 2 }], maxMods: 4 }, note: `${t}, ilvl 60+, +2 ${kind}, at most 4 mods` },
          stages: [{ label: "Fill to 4 mods + Fracturing Orb (1 in 4)", cost: [["Exalted Orb", 1], ["Fracturing Orb", 1]], chance: 0.25, restart: true }, ...after],
        },
        {
          id: "buy-fractured", name: "Buy a fractured +2",
          base: { trade: { type: t, rarity: "rare", ilvl: [60], counts: [{ min: 1, mods: [{ text: LV, min: 2, max: 2, kinds: ["fractured"] }] }] }, note: `Rare ${t}, ilvl 60+, fractured +2 ${kind}` },
          stages: after,
        },
      ],
    };
  };
  return kinds.flatMap((k) => BASES.flatMap((t) => [plus4(k, t), plus2(k, t)]));
}

// ---------------- Magic base → essence → fill: rings, ES helmets, evasion and armour bodies ----------------
// Reddit, "Crafting crash course with targets, steps and notes. Literally." (pasted by the owner, 28 Dec 2026). Item texts
// checked on poe2db: Greater Essence of Opulence adds a rarity SUFFIX (15–18%); Catalysing Exaltation "will consume all
// Catalyst Quality to increase the chance of the corresponding type of Modifier"; Auric Gold = Incurable Hide for amulets
// and rings; Ancient Rib = minimum modifier level 40.
// Odds: 60 000 simulated items per craft with the Craft of Exile weights (Greater Exalted Orb = level 35+, matching mods
// 5× as likely at 20% catalyst quality – poe2wiki, so the ring is an estimate; ~15 catalysts for 20%). Assumed: a marked
// mod comes back on the same side. The Preserved Rib is used instead of the thread's Ancient Rib + Echoes (~4 div an item).
// Three price levels (28 Dec): one "good" search with low demands was priced at the 2nd cheapest of 1,125 rings (1 div)
// though the 20th already cost 4 div, and buyers pay for totals (the thread: 450+ ES). So: good (`sell`), decent (`mid`)
// and the rest (`floor`), each with its own search and the chance to reach it – all from scripts/sim-crashcourse.mjs.
// One base type per row, the best of its kind: the same mods on a weak base are worth little.
// Exceptional bases: one more augment socket than usual (body 3, helmet 2). The owner, 31 Dec 2026: no fracturing himself any more,
// bought fractures are fine, 60–80 div at most on one item. Odds from scripts/sim-exceptional.mjs (20% quality, a Greater Iron Rune
// in every socket). The rage helmets are the thread he sent the same day: nobody has weights for Vorana's Carnage mods, so the
// chance is the author's own count (4 of 18 with 8+ Rage and armour applied to elemental damage).
function exceptionalBases() {
  const RES = { id: "pseudo.pseudo_total_elemental_resistance", text: "+#% total Elemental Resistance", min: 60 };
  const ES_PCT = "#% increased Energy Shield";
  const row = (o) => ({ group: "Gear", tier: "$$$", phases: ["mid", "late"], ...o });
  const robe = (es, spirit, res = true) => ({
    category: "armour.chest", rarity: "rare", runeSockets: 3, es, ...(res ? { mods: [RES] } : {}),
    ...(spirit ? { counts: [{ min: 1, mods: [{ text: "# to Spirit", min: 40, kinds: ["explicit", "desecrated", "fractured"] }] }] } : {}),
  });
  const tiara = (es) => ({ category: "armour.helmet", rarity: "rare", runeSockets: 2, es, mods: [RES] });
  const fractured = (type, min, sockets) => ({ type, rarity: "rare", ilvl: [80], runeSockets: sockets, counts: [{ min: 1, mods: [{ text: ES_PCT, min, kinds: ["fractured"] }] }] });
  const ECHOES = { label: "Ancient Rib + Omen of Abyssal Echoes in the last prefix", cost: [["Ancient Rib", 1], ["Omen of Abyssal Echoes", 1]], chance: 1 };
  const finish = (sockets) => ({ label: `20% quality and ${sockets} Greater Iron Runes`, cost: [["Armourer's Scrap", 4], ["Greater Iron Rune", sockets]], chance: 1, est: true });
  const OPEN = { id: "pseudo.pseudo_number_of_empty_prefix_mods", text: "# open prefix", min: 1 }, DESECRATED = "pseudo.pseudo_number_of_desecrated_mods";
  // Searched on the two prefixes, not on total energy shield: nobody lists a finished 750+ robe or 450+ tiara with an open prefix
  // (0 found, 31 Dec), and an unfinished one shows less because the runes and quality are missing.
  const nearly = (type, pct, flat, sockets) => ({ type, rarity: "rare", runeSockets: sockets, mods: [{ text: ES_PCT, min: pct }, { text: "# to maximum Energy Shield (Local)", min: flat }, RES, OPEN], notMods: [DESECRATED] });
  const RIB = { label: "Ancient Rib + Omens of Abyssal Echoes and Sinistral Necromancy", cost: [["Ancient Rib", 1], ["Omen of Abyssal Echoes", 1], ["Omen of Sinistral Necromancy", 1]], chance: 1 };
  const source = "The owner's idea (31 Dec 2026)";
  return [
    row({
      id: "p2-exc-robe-fractured", name: "Vile Robe with 3 sockets: 750+ energy shield, 40+ spirit (bought fracture)", category: "Body Armour", source,
      needs: ["Vile Robe with 3 sockets, item level 80+", "T1 % energy shield (101%+), already fractured"],
      summary: "No fracturing yourself. 750+ with spirit about 6 in 10, 750+ without it 3 in 10. About 54 Greater Chaos Orbs and 10 Annulments per robe, so keep money for twice that.",
      steps: [
        "Buy the robe with 101%+ energy shield fractured. Annul until one other mod is left.",
        "Greater Chaos Orb until that mod is flat energy shield 70+ or 40+ spirit. Fill the suffixes: Greater Exalted Orb + Omen of Dextral Exaltation.",
        "Greater Chaos Orb until the resistances are 60%+, with the last prefix empty. Good prefix gone: annul to one mod again.",
        "Ancient Rib + Omen of Abyssal Echoes: take what is missing, spirit or energy shield.",
        "20% quality and three Greater Iron Runes.",
      ],
      sell: robe(750, true), mid: robe(750), floor: robe(600, false, false), goodChance: 0.58, midChance: 0.29,
      methods: [{
        id: "chaos", name: "Buy the fracture, then Greater Chaos",
        base: { trade: fractured("Vile Robe", 101, 3), note: "Vile Robe, ilvl 80+, 3 sockets, fractured 101%+ energy shield" },
        stages: [{ label: "Greater Chaos until the rest is good (~54), annulled to one loose mod first and when the prefix is lost (~9.5)", cost: [["Greater Chaos Orb", 1], ["Orb of Annulment", 0.176], ["Greater Exalted Orb", 0.176], ["Omen of Dextral Exaltation", 0.176]], chance: 1 / 54, est: true }, ECHOES, finish(3)],
      }],
    }),
    // First prices (31 Dec): 3-socket robes with 750+ energy shield cost 1–2 div without spirit and 33–49 with it, so the cheapest way is
    // to buy one with an open prefix. From a white base (23 div) it lost ~24 div a robe: dropped.
    row({
      id: "p2-exc-robe-rib", name: "Vile Robe with 3 sockets and both energy shield prefixes: add 40+ spirit", category: "Body Armour", source,
      needs: ["Vile Robe with 3 sockets, 101%+ and 70+ flat energy shield, 60%+ resistances", "One open prefix, no desecrated mod"],
      summary: "Buy it nearly finished, one step left. Spirit about 1 in 2. A miss is worth about what the robe cost.",
      steps: [
        "Buy the robe. Check that a prefix is open and that no mod is desecrated.",
        "Omens of Sinistral Necromancy and Abyssal Echoes active, then an Ancient Rib.",
        "Well of Souls: take 40+ spirit. Not there: reroll once.",
        "20% quality and three Greater Iron Runes: 750+ energy shield.",
      ],
      sell: robe(750, true), floor: robe(750), goodChance: 0.55,
      methods: [{
        id: "rib", name: "Buy it with an open prefix, then desecrate",
        base: { trade: nearly("Vile Robe", 101, 70, 3), note: "Vile Robe, 3 sockets, 101%+ and 70+ flat energy shield, 60%+ resistances, open prefix, not desecrated" },
        stages: [RIB, finish(3)],
      }],
    }),
    row({
      id: "p2-exc-tiara-rib", name: "Ancestral Tiara with 2 sockets and both energy shield prefixes: push it over 550", category: "Helmet", source,
      needs: ["Ancestral Tiara with 2 sockets, 92%+ and 61+ flat energy shield, 60%+ resistances", "One open prefix, no desecrated mod"],
      summary: "Buy it nearly finished, one step left. 550+ about 8 in 10, the rest mostly 500+.",
      steps: [
        "Buy the helmet. Check that a prefix is open and that no mod is desecrated.",
        "Omens of Sinistral Necromancy and Abyssal Echoes active, then an Ancient Rib.",
        "Well of Souls: take the most energy shield (% with life or mana). Nothing good: reroll once.",
        "20% quality and two Greater Iron Runes.",
      ],
      sell: tiara(550), mid: tiara(500), floor: tiara(400), goodChance: 0.8, midChance: 0.15,
      methods: [{
        id: "rib", name: "Buy it with an open prefix, then desecrate",
        base: { trade: nearly("Ancestral Tiara", 92, 61, 2), note: "Ancestral Tiara, 2 sockets, 92%+ and 61+ flat energy shield, 60%+ resistances, open prefix, not desecrated" },
        stages: [RIB, finish(2)],
      }],
    }),
    row({
      id: "p2-exc-tiara-fractured", name: "Ancestral Tiara with 2 sockets: 550+ energy shield, resistances (bought fracture)", category: "Helmet", source,
      needs: ["Ancestral Tiara with 2 sockets, item level 80+", "T1 % energy shield (92%+), already fractured"],
      summary: "No fracturing yourself. 550+ about 4 in 10, 500+ another 3 in 10. About 25 Greater Chaos Orbs and 6 Annulments per helmet.",
      steps: [
        "Buy the tiara with 92%+ energy shield fractured. Annul until one other mod is left.",
        "Greater Chaos Orb until that mod is flat 61+, or 33%+ with life or mana. Fill the suffixes: Greater Exalted Orb + Omen of Dextral Exaltation.",
        "Greater Chaos Orb until the resistances are 60%+, with the last prefix empty. Good prefix gone: annul to one mod again.",
        "Ancient Rib + Omen of Abyssal Echoes: take the most energy shield.",
        "20% quality and two Greater Iron Runes.",
      ],
      sell: tiara(550), mid: tiara(500), floor: tiara(400), goodChance: 0.43, midChance: 0.3,
      methods: [{
        id: "chaos", name: "Buy the fracture, then Greater Chaos",
        base: { trade: fractured("Ancestral Tiara", 92, 2), note: "Ancestral Tiara, ilvl 80+, 2 sockets, fractured 92%+ energy shield" },
        stages: [{ label: "Greater Chaos until the rest is good (~25), annulled to one loose mod first and when the prefix is lost (~5.9)", cost: [["Greater Chaos Orb", 1], ["Orb of Annulment", 0.236], ["Greater Exalted Orb", 0.236], ["Omen of Dextral Exaltation", 0.236]], chance: 1 / 25, est: true }, ECHOES, finish(2)],
      }],
    }),
    row({
      id: "p2-exc-rage-helmet", tier: "$", name: "Paragon Greathelm with 2 sockets: 8+ max Rage (Omen of Putrefaction)", category: "Helmet", source: "Reddit, 31 Dec 2026: Why I think people have PoE2 crafting wrong",
      needs: ["Paragon Greathelm with 2 sockets, one of them empty"],
      summary: "Cheap, make six or more. The chance is one crafter's count: 4 of 18. Misses count as worthless.",
      steps: [
        "20% quality first: the omen corrupts the helmet.",
        "Vorana's Carnage in one socket. Leave the other for the buyer.",
        "White or blue: Orb of Alchemy.",
        "Omen of Putrefaction + Preserved Rib, then the Well of Souls. Stop if the first few mods are bad.",
        "Sell 8+ max Rage with armour applied to elemental damage.",
      ],
      sell: { category: "armour.helmet", rarity: "rare", corrupted: true, counts: [ // any sockets: with 2 there was one listed, for 300 div (31 Dec)
        { min: 1, mods: [{ text: "# to Maximum Rage", min: 8, kinds: ["explicit", "desecrated"] }] },
        { min: 1, mods: [{ text: "#% of Armour also applies to Elemental Damage", min: 1, kinds: ["explicit", "desecrated"] }] },
      ] },
      methods: [{
        id: "putrefaction", name: "Omen of Putrefaction",
        base: { trade: { type: "Paragon Greathelm", runeSockets: 2 }, note: "Paragon Greathelm, 2 sockets, any rarity" },
        stages: [{ label: "Quality, Vorana's Carnage, Alchemy, Omen of Putrefaction + Preserved Rib (4 in 18)", cost: [["Armourer's Scrap", 20], ["Vorana's Carnage", 1], ["Orb of Alchemy", 1], ["Omen of Putrefaction", 1], ["Preserved Rib", 1]], chance: 4 / 18, est: true, restart: true }],
      }],
    }),
  ];
}
function crashCourse() {
  const TOTAL_RES = (min) => ({ id: "pseudo.pseudo_total_elemental_resistance", text: "+#% total Elemental Resistance", min });
  const RES = (min) => ({ min: 1, mods: ["Fire", "Cold", "Lightning"].map((e) => ({ text: `#% to ${e} Resistance`, min, kinds: ["explicit"] })) });
  const RARITY = { min: 1, mods: [{ text: "#% increased Rarity of Items found", min: 15, kinds: ["explicit", "crafted", "desecrated"] }] };
  const any = (text, min) => ({ min: 1, mods: [{ text, min }] });
  const row = (o) => ({
    group: "Gear", tier: "$$", phases: ["v1", "mid", "late"], source: "Reddit, 28 Dec 2026: Crafting crash course", ...o,
  });
  const PHYS_ADD = "Adds # to # Physical Damage to Attacks", LIFE = "# to maximum Life";
  const ES_PCT = "#% increased Energy Shield";
  // Two rings: 3.6 div of catalysts and omens at 1 in 4.7 against ~50 ex at 1 in 23 (28 Dec) – catalysts pay only when the base costs > ~0.75 div
  const ring = (o) => row({
    id: o.id, name: o.name, category: "Ring", summary: o.summary, goodChance: o.goodChance, midChance: o.midChance,
    needs: ["Magic ring with T1 flat physical (17+ average) and 36%+ resistance"],
    steps: [
      "Buy magic rings with T1 flat phys and a 36%+ resistance.",
      "Greater Essence of Opulence (rarity suffix).",
      ...o.steps,
      "Nearly perfect ring (T1 phys, life, 70+ res): Auric Gold on the dead mods, then the Reforging Bench.",
    ],
    sell: { category: "accessory.ring", rarity: "rare", mods: [TOTAL_RES(70)], counts: [any(PHYS_ADD, 17), any(LIFE, 120), RARITY] },
    mid: { category: "accessory.ring", rarity: "rare", mods: [TOTAL_RES(60)], counts: [any(PHYS_ADD, 17), any(LIFE, 80), RARITY] },
    floor: { category: "accessory.ring", rarity: "rare", counts: [any(PHYS_ADD, 17), RARITY] },
    methods: [{
      id: "ess", name: "Opulence, then exalts",
      base: { trade: { category: "accessory.ring", rarity: "magic", mods: [{ text: PHYS_ADD, min: 17 }], counts: [RES(36)] }, note: "Magic ring, T1 flat phys, 36%+ resistance" },
      stages: [{ label: "Greater Essence of Opulence (15–18% rarity)", cost: [["Greater Essence of Opulence", 1]], chance: 1 }, ...o.stages],
    }],
  });
  const body = (o) => row({
    id: o.id, name: `${o.type}: % + flat ${o.what}, ${o.short}, resistances`, category: "Body Armour",
    needs: [`Magic ${o.type}, item level 81+`, `92%+ ${o.what}`, `${o.special.min}%+ ${o.short}`],
    summary: `2,000+ ${o.what} about 1 in 14, 1,700+ about 1 in 9. Work on 5 or more at a time.`,
    steps: [
      `Buy a magic ${o.type} with 92%+ ${o.what} and ${o.special.min}%+ ${o.short}.`,
      "Greater resistance Essence.",
      `Preserved Rib + Omen of Sinistral Necromancy: take flat ${o.what}.`,
      "Greater Exalted Orb + Omen of Greater Exaltation (2 mods).",
      "Incurable Hide on up to 2 bad mods, then the Reforging Bench (once per item).",
      "20% quality. Check whether a little more defence reaches a price step.",
    ],
    sell: { type: o.type, rarity: "rare", [o.def]: 2000, mods: [TOTAL_RES(60)], counts: [any(o.special.text, o.special.min)] },
    mid: { type: o.type, rarity: "rare", [o.def]: 1700, mods: [TOTAL_RES(60)], counts: [any(o.special.text, o.special.min)] },
    floor: { type: o.type, rarity: "rare", counts: [any(o.pct, 92), any(o.special.text, o.special.min)] },
    goodChance: 0.072, midChance: 0.112,
    methods: [{
      id: "ess", name: "Greater resistance Essence, desecrate, double exalt",
      base: { trade: { type: o.type, rarity: "magic", ilvl: [81], mods: [{ text: o.pct, min: 92 }, o.special] }, note: `Magic ${o.type}, ilvl 81+, 92%+ ${o.what}, ${o.special.min}%+ ${o.short}` },
      stages: [
        { label: "Greater Essence of Insulation (resistance)", cost: [["Greater Essence of Insulation", 1]], chance: 1 },
        { label: "Desecrate a prefix", cost: [["Preserved Rib", 1], ["Omen of Sinistral Necromancy", 1]], chance: 1 },
        { label: "Greater Exalted Orb + Omen of Greater Exaltation (2 mods)", cost: [["Greater Exalted Orb", 1], ["Omen of Greater Exaltation", 1]], chance: 1 },
        { label: "Incurable Hide on the bad mods (~1.7) + Reforging Bench", cost: [["Incurable Hide", 1.7]], chance: 1, est: true },
      ],
    }],
  });
  return [
    ring({
      id: "p2-cc-ring", name: "Ring: T1 flat phys, life, rarity, resistances (cheap)", goodChance: 0.013, midChance: 0.05,
      summary: "Decent ring about 1 in 20, a really good one 1 in 77, but each try is cheap. Make many.",
      steps: ["Greater Exalted Orb + Omen of Greater Exaltation (2 mods), then one more Greater Exalted Orb."],
      stages: [{ label: "Greater Exalted Orb ×2, one with Omen of Greater Exaltation (3 mods)", cost: [["Greater Exalted Orb", 2], ["Omen of Greater Exaltation", 1]], chance: 1 }],
    }),
    ring({
      id: "p2-cc-ring-catalyst", name: "Ring: T1 flat phys, life, rarity, resistances (catalysts)", goodChance: 0.063, midChance: 0.21,
      summary: "Decent ring about 1 in 5, a really good one 1 in 16. The catalysts are most of the cost.",
      steps: [
        "Flesh Catalysts to 20%, then Greater Exalted Orb with Omens of Catalysing and Sinistral Exaltation: you want life.",
        "Life: Xoph's Catalysts to 20%, Greater Exalted Orb with Omens of Catalysing and Greater Exaltation. No life: repeat the step above.",
        "Open suffix: Esh's Catalysts to 20% and a catalysing exalt (not cold).",
      ],
      stages: [
        { label: "Flesh Catalysts to 20% + catalysing exalt on a prefix (~1.6 times)", cost: [["Flesh Catalyst", 25], ["Omen of Catalysing Exaltation", 1.64], ["Omen of Sinistral Exaltation", 1.64], ["Greater Exalted Orb", 1.64]], chance: 1, est: true },
        { label: "Resistance catalysts + catalysing exalt on what's left", cost: [["Xoph's Catalyst", 5.4], ["Esh's Catalyst", 9.6], ["Omen of Catalysing Exaltation", 1], ["Omen of Greater Exaltation", 0.36], ["Greater Exalted Orb", 1]], chance: 1, est: true },
      ],
    }),
    row({
      id: "p2-cc-helmet-es", name: "Ancestral Tiara: % + flat energy shield, rarity, resistances", category: "Helmet",
      needs: ["Magic Ancestral Tiara, item level 75+", "80%+ energy shield and 36%+ resistance"],
      summary: "425+ energy shield about 1 in 32, 350+ about 1 in 10. Cheap per try, so make many.",
      steps: [
        "Buy a magic Ancestral Tiara with 80%+ energy shield and a 36%+ resistance.",
        "Greater Essence of Opulence (rarity suffix).",
        "Greater Exalted Orb twice: once with Omen of Sinistral, once with Dextral Exaltation. One prefix stays open.",
        "Preserved Rib: it lands in the open prefix. Take flat energy shield.",
        "Good item but bad options: Omen of Abyssal Echoes before you reveal. Bad mods: Incurable Hide.",
        "20% quality and an energy shield rune. 450, 475 and 500 are price steps.",
      ],
      sell: { type: "Ancestral Tiara", rarity: "rare", es: 425, mods: [TOTAL_RES(60)], counts: [RARITY] },
      mid: { type: "Ancestral Tiara", rarity: "rare", es: 350, mods: [TOTAL_RES(60)], counts: [RARITY] },
      floor: { type: "Ancestral Tiara", rarity: "rare", counts: [any(ES_PCT, 80), RARITY] },
      goodChance: 0.031, midChance: 0.102,
      methods: [{
        id: "ess", name: "Opulence, two exalts, desecrate",
        base: { trade: { type: "Ancestral Tiara", rarity: "magic", ilvl: [75], mods: [{ text: ES_PCT, min: 80 }], counts: [RES(36)] }, note: "Magic Ancestral Tiara, ilvl 75+, 80%+ energy shield, 36%+ resistance" },
        stages: [
          { label: "Greater Essence of Opulence (15–18% rarity)", cost: [["Greater Essence of Opulence", 1]], chance: 1 },
          { label: "Greater Exalted Orb ×2 with Sinistral and Dextral Exaltation", cost: [["Greater Exalted Orb", 2], ["Omen of Sinistral Exaltation", 1], ["Omen of Dextral Exaltation", 1]], chance: 1 },
          { label: "Preserved Rib in the last prefix", cost: [["Preserved Rib", 1]], chance: 1 },
        ],
      }],
    }),
    // r/Poe2BudgetCraftGuide, "Budget Guide to Crafting 40+ Spirit, 700+ ES", sent by the owner 29 Dec 2026: 30 robes, 200 div
    // of sales. Odds from scripts/sim-crashcourse.mjs (T1 % energy shield base, Ancient Rib + Echoes on the 19% where the exalt
    // hits, a Hide on 37%); totals include 20% quality and two Greater Iron Runes. The Bloodvial of Eldra is left out: a bonus.
    row({
      id: "p2-es-body-spirit", name: "Vile Robe: 700+ energy shield, 40+ spirit, resistances", category: "Body Armour", source: "Reddit, 29 Dec 2026: Budget Guide to Crafting 40+ Spirit, 700+ ES",
      needs: ["Magic Vile Robe, item level 79+, not fractured", "T1 % energy shield (101%+) and 31%+ resistance"],
      summary: "Both about 1 in 7; 700+ energy shield without the spirit about 1 in 3. The rest sell cheap. Do ten at a time.",
      steps: [
        "Buy magic Vile Robes with 101%+ energy shield and a 31%+ resistance.",
        "Greater Essence of another resistance.",
        "Greater Exalted Orb. It hit a prefix: another one with Omen of Dextral Exaltation. It hit a suffix: another one without. One prefix stays open.",
        "New prefix is good (flat energy shield 70+ or 40+ spirit): Ancient Rib + Omen of Abyssal Echoes. Bad: Preserved Rib.",
        "Two great prefixes and one bad: Incurable Hide on the bad one, then the Reforging Bench.",
        "20% quality, two sockets, two Greater Iron Runes.",
        "Optional on a hit: Bloodvial of Eldra on a bad suffix. Heart of Ice is in high demand.",
      ],
      sell: { category: "armour.chest", rarity: "rare", es: 700, mods: [TOTAL_RES(60)], counts: [{ min: 1, mods: [{ text: "# to Spirit", min: 40, kinds: ["explicit", "desecrated", "fractured"] }] }] },
      mid: { category: "armour.chest", rarity: "rare", es: 700, mods: [TOTAL_RES(60)] },
      floor: { category: "armour.chest", rarity: "rare", es: 500, mods: [TOTAL_RES(60)] },
      goodChance: 0.143, midChance: 0.339,
      methods: [{
        id: "ess", name: "Essence, exalts, desecrate",
        base: { trade: { type: "Vile Robe", rarity: "magic", fractured: false, ilvl: [79], mods: [{ text: ES_PCT, min: 101 }], counts: [RES(31)] }, note: "Magic Vile Robe, ilvl 79+, 101%+ energy shield, 31%+ resistance" },
        stages: [
          { label: "Greater resistance Essence", cost: [["Greater Essence of Insulation", 1]], chance: 1 },
          { label: "Greater Exalted Orb ×2, half the time with Omen of Dextral Exaltation", cost: [["Greater Exalted Orb", 2], ["Omen of Dextral Exaltation", 0.5]], chance: 1, est: true },
          { label: "Preserved Rib (81%), or Ancient Rib + Omen of Abyssal Echoes (19%)", cost: [["Preserved Rib", 0.81], ["Ancient Rib", 0.19], ["Omen of Abyssal Echoes", 0.19]], chance: 1, est: true },
          { label: "Incurable Hide on a bad prefix (37%)", cost: [["Incurable Hide", 0.37]], chance: 1, est: true },
          { label: "Quality, sockets and runes", cost: [["Armourer's Scrap", 4], ["Artificer's Orb", 2], ["Greater Iron Rune", 2]], chance: 1, est: true },
        ],
      }],
    }),
    body({ id: "p2-cc-body-evasion", type: "Slipstrike Vest", what: "evasion", short: "deflection", pct: "#% increased Evasion Rating (Local)", def: "ev", special: { text: "Gain Deflection Rating equal to #% of Evasion Rating", min: 21 } }),
    body({ id: "p2-cc-body-armour", type: "Warlord Cuirass", what: "armour", short: "armour-to-elemental", pct: "#% increased Armour (Local)", def: "ar", special: { text: "#% of Armour also applies to Elemental Damage", min: 38 } }),
  ];
}

// Methods switched off by the owner on 31 Dec 2026 (they lost money and took the searches from the rest). Their code stays
// above: delete an id from removed.json to bring that method back.
{
  const off = new Set(Object.values(JSON.parse(readFileSync(new URL("./removed.json", import.meta.url), "utf8")).crafts).flat());
  for (let i = crafts.length - 1; i >= 0; i--) if (off.delete(crafts[i].id)) crafts.splice(i, 1);
  if (off.size) throw new Error(`removed.json has unknown ids: ${[...off].join(", ")}`);
}
