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
import { essenceScan } from "./essence-scan.src.mjs";

export const recipes = {};

export const fallbackPrices = {};

const PHYS = { text: "#% increased Physical Damage", min: 155 }; // T2 Tyrannical 155–169 (ilvl 75), T1 170–179 (ilvl 82)

const essence = (o) => ({
  id: o.id, name: o.name, group: "Gear", category: o.category, tier: o.tier || "$$", phases: ["start", "v1", "mid", "late"],
  summary: o.summary,
  steps: [`Buy a magic ${o.baseLabel} with ${o.buyLabel}.`, `${o.essence}: rare with ${o.addLabel} – no chance involved.`, "Optionally exalt the open slots before selling."],
  sell: { ...(o.type ? { type: o.type } : { category: o.tradeCategory }), rarity: "rare", mods: [o.buy, o.add] },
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
  ...bench(),
  ...combine(),
  ...gems(),
  ...fracture(),
  ...transAug(),
  // the essence scan, minus the pairs hand-picked above (same item class, mod and essence)
  ...essenceScan(new Set([
    "armour.boots|ms30|body100", "accessory.amulet|spell3|body100", "accessory.amulet|minion3|body100", "accessory.belt|life140|insulation",
    "accessory.ring|allres15|body80", "armour.gloves|as14|body100", "armour.helmet|minion2|body120", "armour.chest|life200|enhancement",
    "weapon.staff|spell4|alacrityStaff", "weapon.wand|spell3|alacrityWand",
  ])),
];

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
  const SKILLS = Object.keys(SKILL_REQ);
  const slug = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  // The owner's method (16 Dec 2026): the corruption's +1 stays whatever the base level, so the level 21 gem can start
  // from any cheap uncut gem – the level 20 uncut sets the base to 20 later. Every gem gets 20 % quality and 4 sockets
  // before the Vaal (corrupted gems can't be changed). PRISMS: Gemcutter's Prisms for 20 % – assumed 5 % each (poe2db
  // gives no amount; some sources say 1 %, which would make it 20).
  const PRISMS = 4;
  const prep = (uncut) => [[uncut, 1], ["Gemcutter's Prism", PRISMS], ["Greater Jeweller's Orb", 1], ["Vaal Orb", 1]];
  const STAGE19 = { label: "Level 19 uncut + 20 % quality + Greater Jeweller's Orb + Vaal Orb, until +1 level", cost: prep("Uncut Skill Gem (Level 19)"), chance: 0.125, est: true };
  const STAGE_LOW = { label: "Cheap uncut (level 18) + 20 % quality + Greater Jeweller's Orb + Vaal Orb, until +1 level", cost: prep("Uncut Skill Gem (Level 18)"), chance: 0.125, est: true };
  // The hit on its own: a 19+1 gem plays as a level 20 gem and needs no equipping to make – only engraving the
  // level 19 uncut, which at character level 74 isn't possible (the owner can engrave up to level 17), so likely 84.
  // Sold against every corrupted level 20 gem with 4+ sockets (trade can't tell 19+1 from 20/20 corrupted).
  const hit = SKILLS.map((g) => ({
    id: `p2-gem20c-${slug(g)}`, name: `${g}: 19+1 corrupted gem (plays as level 20)`, group: "Gem", category: "Skill Gem", tier: "$", phases: ["v1", "mid", "late"],
    summary: `Level 19 ${g} with 4 support sockets, Vaal Orb until one gets +1 level: a corrupted gem that plays as level 20 – sold to players who would otherwise pay for a level 20 uncut. No level 20 uncut and no equipping needed. +1 level is ~1 in 8 (assumed); the misses are left out of the sum. Engraving a level 19 gem probably needs character level 84 (at 74 only level 17 can be engraved).`,
    steps: [
      `Engrave a level 19 Uncut Skill Gem into ${g} (probably needs character level 84).`,
      `20 % quality (Gemcutter's Prisms) and a Greater Jeweller's Orb (4 support sockets) BEFORE the Vaal – corrupted gems can't be changed.`,
      "Vaal Orb. Repeat with new gems until one gets +1 level (19+1, ~1 in 8).",
      "Sell the 19+1 gem as a level 20 gem – or keep it for a level 21 once you are level 90.",
    ],
    sell: { type: g, rarity: "any", corrupted: true, gemLevel: [20, 20], gemSockets: [4], quality: 20 },
    sellLow: true,
    methods: [{ id: "vaal", name: "Vaal level 19 gems", stages: [STAGE19] }],
  }));
  // Reshaping (new in 1.0): The Hooded One turns a skill gem into an uncut gem of the same level for gold. A reshape row
  // (any uncorrupted level 20 skill gem -> Uncut Skill Gem (Level 20)) was removed 17 Dec 2026: the ~1 alch level 20 gems
  // are Runeforged league gems (the owner), trade can't leave them out of one search, the uncut sells for ~586 ex (~2.4 div)
  // and a normal level 20 gem is cut from one, so it rarely lists below that. Level 19: the uncut is only ~17 ex.
  return [...hit, ...SKILLS.map((g) => ({
    id: `p2-gem21-${slug(g)}`, name: `${g}: level 21 gem (cheap gem +1 corrupt, then level 20 uncut)`, group: "Gem", category: "Skill Gem", tier: "$$", phases: ["mid", "late"],
    summary: `Level 21 ${g}, 20 % quality, 4 support sockets: engrave cheap uncut gems (any level the skill allows), quality and Greater Jeweller's Orb each, Vaal until one gets +1 level, then raise it with a level 20 uncut – the +1 stays. +1 level is ~1 in 8 (assumed, not published); the misses are left out of the sum. Needs a level 90 character with ${REQ[SKILL_REQ[g]]}: the gem must be equipped to level it with the uncut gem.`,
    steps: [
      `Requirements: the gem must be equipped to level it with an uncut gem, so you need character level 90 and ${REQ[SKILL_REQ[g]]} (level 20 gem).`,
      `Buy cheap low-level Uncut Skill Gems (level 17–18 cost under 1 ex) and engrave them all into ${g}.`,
      `20 % quality (Gemcutter's Prisms) and a Greater Jeweller's Orb (4 support sockets) on each, BEFORE the Vaal – corrupted gems can't be changed.`,
      "Vaal Orb on all of them; keep the ones that got +1 level (~1 in 8).",
      "Equip a +1 gem and use a level 20 Uncut Skill Gem on it: the base becomes 20 and the +1 stays = level 21.",
      "Sell it below the cheapest comparable listing – level 21 gems sell to few buyers.",
    ],
    sell: { type: g, rarity: "any", corrupted: true, gemLevel: [21, 21], gemSockets: [4], quality: 20 },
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
  const C = candidates.map((c) => [c.id, c.label, c.slot === "Weapon" ? c.label : c.slot, { category: c.category }, { text: c.text, min: c.min, label: c.modLabel }]);
  return C.map(([id, label, slot, base, m]) => {
    const mod = { text: m.text, min: m.min };
    return {
      id: `p2-frac-${id}`, name: `${label} – fractured ${m.label}`, group: "Fractured", category: slot, tier: "$$$", phases: ["v1", "mid", "late"], scan: true,
      summary: `Fracture a ${m.label} ${label.toLowerCase()}: buy any magic or rare one with the mod and at most 4 mods, fill it to exactly 4 (Augmentation / Regal / Exalt), then Fracturing Orb – the wanted mod is fractured 1 time in 4 (1.0 needs 4 fracturable mods; desecrated mods don't count). A miss needs a new base.`,
      steps: [
        `Buy a magic or rare ${label.toLowerCase()} with ${m.label} and at most 4 mods (the base link) – the cheapest one usually has just the mod.`,
        "Fill it to exactly 4 mods: Orb of Augmentation (magic with 1 mod), Regal Orb (magic → rare), Exalted Orb – only the ones it needs. None of the four may be desecrated: desecrated mods can't be fractured and don't count.",
        "Fracturing Orb: one of the 4 mods is fractured – the wanted one 1 time in 4.",
        "Hit: sell as a fractured base (or keep crafting). Miss: start again with a new base.",
      ],
      sell: { ...base, rarity: "rare", mods: [{ kind: "fractured", ...mod }] },
      methods: [{
        id: "frac4", name: "Fill to 4 mods, Fracturing Orb (1/4)",
        base: { trade: { ...base, rarity: "nonunique", fractured: false, mods: [mod, { id: "pseudo.pseudo_number_of_affix_mods", max: 4 }] }, note: `Magic or rare ${label.toLowerCase()}, ${m.label}, at most 4 mods (trade, 2nd cheapest)` },
        stages: [{ label: "Aug / Regal / Exalt up to 4 mods + Fracturing Orb – the wanted mod 1 in 4", cost: [["Orb of Augmentation", 1], ["Regal Orb", 1], ["Exalted Orb", 1], ["Fracturing Orb", 1]], chance: 1 / 4, restart: true }],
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
      summary: `White ${whites}, item level ${c.ilvl}+ (${c.why}): ${G(c.orbs)}Orb of Transmutation, then ${G(c.orbs)}Orb of Augmentation if the first mod is a ${other}. Hits ${want} (${tierText}) about ${range} of the time (mod weights from Craft of Exile${c.weightsFrom ? `; ${c.base}'s class has no known weights yet, so ${c.weightsFrom}'s are used` : ""}). Sell it magic so the buyer can use an essence.${c.tiers.length > 1 ? ` Priced at the lowest tier – ${high.name} sells for more.` : ""}`,
      steps: [
        `Buy white (normal) ${whites} with item level ${c.ilvl} or more${c.tiers.length > 1 || high.level < 82 ? ` – ${c.ilvl}–81 is cheapest and still rolls ${high.name}` : ""}.`,
        `${G(c.orbs)}Orb of Transmutation${c.orbs === "greater" ? " (minimum modifier level 44: the low tiers can't roll)" : ""}. Got the ${c.label} mod: done. Got another ${c.side}: miss – the Augment can only add a ${other}.`,
        `Got a ${other}: ${G(c.orbs)}Orb of Augmentation – it adds a ${c.side}, ${want} about 1 time in ${Math.round(c.pool[c.side] / c.tiers.reduce((a, t) => a + t.weight, 0))}.`,
        `Hit: sell it magic (${tierText}). Miss: the next base.`,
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
