// Source data for every craft. `node scripts/build-crafts.mjs` turns it into site/data/crafts.json.
//
// Model per craft:
//   sell     – trade search for the FINISHED item (sell price = median of the cheapest listings)
//   methods  – one or more ways to craft it; the page shows the cheapest
//     base   – starting base: ninjaBase / ninjaCluster (poe.ninja), trade (e.g. fractured base) or fixed chaos
//     stages – steps in order: cost (per attempt) + chance (per attempt).
//              Expected cost of a step = cost / chance.
//              restart:true = a miss destroys everything so far (base + earlier steps).
//              est:true     = the chance is an estimate, not from the guide.
//   phases   – when the craft is good: start (day 1–3), v1 (week 1), mid (week 2–4), late (later)
//   usage    – filters for poe.ninja Builds (how many people use something similar)
//
// Methods and probabilities: WizChamp's "League Start Wealth Plan" (3.30).

import { fractured, fracturedT2 } from "./fractured.src.mjs";
import { pohx } from "./pohx.src.mjs";
import { scan } from "./scan.src.mjs";
import { community } from "./community.src.mjs";

export const recipes = {
  // Pseudo-items expanded into real prices on the page
  // An alt fills the wanted side 3/4 of the time; otherwise one Aug does.
  "Alt+Aug": [["Orb of Alteration", 1], ["Orb of Augmentation", 0.25]],
  "Regal+Exalt": [["Regal Orb", 1], ["Exalted Orb", 1]],
  "Harvest: Reforge Fire": [["Wild Crystallised Lifeforce", 50]],
  "Harvest: Reforge Cold": [["Vivid Crystallised Lifeforce", 50]],
  "Harvest: Reforge Lightning": [["Primal Crystallised Lifeforce", 50]],
  "Harvest: Reforge Physical": [["Vivid Crystallised Lifeforce", 50]],
  "Harvest: Reforge Life": [["Wild Crystallised Lifeforce", 75]],
  "Harvest: Reforge Defence": [["Primal Crystallised Lifeforce", 75]],
  "Harvest: Reforge Chaos": [["Vivid Crystallised Lifeforce", 100]],
  "Harvest: Reforge Attack": [["Wild Crystallised Lifeforce", 75]],
  "Harvest: Reforge Caster": [["Primal Crystallised Lifeforce", 75]],
  "Harvest: Reforge Speed": [["Vivid Crystallised Lifeforce", 150]],
  "Harvest: Reforge Critical": [["Primal Crystallised Lifeforce", 150]],
  "Harvest: Reforge Minion": [["Primal Crystallised Lifeforce", 200], ["Crystallised Rancour", 1]],
  "Harvest: Reforge Influence": [["Primal Crystallised Lifeforce", 5000], ["Sacred Crystallised Lifeforce", 1]],
  "Harvest: Reforge More Likely": [["Wild Crystallised Lifeforce", 200]],
  "Harvest: Add/Remove Physical": [["Vivid Crystallised Lifeforce", 15000]],
  "Harvest: Add/Remove Chaos": [["Vivid Crystallised Lifeforce", 17500]],
  "Harvest: Add/Remove Cold": [["Vivid Crystallised Lifeforce", 15000]],
  "Harvest: Add/Remove Fire": [["Wild Crystallised Lifeforce", 15000]],
  // 3.30 bench locks: one mod 1 div, two mods 2 div, a whole side 4 div (+ a small item-type cost, ignored)
  "Bench: Prefixes Cannot Be Changed": [["Divine Orb", 4]],
  "Bench: Suffixes Cannot Be Changed": [["Divine Orb", 4]],
  "Bench: 1 Prefix Cannot Be Changed": [["Divine Orb", 1]],
  "Bench: 2 Prefixes Cannot Be Changed": [["Divine Orb", 2]],
  "Bench: Multimod": [["Divine Orb", 2]],
  "Bench: Cannot Roll Attack Modifiers": [["Divine Orb", 1]],
  "Bench: mod": [["Chaos Orb", 2]],
  // A Wild Bristle Matron forces "cannot be changed" on an item with one full side; Pohx: ~3 per success
  "Beast: Suffixes/Prefixes Cannot Be Changed": [["Wild Bristle Matron", 3]],
  "Beast: Imprint": [["Craicic Croaker", 1]],
  // Hinekora's Lock effect on a magic item via beastcraft – does not consume a Hinekora's Lock
  "Beast: Hinekora Lock": [["Craicic Croaker", 1], ["Black Mórrigan", 1]],
  "Beast: Aspect of the Spider": [["Fenumus, First of the Night", 1], ["Black Mórrigan", 1]],
  "Eldritch finish": [["Eldritch Chaos Orb", 4], ["Eldritch Orb of Annulment", 2]],
  "Exalt/Annul finish": [["Exalted Orb", 3], ["Orb of Annulment", 2]],
};

// Chaos price for things poe.ninja does not list (shown as "estimated")
export const fallbackPrices = {
  "Conqueror's Orb": 40,
  "Ukatoa's Ducat": 300,
};

// ---------------- Cluster helpers ----------------

const LARGE = "Large", MEDIUM = "Medium", SMALL = "Small";
const RESONATOR = { 1: "Primitive Chaotic Resonator", 2: "Potent Chaotic Resonator", 3: "Powerful Chaotic Resonator", 4: "Prime Chaotic Resonator" };

function clusterBase(size, enchant, passives, ilvlMin) {
  const max = ilvlMin >= 84 ? 86 : 83;
  return { ninjaCluster: { size, enchant, passives, ilvl: [ilvlMin, max] }, note: `${size} Cluster, ${passives} passives, ilvl ${ilvlMin}–${max}` };
}

const altMethod = (chance, target, size) => ({
  name: "Alteration spam",
  stages: [
    { label: `Alt + Aug until ${target}`, cost: [["Alt+Aug", 1]], chance },
    { label: size === LARGE ? "Regal + Exalt for more mods" : "Regal for the second mod", cost: size === LARGE ? [["Regal+Exalt", 1]] : [["Regal Orb", 1]], chance: 1 },
  ],
});
const fossilMethod = (fossils, chance, target, extra = []) => ({
  name: `Fossil: ${fossils.join(" + ")}`,
  stages: [
    { label: `${fossils.join(" + ")} until ${target}`, cost: [...fossils.map((f) => [f, 1]), [RESONATOR[fossils.length], 1]], chance },
    ...extra,
  ],
});
const harvestMethod = (type, chance, target, extra = []) => ({
  name: `Harvest: Reforge ${type}`,
  stages: [
    { label: "Make the base rare", cost: [["Orb of Alchemy", 1]], chance: 1 },
    { label: `Reforge ${type} until ${target}`, cost: [[`Harvest: Reforge ${type}`, 1]], chance },
    ...extra,
  ],
});
const exaltOpen = { label: "Exalt if a mod is open", cost: [["Exalted Orb", 1]], chance: 1 };

function cluster(o) {
  const passives = o.passives ?? (o.size === LARGE ? 8 : o.size === MEDIUM ? 4 : 2);
  const sell = { type: `${o.size} Cluster Jewel`, enchant: o.enchant, passives: [passives, passives] };
  if (o.notables) sell.notables = o.notables;
  if (o.anyOf) { sell.anyOf = o.anyOf.map((n) => ({ text: `1 Added Passive Skill is ${n}` })); sell.anyOfMin = o.anyOfMin || 1; }
  if (o.sellMods) sell.mods = o.sellMods;
  return {
    id: o.id,
    name: o.name,
    group: "Cluster",
    category: `${o.size} Cluster`,
    tier: o.tier || "$",
    phases: o.phases || ["start", "v1", "mid"],
    summary: o.summary,
    steps: o.steps,
    sell,
    usage: { keypassives: o.usageNotables || o.notables || (o.anyOf || []).slice(0, 1) },
    methods: o.methods.map((m, i) => ({ id: `m${i}`, base: clusterBase(o.size, o.enchant, passives, o.ilvl), ...m })),
  };
}

// ---------------- Clusters ----------------

const ENCH = {
  bow: "12% increased Damage with Bows, 12% increased Damage Over Time with Bow Skills",
  chaos: "12% increased Chaos Damage",
  claw: "Claw Attacks deal 12% increased Damage with Hits and Ailments, Dagger Attacks deal 12% increased Damage with Hits and Ailments",
  cold: "12% increased Cold Damage",
  shield: "12% increased Attack Damage while holding a Shield",
  dual: "12% increased Attack Damage while Dual Wielding",
  ele: "10% increased Elemental Damage",
  fire: "12% increased Fire Damage",
  light: "12% increased Lightning Damage",
  mace: "Staff Attacks deal 12% increased Damage with Hits and Ailments, Mace or Sceptre Attacks deal 12% increased Damage with Hits and Ailments",
  minion: "Minions deal 10% increased Damage",
  phys: "12% increased Physical Damage",
  spell: "10% increased Spell Damage",
  sword: "Axe Attacks deal 12% increased Damage with Hits and Ailments, Sword Attacks deal 12% increased Damage with Hits and Ailments",
  twohand: "12% increased Damage with Two Handed Weapons",
  wand: "Wand Attacks deal 12% increased Damage with Hits and Ailments",
  area: "10% increased Area Damage",
  brand: "12% increased Brand Damage",
  burn: "12% increased Burning Damage",
  channel: "Channelling Skills deal 12% increased Damage",
  chaosdot: "12% increased Chaos Damage over Time",
  crit: "15% increased Critical Strike Chance",
  exert: "Exerted Attacks deal 20% increased Damage",
  flask: "6% increased Flask Effect Duration",
  herald: "10% increased Damage while affected by a Herald",
  minherald: "Minions deal 10% increased Damage while you are affected by a Herald",
  minlife: "Minions have 12% increased maximum Life",
  physdot: "12% increased Physical Damage over Time",
  proj: "10% increased Projectile Damage",
  totem: "12% increased Totem Damage",
  trap: "12% increased Trap Damage, 12% increased Mine Damage",
  armour: "15% increased Armour",
  chaosres: "+12% to Chaos Resistance",
  manares: "6% increased Mana Reservation Efficiency of Skills",
};

const clusters = [
  cluster({
    id: "cl-bow", name: "Bow Damage (Arcing Shot + Martial Prowess)", size: LARGE, enchant: ENCH.bow, ilvl: 50,
    notables: ["Martial Prowess"], anyOf: ["Arcing Shot"],
    summary: "Harvest Reforge Critical hits Arcing Shot + Martial Prowess about 1/11.",
    steps: ["Buy an ilvl 50+ Large Bow cluster.", "Harvest Reforge Critical until Arcing Shot + Martial Prowess (≈1/11).", "Exalt if a mod is open."],
    methods: [harvestMethod("Critical", "1/11", "Arcing Shot + Martial Prowess", [exaltOpen])],
  }),
  cluster({
    id: "cl-chaos", name: "Chaos Damage (Overwhelming Malice)", size: LARGE, enchant: ENCH.chaos, ilvl: 68,
    notables: ["Overwhelming Malice"],
    summary: "Alt spam for Overwhelming Malice (1/98), regal + exalt to 3 mods.",
    steps: ["Buy an ilvl 68+ Large Chaos cluster.", "Alt + Aug until Overwhelming Malice (1/98).", "Regal + Exalt for three mods.", "Alternative: Aberrant Fossil gives 3-mods but cannot roll Overwhelming Malice."],
    methods: [altMethod("1/98", "Overwhelming Malice", LARGE)],
  }),
  cluster({
    id: "cl-claw", name: "Claw/Dagger (Fan of Blades)", size: LARGE, enchant: ENCH.claw, ilvl: 75,
    notables: ["Fan of Blades"],
    summary: "Fan of Blades via alt (1/235) or Harvest Reforge Attack (1/73).",
    steps: ["Buy an ilvl 75+ Large Claw/Dagger cluster.", "Alt + Aug until Fan of Blades (1/235), regal + exalt – annul to save if needed.", "Or: Harvest Reforge Attack until Fan of Blades (1/73).", "Early league: Reforge Critical guarantees Wind-up."],
    methods: [altMethod("1/235", "Fan of Blades", LARGE), harvestMethod("Attack", "1/73", "Fan of Blades", [exaltOpen])],
  }),
  cluster({
    id: "cl-cold", name: "Cold Damage (3 good mods)", size: LARGE, enchant: ENCH.cold, ilvl: 75,
    anyOf: ["Blanketed Snow", "Blast-Freeze", "Prismatic Heart", "Sadist", "Snowstorm", "Disorienting Display", "Doryani's Lesson", "Widespread Destruction"], anyOfMin: 3,
    usageNotables: ["Blast-Freeze"],
    summary: "Alt 1/44 for Blast-Freeze / Blanketed Snow / Doryani's Lesson; Prismatic Fossil 1/94 for a direct 3-mod.",
    steps: ["Buy an ilvl 75+ Large Cold cluster.", "Alt + Aug until Blast-Freeze / Blanketed Snow / Doryani's Lesson (1/44), regal + exalt.", "Or Prismatic Fossil spam (1/94 for a direct 3-mod, cheaper if you exalt 2-mods).", "Or Harvest Reforge Cold (1/700 direct)."],
    methods: [altMethod("1/44", "one of Blast-Freeze/Blanketed Snow/Doryani's Lesson", LARGE), fossilMethod(["Prismatic Fossil"], "1/94", "3 good mods"), harvestMethod("Cold", "1/700", "3 good mods")],
  }),
  cluster({
    id: "cl-shield", name: "Shield (Prodigious Defence / Riot Queller)", size: LARGE, enchant: ENCH.shield, ilvl: 75,
    anyOf: ["Prodigious Defence", "Riot Queller", "Veteran Defender"], anyOfMin: 2, usageNotables: ["Prodigious Defence"],
    summary: "Alt 1/20 for Prodigious Defence or Riot Queller (must be first); Harvest Physical 1/29.",
    steps: ["Buy an ilvl 75+ Large Shield cluster.", "Alt + Aug until Prodigious Defence or Riot Queller (1/20). Regal + Exalt until 3 good mods.", "Or Serrated Fossil (1/82 direct).", "Or Harvest Reforge Physical for Vicious Skewering + Prodigious Defence (1/29), exalt/annul the third (ideally Martial Prowess)."],
    methods: [altMethod("1/20", "Prodigious Defence/Riot Queller", LARGE), fossilMethod(["Serrated Fossil"], "1/82", "3 good mods"), harvestMethod("Physical", "1/29", "Vicious Skewering + Prodigious Defence", [exaltOpen])],
  }),
  cluster({
    id: "cl-dual", name: "Dual Wield (Quick and Deadly / Deadly Repartee)", size: LARGE, enchant: ENCH.dual, ilvl: 68,
    anyOf: ["Quick and Deadly", "Deadly Repartee"],
    summary: "Alt 1/17 for Quick and Deadly or Deadly Repartee.",
    steps: ["Buy an ilvl 68+ Large Dual Wield cluster.", "Alt + Aug until Quick and Deadly / Deadly Repartee (1/17), regal + exalt.", "Alternative: Harvest Reforge Speed (Quick and Deadly) or Critical (Deadly Repartee)."],
    methods: [altMethod("1/17", "Quick and Deadly/Deadly Repartee", LARGE)],
  }),
  cluster({
    id: "cl-ele", name: "Elemental (Prismatic Heart)", size: LARGE, enchant: ENCH.ele, ilvl: 68,
    notables: ["Prismatic Heart"],
    summary: "Alt 1/7 for Prismatic Heart; Prismatic Fossil 1/17 for a 3-mod with Prismatic Heart.",
    steps: ["Buy an ilvl 68+ Large Elemental cluster.", "Alt + Aug until Prismatic Heart (1/7), regal + exalt.", "Or Prismatic Fossil (1/17 for a 3-mod with Prismatic Heart)."],
    methods: [altMethod("1/7", "Prismatic Heart", LARGE), fossilMethod(["Prismatic Fossil"], "1/17", "3-mod with Prismatic Heart")],
  }),
  cluster({
    id: "cl-fire", name: "Fire Damage (good mods)", size: LARGE, enchant: ENCH.fire, ilvl: 75,
    anyOf: ["Widespread Destruction", "Doryani's Lesson", "Master of Fire", "Prismatic Heart", "Burning Bright", "Cremator"], anyOfMin: 2,
    usageNotables: ["Widespread Destruction"],
    summary: "Alt 1/27 for Widespread Destruction / Doryani's Lesson / Master of Fire.",
    steps: ["Buy an ilvl 75+ Large Fire cluster.", "Alt + Aug until Widespread Destruction / Doryani's Lesson / Master of Fire (1/27), regal + exalt.", "Or Prismatic Fossil (1/32) / Prismatic + Scorched (1/24).", "Or Harvest Reforge Fire (1/242)."],
    methods: [altMethod("1/27", "WD/Doryani/Master of Fire", LARGE), fossilMethod(["Prismatic Fossil", "Scorched Fossil"], "1/24", "any good 3-mod"), harvestMethod("Fire", "1/242", "any good 3-mod")],
  }),
  cluster({
    id: "cl-light", name: "Lightning Damage (good mods)", size: LARGE, enchant: ENCH.light, ilvl: 68,
    anyOf: ["Storm Drinker", "Prismatic Heart", "Overshock", "Doryani's Lesson", "Widespread Destruction"], anyOfMin: 2, usageNotables: ["Storm Drinker"],
    summary: "Alt 1/7 for any of Storm Drinker, Prismatic Heart, Overshock, Doryani's Lesson, WD.",
    steps: ["Buy an ilvl 68+ Large Lightning cluster.", "Alt + Aug until a good notable (1/7), regal + exalt.", "Or Prismatic Fossil (1/26) or Harvest Reforge Lightning (1/113)."],
    methods: [altMethod("1/7", "a good notable", LARGE), fossilMethod(["Prismatic Fossil"], "1/26", "good 3-mod"), harvestMethod("Lightning", "1/113", "good 3-mod")],
  }),
  cluster({
    id: "cl-mace", name: "Mace/Staff (fractured Overlord)", size: LARGE, enchant: ENCH.mace, ilvl: 75, tier: "$$",
    notables: ["Overlord"],
    summary: "Alt 1/250 or Harvest Attack 1/78 for Overlord, fracture, finish with Reforge Speed.",
    steps: ["Buy an ilvl 75+ Large Mace/Staff cluster.", "Alt spam (1/250) or Harvest Reforge Attack (1/78) until Overlord.", "Fracture Overlord (Fracturing Orb).", "Harvest Reforge Speed until a good result."],
    methods: [
      { name: "Harvest Attack + fracture", stages: [
        { label: "Make the base rare", cost: [["Orb of Alchemy", 1]], chance: 1 },
        { label: "Reforge Attack until Overlord", cost: [["Harvest: Reforge Attack", 1]], chance: "1/78" },
        { label: "Fracturing Orb hits Overlord", cost: [["Fracturing Orb", 1]], chance: "1/3", est: true, restart: true },
        { label: "Reforge Speed until good suffix/3rd mod", cost: [["Harvest: Reforge Speed", 1]], chance: "1/8", est: true },
      ] },
    ],
  }),
  cluster({
    id: "cl-minion", name: "Minion Damage (Primordial Bond)", size: LARGE, enchant: ENCH.minion, ilvl: 68,
    notables: ["Primordial Bond"],
    summary: "Harvest Reforge Life 1/14 for Primordial Bond; alt 1/86.",
    steps: ["Buy an ilvl 68+ Large Minion cluster.", "Harvest Reforge Life until Primordial Bond (1/14).", "Or Alt + Aug (1/86) – ideally with Renewal; Raze and Pillage / Rotten Claws push Bond to the front.", "3.30: Refracting Fog – fracture Bond and reroll the base type."],
    methods: [harvestMethod("Life", "1/14", "Primordial Bond", [exaltOpen]), altMethod("1/86", "Primordial Bond", LARGE)],
  }),
  cluster({
    id: "cl-phys", name: "Physical (Master the Fundamentals)", size: LARGE, enchant: ENCH.phys, ilvl: 50,
    notables: ["Master the Fundamentals"],
    summary: "Jagged Fossil 1/22 for a 3-mod with Master the Fundamentals; alt 1/27.",
    steps: ["Buy an ilvl 50+ Large Physical cluster.", "Alt + Aug until Master the Fundamentals (1/27), regal + exalt.", "Or Jagged Fossil (1/22 for a 3-mod with MtF, 1/13 any 3-mod)."],
    methods: [altMethod("1/27", "Master the Fundamentals", LARGE), fossilMethod(["Jagged Fossil"], "1/22", "3-mod with MtF")],
  }),
  cluster({
    id: "cl-spell", name: "Spell (Conjured Wall / Mage Hunter)", size: LARGE, enchant: ENCH.spell, ilvl: 68,
    anyOf: ["Conjured Wall", "Mage Hunter"], usageNotables: ["Conjured Wall"],
    summary: "Aetheric Fossil 1/7 for a 3-mod with Conjured Wall or Mage Hunter; alt 1/12.",
    steps: ["Buy an ilvl 68+ Large Spell cluster.", "Alt + Aug until Conjured Wall or Mage Hunter (1/12), regal + exalt.", "Or Aetheric Fossil (1/7 for a 3-mod with one of them; 1/88 for both + any)."],
    methods: [altMethod("1/12", "Conjured Wall/Mage Hunter", LARGE), fossilMethod(["Aetheric Fossil"], "1/7", "3-mod with CW/MH")],
  }),
  cluster({
    id: "cl-spell-both", name: "Spell (Conjured Wall + Mage Hunter)", size: LARGE, enchant: ENCH.spell, ilvl: 68, tier: "$$",
    notables: ["Conjured Wall", "Mage Hunter"],
    summary: "Aetheric Fossil 1/88 for Conjured Wall + Mage Hunter + any.",
    steps: ["Buy an ilvl 68+ Large Spell cluster.", "Aetheric Fossil until Conjured Wall + Mage Hunter (1/88). Cheaper if you exalt 2-mods."],
    methods: [fossilMethod(["Aetheric Fossil"], "1/88", "Conjured Wall + Mage Hunter")],
  }),
  cluster({
    id: "cl-sword", name: "Sword/Axe (fractured Bloodscent)", size: LARGE, enchant: ENCH.sword, ilvl: 75, tier: "$$",
    notables: ["Bloodscent"],
    summary: "Harvest Attack 1/78 for Bloodscent, fracture, Reforge Speed.",
    steps: ["Buy an ilvl 75+ Large Sword/Axe cluster.", "Alt (1/250) or Harvest Reforge Attack (1/78) until Bloodscent.", "Fracture Bloodscent.", "Harvest Reforge Speed to finish."],
    methods: [
      { name: "Harvest Attack + fracture", stages: [
        { label: "Make the base rare", cost: [["Orb of Alchemy", 1]], chance: 1 },
        { label: "Reforge Attack until Bloodscent", cost: [["Harvest: Reforge Attack", 1]], chance: "1/78" },
        { label: "Fracturing Orb hits Bloodscent", cost: [["Fracturing Orb", 1]], chance: "1/3", est: true, restart: true },
        { label: "Reforge Speed until a good result", cost: [["Harvest: Reforge Speed", 1]], chance: "1/8", est: true },
      ] },
    ],
  }),
  cluster({
    id: "cl-2h", name: "Two Handed (Martial Prowess + good mods)", size: LARGE, enchant: ENCH.twohand, ilvl: 50,
    notables: ["Martial Prowess"], anyOf: ["Surefooted Striker", "Graceful Execution", "Brutal Infamy", "Martial Mastery", "Feed the Fury", "Fuel the Fight"],
    summary: "Serrated Fossil 1/26 for Martial Prowess + 2 good; alt 1/26 for Martial Prowess.",
    steps: ["Buy an ilvl 50+ Large Two Handed cluster.", "Alt + Aug until Martial Prowess (1/26), regal + exalt.", "Or Serrated Fossil (1/26 for MP + 2 good).", "Or Harvest Reforge Speed (1/95) / Attack (1/170)."],
    methods: [altMethod("1/26", "Martial Prowess", LARGE), fossilMethod(["Serrated Fossil"], "1/26", "MP + 2 good"), harvestMethod("Speed", "1/95", "MP + 2 good")],
  }),
  cluster({
    id: "cl-wand", name: "Wand (Martial Prowess)", size: LARGE, enchant: ENCH.wand, ilvl: 68,
    notables: ["Martial Prowess"],
    summary: "Serrated Fossil 1/17 for a good 3-mod with Martial Prowess.",
    steps: ["Buy an ilvl 68+ Large Wand cluster.", "Serrated Fossil until a good 3-mod with Martial Prowess (1/17).", "Or Harvest Reforge Attack (1/105)."],
    methods: [fossilMethod(["Serrated Fossil"], "1/17", "3-mod with MP"), harvestMethod("Attack", "1/105", "3-mod with MP")],
  }),

  // Medium
  cluster({
    id: "cl-area", name: "Area (Towering Threat / Vast Power)", size: MEDIUM, enchant: ENCH.area, ilvl: 68,
    anyOf: ["Towering Threat", "Vast Power"],
    summary: "Harvest Reforge Life 1/5 for Towering Threat.",
    steps: ["Buy an ilvl 68+ Medium Area cluster (4 passives).", "Harvest Reforge Life until Towering Threat (1/5), exalt the open prefix.", "Or Alt (1/11) + Regal/Exalt."],
    methods: [harvestMethod("Life", "1/5", "Towering Threat", [exaltOpen]), altMethod("1/11", "Towering Threat/Vast Power", MEDIUM)],
  }),
  cluster({
    id: "cl-brand", name: "Brand (Grand Design + Remarkable)", size: MEDIUM, enchant: ENCH.brand, ilvl: 68,
    notables: ["Grand Design", "Remarkable"],
    summary: "Shuddering Fossil 1/48 for Grand Design + Remarkable.",
    steps: ["Buy an ilvl 68+ Medium Brand cluster.", "Shuddering Fossil (1/48) or Aetheric (1/130) for both.", "Or Alt (1/16) for one of them, regal + exalt for the other."],
    methods: [fossilMethod(["Shuddering Fossil"], "1/48", "Grand Design + Remarkable")],
  }),
  cluster({
    id: "cl-burn", name: "Burning (Fan the Flames etc.)", size: MEDIUM, enchant: ENCH.burn, ilvl: 68,
    anyOf: ["Fan the Flames", "Flow of Life", "Wasting Affliction"],
    summary: "Scorched Fossil 1/22 for a valuable mod + a good second prefix.",
    steps: ["Buy an ilvl 68+ Medium Burning cluster.", "Scorched Fossil (1/22) or Harvest Reforge Fire (1/54), exalt open prefixes.", "Or Alt (1/35) + regal/exalt."],
    methods: [fossilMethod(["Scorched Fossil"], "1/22", "valuable mod + good prefix", [exaltOpen]), harvestMethod("Fire", "1/54", "valuable mod + good prefix", [exaltOpen]), altMethod("1/35", "Fan the Flames/Flow of Life/Wasting Affliction", MEDIUM)],
  }),
  cluster({
    id: "cl-channel", name: "Channelling (Enduring + Precise Focus)", size: MEDIUM, enchant: ENCH.channel, ilvl: 75,
    notables: ["Enduring Focus", "Precise Focus"],
    summary: "Harvest Reforge Critical 1/115 for both.",
    steps: ["Buy an ilvl 75+ Medium Channelling cluster.", "Harvest Reforge Critical until Enduring Focus + Precise Focus (1/115).", "Or Alt (1/124) for Enduring Focus."],
    methods: [harvestMethod("Critical", "1/115", "Enduring + Precise Focus")],
  }),
  cluster({
    id: "cl-chaosdot", name: "Chaos DoT (2 good mods)", size: MEDIUM, enchant: ENCH.chaosdot, ilvl: 68,
    anyOf: ["Low Tolerance", "Flow of Life", "Brush with Death", "Wicked Pall", "Septic Spells", "Eldritch Inspiration"], anyOfMin: 2, usageNotables: ["Low Tolerance"],
    summary: "Aberrant Fossil 1/12 for a good 2-mod; Harvest Caster guarantees Septic Spells.",
    steps: ["Buy an ilvl 68+ Medium Chaos DoT cluster.", "Aberrant Fossil until a good 2-mod (1/12).", "Or Alt (1/13) + regal/exalt, or Harvest Reforge Caster (Septic Spells) + exalt."],
    methods: [fossilMethod(["Aberrant Fossil"], "1/12", "good 2-mod"), altMethod("1/13", "a valuable mod", MEDIUM)],
  }),
  cluster({
    id: "cl-crit", name: "Crit (Pressure Points)", size: MEDIUM, enchant: ENCH.crit, ilvl: 68,
    notables: ["Pressure Points"],
    summary: "Deft Fossil 1/18 for Pressure Points + a good second mod.",
    steps: ["Buy an ilvl 68+ Medium Crit cluster.", "Deft Fossil (1/18) for Pressure Points + a good mod.", "Or Alt (1/23) / Harvest Reforge Attack (1/29 with Quick Getaway)."],
    methods: [fossilMethod(["Deft Fossil"], "1/18", "Pressure Points + good mod"), altMethod("1/23", "Pressure Points", MEDIUM)],
  }),
  cluster({
    id: "cl-exert", name: "Exerted (Mob Mentality)", size: MEDIUM, enchant: ENCH.exert, ilvl: 75,
    notables: ["Mob Mentality"],
    summary: "Harvest Reforge Attack 1/36 for Mob Mentality + any prefix.",
    steps: ["Buy an ilvl 75+ Medium Exert cluster.", "Harvest Reforge Attack (1/36) or Alt (1/137) for Mob Mentality."],
    methods: [harvestMethod("Attack", "1/36", "Mob Mentality + prefix"), altMethod("1/137", "Mob Mentality", MEDIUM)],
  }),
  cluster({
    id: "cl-flask", name: "Flask Duration (2 good mods)", size: MEDIUM, enchant: ENCH.flask, ilvl: 68,
    anyOf: ["Peak Vigour", "Brewed for Potency", "Fasting", "Spiked Concoction"], anyOfMin: 2, usageNotables: ["Spiked Concoction"],
    summary: "Harvest Reforge Attack 1/5 for Spiked Concoction + another good mod.",
    steps: ["Buy an ilvl 68+ Medium Flask cluster.", "Harvest Reforge Attack (1/5) for Spiked Concoction + a good mod.", "Or Alt (1/5) + regal/exalt."],
    methods: [harvestMethod("Attack", "1/5", "Spiked Concoction + good mod"), altMethod("1/5", "a valuable mod", MEDIUM)],
  }),
  cluster({
    id: "cl-herald", name: "Herald (2 good mods)", size: MEDIUM, enchant: ENCH.herald, ilvl: 68,
    anyOf: ["Endbringer", "Lasting Impression", "Self-Fulfilling Prophecy"], anyOfMin: 2, usageNotables: ["Self-Fulfilling Prophecy"],
    summary: "Harvest Reforge Critical 1/38 for Self-Fulfilling Prophecy + Lasting Impression.",
    steps: ["Buy an ilvl 68+ Medium Herald cluster.", "Harvest Reforge Critical (1/38).", "Or Alt (1/14) for one of them + regal/exalt."],
    methods: [harvestMethod("Critical", "1/38", "SFP + Lasting Impression"), altMethod("1/14", "Endbringer/LI/SFP", MEDIUM)],
  }),
  cluster({
    id: "cl-minherald", name: "Minion Herald (Pure Agony + Invigorating Portents)", size: MEDIUM, enchant: ENCH.minherald, ilvl: 68,
    notables: ["Pure Agony", "Invigorating Portents"],
    summary: "Bound Fossil 1/24 for both.",
    steps: ["Buy an ilvl 68+ Medium Minion Herald cluster.", "Bound Fossil (1/24) or Harvest Reforge Speed (1/49).", "Or Alt (1/9) + regal/exalt for the other."],
    methods: [fossilMethod(["Bound Fossil"], "1/24", "Pure Agony + Invigorating Portents"), harvestMethod("Speed", "1/49", "both")],
  }),
  cluster({
    id: "cl-minlife", name: "Minion Life (Blessed Rebirth)", size: MEDIUM, enchant: ENCH.minlife, ilvl: 68,
    notables: ["Blessed Rebirth"],
    summary: "Alt 1/53 for Blessed Rebirth, regal + exalt (ideally Life from Death).",
    steps: ["Buy an ilvl 68+ Medium Minion Life cluster.", "Alt + Aug until Blessed Rebirth (1/53), regal + exalt.", "Bound Fossil (1/115) / Harvest Life (1/283) for Blessed Rebirth + Life from Death."],
    methods: [altMethod("1/53", "Blessed Rebirth", MEDIUM)],
  }),
  cluster({
    id: "cl-physdot", name: "Physical DoT (Rend / Wound Aggravation)", size: MEDIUM, enchant: ENCH.physdot, ilvl: 68,
    anyOf: ["Rend", "Wound Aggravation"],
    summary: "Alt 1/13 for Rend or Wound Aggravation.",
    steps: ["Buy an ilvl 68+ Medium Phys DoT cluster.", "Alt (1/13) + regal/exalt, or Harvest Reforge Attack (1/47)."],
    methods: [altMethod("1/13", "Rend/Wound Aggravation", MEDIUM), harvestMethod("Attack", "1/47", "Rend/WA + good mod")],
  }),
  cluster({
    id: "cl-proj-repeater", name: "Projectile (Repeater + Eye to Eye/Follow-Through)", size: MEDIUM, enchant: ENCH.proj, ilvl: 68,
    notables: ["Repeater"], anyOf: ["Eye to Eye", "Follow-Through"],
    summary: "Harvest Reforge Caster 1/10.",
    steps: ["Buy an ilvl 68+ Medium Projectile cluster.", "Harvest Reforge Caster until Repeater + Eye to Eye / Follow-Through (1/10)."],
    methods: [harvestMethod("Caster", "1/10", "Repeater + EtE/FT")],
  }),
  cluster({
    id: "cl-proj-stream", name: "Projectile (Streamlined + Aerodynamics)", size: MEDIUM, enchant: ENCH.proj, ilvl: 68,
    notables: ["Streamlined", "Aerodynamics"],
    summary: "Aetheric + Serrated + Shuddering 1/6.",
    steps: ["Buy an ilvl 68+ Medium Projectile cluster.", "Aetheric + Serrated + Shuddering Fossil (1/6) – or only Shuddering (1/16) if cheaper."],
    methods: [fossilMethod(["Aetheric Fossil", "Serrated Fossil", "Shuddering Fossil"], "1/6", "Streamlined + Aerodynamics"), fossilMethod(["Shuddering Fossil"], "1/16", "Streamlined + Aerodynamics")],
  }),
  cluster({
    id: "cl-totem-echo", name: "Totem (Ancestral Echo + Ancestral Reach)", size: MEDIUM, enchant: ENCH.totem, ilvl: 68,
    notables: ["Ancestral Echo", "Ancestral Reach"],
    summary: "Harvest Reforge Attack 1/8.",
    steps: ["Buy an ilvl 68+ Medium Totem cluster.", "Harvest Reforge Attack until Ancestral Echo + Ancestral Reach (1/8)."],
    methods: [harvestMethod("Attack", "1/8", "Echo + Reach")],
  }),
  cluster({
    id: "cl-totem-sentries", name: "Totem (Sleepless Sentries)", size: MEDIUM, enchant: ENCH.totem, ilvl: 68,
    notables: ["Sleepless Sentries"],
    summary: "Alt 1/51 for Sleepless Sentries, regal + exalt.",
    steps: ["Buy an ilvl 68+ Medium Totem cluster.", "Alt (1/51) for Sleepless Sentries + regal/exalt.", "Or Harvest Attack (1/45) for Sentries + Echo/Reach."],
    methods: [altMethod("1/51", "Sleepless Sentries", MEDIUM), harvestMethod("Attack", "1/45", "Sentries + Echo/Reach")],
  }),
  cluster({
    id: "cl-trap", name: "Trap/Mine (Guerilla Tactics + Sabotage)", size: MEDIUM, enchant: ENCH.trap, ilvl: 50,
    notables: ["Guerilla Tactics"], anyOf: ["Surprise Sabotage", "Expert Sabotage"],
    summary: "Shuddering Fossil 1/3 for Guerilla Tactics + Surprise/Expert Sabotage.",
    steps: ["Buy an ilvl 50+ Medium Trap/Mine cluster.", "Shuddering Fossil (1/3) – or Harvest Critical (1/7) / Speed (1/8).", "Or Alt (1/8) + regal/exalt."],
    methods: [fossilMethod(["Shuddering Fossil"], "1/3", "GT + Sabotage"), harvestMethod("Critical", "1/7", "GT + Sabotage"), altMethod("1/8", "Guerilla Tactics", MEDIUM)],
  }),

  // Small
  cluster({
    id: "cl-armour", name: "Armour 2-node (Enduring Composure)", size: SMALL, enchant: ENCH.armour, ilvl: 68, passives: 2,
    notables: ["Enduring Composure"],
    summary: "Alt 1/58 for Enduring Composure on a 2-passive small.",
    steps: ["Buy an ilvl 68+ Small Armour cluster with 2 passives (not 3).", "Alt + Aug until Enduring Composure (1/58)."],
    methods: [{ name: "Alteration spam", stages: [{ label: "Alt + Aug until Enduring Composure", cost: [["Alt+Aug", 1]], chance: "1/58" }] }],
  }),
  cluster({
    id: "cl-chaosres", name: "Chaos Res 2-node (Born of Chaos)", size: SMALL, enchant: ENCH.chaosres, ilvl: 68, passives: 2,
    notables: ["Born of Chaos"],
    summary: "Alt 1/34 for Born of Chaos on a 2-passive small.",
    steps: ["Buy an ilvl 68+ Small Chaos Res cluster with 2 passives.", "Alt + Aug until Born of Chaos (1/34)."],
    methods: [{ name: "Alteration spam", stages: [{ label: "Alt + Aug until Born of Chaos", cost: [["Alt+Aug", 1]], chance: "1/34" }] }],
  }),

  // ilvl 84+
  cluster({
    id: "cl-84-manares", name: "ilvl 84 Mana Res 3-node (35% effect + Introspection)", size: SMALL, enchant: ENCH.manares, ilvl: 84, passives: 3, tier: "$$",
    notables: ["Introspection"], sellMods: [{ text: "Added Small Passive Skills have #% increased Effect", min: 35 }],
    summary: "Alt for 35% increased effect, finish with Bound + Shuddering for Introspection.",
    steps: ["Buy an ilvl 84+ Small Mana Reservation cluster (3 passives).", "Alt spam until 35% increased effect.", "Bound + Shuddering Fossil for 35% effect + Introspection."],
    methods: [{ name: "Alt + fossil", stages: [
      { label: "Alt + Aug until 35% increased effect", cost: [["Alt+Aug", 1]], chance: "1/40", est: true },
      { label: "Bound + Shuddering until effect + Introspection", cost: [["Bound Fossil", 1], ["Shuddering Fossil", 1], ["Potent Chaotic Resonator", 1]], chance: "1/12", est: true },
    ] }],
  }),
  ...[
    ["cl-84-bow", "ilvl 84 Bow 12-passive (35% effect)", ENCH.bow, "Speed", ["Martial Prowess"]],
    ["cl-84-minion", "ilvl 84 Minion 12-passive (35% effect)", ENCH.minion, "Caster", ["Primordial Bond"]],
    ["cl-84-shield", "ilvl 84 Shield 12-passive (35% effect)", ENCH.shield, "Speed", ["Prodigious Defence"]],
    ["cl-84-spell", "ilvl 84 Spell 12-passive (35% effect)", ENCH.spell, "Defence", ["Conjured Wall"]],
  ].map(([id, name, enchant, reforge, usageN]) => cluster({
    id, name, size: LARGE, enchant, ilvl: 84, passives: 12, tier: "$$$", phases: ["v1", "mid", "late"],
    sellMods: [{ text: "Added Small Passive Skills have #% increased Effect", min: 35 }], usageNotables: usageN,
    summary: `Alt for 35% increased effect, fracture, Harvest Reforge ${reforge}.`,
    steps: ["Buy an ilvl 84+ Large cluster with 12 passives.", "Alt spam until 35% increased effect.", "Fracture the effect mod.", `Harvest Reforge ${reforge} until good complementary mods.`],
    methods: [{ name: "Alt + fracture + Harvest", stages: [
      { label: "Alt + Aug until 35% increased effect", cost: [["Alt+Aug", 1]], chance: "1/40", est: true },
      { label: "Regal + Fracturing Orb on the effect mod", cost: [["Regal Orb", 1], ["Fracturing Orb", 1]], chance: "1/2", est: true, restart: true },
      { label: `Reforge ${reforge} until good mods`, cost: [[`Harvest: Reforge ${reforge}`, 1]], chance: "1/10", est: true },
    ] }],
  })),
];

// ---------------- Gear ----------------

const gear = [
  {
    id: "g-suppress", name: "Suppress boots (fractured suppress)", group: "Gear", category: "Boots", tier: "$", phases: ["start", "v1"],
    summary: "Fractured suppress base, essence spam (Greed for life / Envy for chaos res), eldritch finish.",
    steps: ["Buy a fractured suppress base (boots/gloves/helmet).", "Essence of Greed (life) or Envy (chaos res) until good prefixes or suffixes.", "Fix the rest with Eldritch Chaos + Eldritch Annul, bench craft last."],
    sell: { category: "armour.boots", rarity: "rare", mods: [{ kind: "fractured", text: "+#% chance to Suppress Spell Damage", min: 8 }, { kind: "pseudo", text: "+# total maximum Life", min: 70 }, { kind: "pseudo", text: "+#% total Elemental Resistance", min: 70 }] },
    usage: { keypassives: ["Acrobatics"] },
    methods: [{ id: "m0", name: "Essence + eldritch", base: { trade: { category: "armour.boots", mods: [{ kind: "fractured", text: "+#% chance to Suppress Spell Damage", min: 8 }], ilvl: [84] }, note: "Fractured suppress boots ilvl 84+" },
      stages: [
        { label: "Deafening Essence of Greed until good life + open affixes", cost: [["Deafening Essence of Greed", 1]], chance: "1/12", est: true },
        { label: "Eldritch chaos/annul + bench craft", cost: [["Eldritch finish", 1], ["Bench: mod", 1]], chance: 1, est: true },
      ] }],
  },
  {
    id: "g-dense-armour", name: "High defence body (Dense Fossil)", group: "Gear", category: "Body Armour", tier: "$$", phases: ["v1", "mid", "late"],
    summary: "Top base (overquality/fracture), Dense Fossil spam until good defence prefixes, eldritch suffixes.",
    steps: ["Buy a top base with a fractured mod or high quality.", "Dense Fossil spam until good defence prefixes (exalt if one is missing).", "If all 3 defence prefixes exist but low tier: Harvest Reforge More Likely.", "Eldritch chaos/annul for suffixes + bench craft."],
    sell: { type: "Vaal Regalia", rarity: "rare", es: 700, mods: [] },
    usage: { keypassives: ["Chaos Inoculation"] },
    methods: [{ id: "m0", name: "Dense Fossil", base: { trade: { type: "Vaal Regalia", mods: [{ kind: "fractured", text: "#% increased Energy Shield (Local)", min: 1 }], ilvl: [84] }, note: "Fractured %ES Vaal Regalia ilvl 84+ (swap base for the meta)" },
      stages: [
        { label: "Dense Fossil until good defence prefixes", cost: [["Dense Fossil", 1], ["Primitive Chaotic Resonator", 1]], chance: "1/40", est: true },
        { label: "Eldritch finish + bench", cost: [["Eldritch finish", 1], ["Bench: mod", 1]], chance: 1, est: true },
      ] }],
  },
  {
    id: "g-archdemon", name: "Archdemon Crown (Hypothermia + Concentrated Effect)", group: "Gear", category: "Helmet", tier: "$$$", phases: ["v1", "mid", "late"],
    summary: "Shaper/Elder Archdemon Crown via Awakener, Essence of Horror for Hypothermia, beast lock + exalt for Conc Effect.",
    steps: ["Buy an ilvl 84+ Archdemon Crown, make it Shaper/Elder (Conqueror's Orb + fodder + Awakener's Orb).", "Essence of Horror until Hypothermia + an open suffix (annul if needed).", "Bench Suffixes Cannot Be Changed + Reforge Critical (ideally 3% base crit).", "Wild Bristle Matron + scour, bench mana, exalt twice for Concentrated Effect (~16%).", "Finish with the +1 AoE gems craft."],
    sell: { type: "Archdemon Crown", rarity: "rare", anyOf: [{ text: "Socketed Gems are Supported by Level # Hypothermia" }, { text: "Socketed Gems are Supported by Level # Hypothermia Support" }, { text: "Skills Socketed in your Helmet are Supported by level # Hypothermia" }] },
    usage: { skills: ["Arc"] },
    methods: [{ id: "m0", name: "Awakener + Horror", base: { ninjaBase: { name: "Archdemon Crown", influence: "Shaper/Elder", ilvl: [84, 86] }, note: "Archdemon Crown Shaper/Elder ilvl 84+ (poe.ninja)" },
      stages: [
        { label: "Essence of Horror until Hypothermia + open suffix", cost: [["Essence of Horror", 1]], chance: "1/4", est: true },
        { label: "Bench Suffixes Cannot Be Changed + Reforge Critical", cost: [["Bench: Suffixes Cannot Be Changed", 1], ["Harvest: Reforge Critical", 1]], chance: "1/2", est: true },
        { label: "Matron + scour + mana block + 2 exalts for Conc Effect", cost: [["Beast: Suffixes/Prefixes Cannot Be Changed", 1], ["Orb of Scouring", 1], ["Bench: mod", 1], ["Exalted Orb", 2]], chance: "16/100" },
        { label: "+1 AoE gems craft", cost: [["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-8link-gloves", name: "8-link gloves (Shaper/Elder)", group: "Gear", category: "Gloves", tier: "$$$", phases: ["v1", "mid", "late"],
    summary: "Shaper/Elder gloves, Essence of Horror for cast speed, Reforge Caster for spell crit multi, Reforge Speed for projectile speed.",
    steps: ["Buy ilvl 84+ Fingerless/Warlock gloves, make them Shaper/Elder via Awakener.", "Essence of Horror until high cast speed + an open suffix.", "Suffixes Cannot Be Changed + Reforge Caster (crit multi for spells).", "Wild Bristle Matron + Reforge Speed (projectile speed), 10% fill risk.", "Finish with the projectile speed craft."],
    sell: { type: "Fingerless Silk Gloves", rarity: "rare", influences: ["shaper", "elder"], mods: [{ kind: "pseudo", text: "+#% total Cast Speed", min: 10 }, { text: "#% increased Projectile Speed", kind: "crafted", min: 1 }] },
    usage: { skills: ["Ball Lightning"] },
    methods: [{ id: "m0", name: "Awakener + Horror", base: { ninjaBase: { name: "Fingerless Silk Gloves", influence: "Shaper/Elder", ilvl: [84, 86] }, note: "Fingerless Silk Gloves Shaper/Elder (poe.ninja)" },
      stages: [
        { label: "Essence of Horror until cast speed + open suffix", cost: [["Essence of Horror", 1]], chance: "1/6", est: true },
        { label: "Suffixes Cannot Be Changed + Reforge Caster", cost: [["Bench: Suffixes Cannot Be Changed", 1], ["Harvest: Reforge Caster", 1]], chance: "1/2", est: true },
        { label: "Matron + Reforge Speed", cost: [["Beast: Suffixes/Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Speed", 1]], chance: "9/10" },
        { label: "Projectile speed craft", cost: [["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-strike-gloves", name: "+2 Strike / +1 Frenzy (Spiked Gloves)", group: "Gear", category: "Gloves", tier: "$$$", phases: ["v1", "mid", "late"],
    summary: "Warlord Spiked Gloves with +1 Frenzy (alt 1/418) + Hunter fodder with the Strike mod + Dominance → Awakener.",
    steps: ["Buy ilvl 76+ Warlord Spiked Gloves, Alt + Aug until +1 Maximum Frenzy Charges (1/418).", "Buy/roll Hunter gloves with the Strike mod + another Hunter mod (alt 1/195, Harvest Attack 1/58).", "Orb of Dominance on the Hunter gloves (50/50 for Elevated +2 Strike).", "Awakener's Orb: fodder first, then the Spiked Gloves.", "Prefixes Cannot Be Changed + Harvest Reforge Chaos/Influence or Veiled Chaos. Leave a suffix open for Aspect of the Cat."],
    sell: { type: "Spiked Gloves", rarity: "rare", mods: [{ text: "+# to Maximum Frenzy Charges", min: 1 }, { text: "Non-Vaal Strike Skills target # additional nearby Enemy", min: 2 }] },
    usage: { skills: ["Frenzy", "Flicker Strike"] },
    methods: [{ id: "m0", name: "Awakener + Dominance", base: { ninjaBase: { name: "Spiked Gloves", influence: "Warlord", ilvl: [76, 86] }, note: "Spiked Gloves Warlord (poe.ninja)" },
      stages: [
        { label: "Alt + Aug until +1 Frenzy Charges", cost: [["Alt+Aug", 1]], chance: "1/418" },
        { label: "Hunter fodder: Harvest Attack until the Strike mod", cost: [["Harvest: Reforge Attack", 1]], chance: "1/58" },
        { label: "Exalt/annul until a second Hunter mod", cost: [["Exalted Orb", 1], ["Orb of Annulment", 0.5]], chance: "1/17" },
        { label: "Orb of Dominance (Elevated Strike)", cost: [["Orb of Dominance", 1]], chance: "1/2" },
        { label: "Awakener's Orb", cost: [["Awakener's Orb", 1]], chance: 1 },
        { label: "Prefixes Cannot Be Changed + Reforge Chaos", cost: [["Bench: Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Chaos", 1]], chance: "1/3", est: true },
      ] },
      { id: "buy", name: "Buy Warlord gloves with +1 Frenzy + Dominance", base: { trade: { type: "Spiked Gloves", influences: ["warlord"], noInfluence: true, rarity: "nonunique", mods: [{ text: "+# to Maximum Frenzy Charges", min: 1 }], fractured: false, mirrored: false }, note: "Warlord Spiked Gloves that already have +1 Frenzy (trade, 2nd cheapest)" },
        stages: [
          { label: "Hunter fodder: Harvest Attack until the Strike mod", cost: [["Harvest: Reforge Attack", 1]], chance: "1/58" },
          { label: "Exalt/annul until a second Hunter mod", cost: [["Exalted Orb", 1], ["Orb of Annulment", 0.5]], chance: "1/17" },
          { label: "Orb of Dominance (Elevated Strike)", cost: [["Orb of Dominance", 1]], chance: "1/2" },
          { label: "Awakener's Orb", cost: [["Awakener's Orb", 1]], chance: 1 },
          { label: "Prefixes Cannot Be Changed + Reforge Chaos", cost: [["Bench: Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Chaos", 1]], chance: "1/3", est: true },
        ] }],
  },
  {
    id: "g-accuracy-boots", name: "Accuracy-stacking Stormrider Boots", group: "Gear", category: "Boots", tier: "$$", phases: ["v1", "mid"],
    summary: "Redeemer Stormrider Boots, Deafening Essence of Spite until suppress + res, Matron, Harvest/veiled for prefixes.",
    steps: ["Buy ilvl 86+ Stormrider Boots (83+ if too expensive), Redeemer's Exalted Orb.", "Deafening Essence of Spite until high suppress + res, or two high res.", "Wild Bristle Matron (Suffixes Cannot Be Changed), Harvest reforge / veiled for prefixes + bench."],
    sell: { type: "Stormrider Boots", rarity: "rare", influences: ["redeemer"], mods: [{ text: "+#% chance to Suppress Spell Damage", min: 8 }, { kind: "pseudo", text: "+#% total Elemental Resistance", min: 50 }] },
    usage: { keypassives: ["Precise Technique"] },
    methods: [{ id: "m0", name: "Redeemer + Spite", base: { ninjaBase: { name: "Stormrider Boots", influence: "", ilvl: [83, 86] }, note: "Stormrider Boots ilvl 83+" },
      stages: [
        { label: "Redeemer's Exalted Orb", cost: [["Redeemer's Exalted Orb", 1]], chance: 1 },
        { label: "Deafening Essence of Spite until suppress + res", cost: [["Deafening Essence of Spite", 1]], chance: "1/15", est: true },
        { label: "Matron + Harvest Reforge Attack + bench", cost: [["Beast: Suffixes/Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Attack", 1], ["Bench: mod", 1]], chance: "1/3", est: true },
      ] }],
  },
  {
    id: "g-tailwind-boots", name: "Elevated Tailwind + Onslaught + Elusive (Fugitive Boots)", group: "Gear", category: "Boots", tier: "$$$", phases: ["mid", "late"],
    summary: "Very expensive: Remembrance + imprint, Redeemer + Harvest for Onslaught, Dominance ×2, Hinekora's Lock preview of the Awakener slam.",
    steps: ["ilvl 85+ Fugitive Boots, Orbs of Remembrance to 50–60 strands, imprint.", "Redeemer + Harvest Reforge Physical until T1 Onslaught + a Redeemer mod (~1/60). Dominance 50/50.", "Hunter fodder with Tailwind + a Hunter mod, Dominance 50/50.", "Hinekora's Lock effect via beastcraft (Craicic Croaker + Black Mórrigan), preview the Awakener until a good 3rd suffix + open prefix.", "Harvest Reforge Critical for Elusive, veiled/exalt for the last prefix."],
    sell: { type: "Fugitive Boots", rarity: "rare", mods: [{ text: "#% increased Effect of Tailwind on you", min: 1 }] },
    usage: { skills: ["Lightning Strike"] },
    methods: [{ id: "m0", name: "Lock + Awakener", base: { ninjaBase: { name: "Fugitive Boots", influence: "", ilvl: [85, 86] }, note: "Fugitive Boots ilvl 85+" },
      stages: [
        { label: "Orb of Remembrance + imprint", cost: [["Orb of Remembrance", 1], ["Beast: Imprint", 1]], chance: 1 },
        { label: "Redeemer + Harvest Physical until T1 Onslaught", cost: [["Harvest: Reforge Physical", 1]], chance: "1/60" },
        { label: "Dominance (Onslaught)", cost: [["Orb of Dominance", 1]], chance: "1/2" },
        { label: "Hunter fodder with Tailwind + Dominance", cost: [["Hunter's Exalted Orb", 1], ["Orb of Dominance", 1]], chance: "1/2" },
        { label: "Beast Hinekora's Lock (Croaker + Mórrigan) + Awakener's Orb", cost: [["Beast: Hinekora Lock", 1], ["Awakener's Orb", 1]], chance: 1 },
        { label: "Harvest Reforge Critical (Elusive) + veiled exalt", cost: [["Beast: Suffixes/Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Critical", 1], ["Veiled Exalted Orb", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-shaper-shield", name: "Gain on Block Shaper shield", group: "Gear", category: "Shield", tier: "$", phases: ["start", "v1"],
    summary: "Shaper shield, Harvest Reforge Life (life on block) or Defence (ES on block), exalt/annul.",
    steps: ["Buy a Shaper shield (or Shaper's Exalted Orb on a base).", "Reforge Life (life gain on block) or Reforge Defence (ES on block).", "Exalt/annul, finish with a bench craft."],
    sell: { category: "armour.shield", rarity: "rare", influences: ["shaper"], mods: [{ text: "Recover #% of Life when you Block", min: 3 }] },
    usage: { keypassives: ["Glancing Blows"] },
    methods: [{ id: "m0", name: "Reforge Life", base: { trade: { category: "armour.shield", rarity: "nonunique", influences: ["shaper"], ilvl: [80] }, note: "Any Shaper shield ilvl 80+" },
      stages: [
        { label: "Reforge Life until life on block + good mods", cost: [["Harvest: Reforge Life", 1]], chance: "1/6", est: true },
        { label: "Exalt/annul + bench", cost: [["Exalt/Annul finish", 1], ["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-caster-shield", name: "Caster shield (fractured spell crit)", group: "Gear", category: "Shield", tier: "$", phases: ["start", "v1"],
    summary: "Fractured spell crit base, Reforge Caster for spell damage, exalt res + bench.",
    steps: ["Buy a shield with fractured spell crit (or +1 spell skills).", "Harvest Reforge Caster for spell damage.", "Exalt for res, bench craft. Bigger budget: Prefixes Cannot Be Changed + Reforge Chaos."],
    sell: { category: "armour.shield", rarity: "rare", mods: [{ kind: "fractured", text: "#% increased Spell Critical Strike Chance", min: 60 }, { text: "#% increased Spell Damage", min: 60 }] },
    usage: { skills: ["Spark"] },
    methods: [{ id: "m0", name: "Reforge Caster", base: { trade: { category: "armour.shield", mods: [{ kind: "fractured", text: "#% increased Spell Critical Strike Chance", min: 60 }] }, note: "Fractured spell crit shield" },
      stages: [
        { label: "Reforge Caster until spell damage + good mods", cost: [["Harvest: Reforge Caster", 1]], chance: "1/4", est: true },
        { label: "Exalt res + bench", cost: [["Exalted Orb", 2], ["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-ele-shield", name: "+1 Elemental Spell shield", group: "Gear", category: "Shield", tier: "$$", phases: ["v1", "mid"],
    summary: "Fractured elemental spell damage, Scorn essence for suffixes, Matron + Harvest Reforge element for +1.",
    steps: ["Buy a shield with fractured fire/cold/lightning spell damage.", "Deafening Essence of Scorn + exalt until strong suffixes.", "Matron (Suffixes Cannot Be Changed) + Harvest Reforge <element> guarantees +1 element spells.", "Bench a prefix."],
    sell: { category: "armour.shield", rarity: "rare", anyOf: [{ text: "+# to Level of all Fire Spell Skill Gems", min: 1 }, { text: "+# to Level of all Cold Spell Skill Gems", min: 1 }, { text: "+# to Level of all Lightning Spell Skill Gems", min: 1 }] },
    usage: { skills: ["Arc"] },
    methods: [{ id: "m0", name: "Scorn + Harvest", base: { trade: { category: "armour.shield", mods: [{ kind: "fractured", text: "#% increased Lightning Damage", min: 1 }] }, note: "Fractured lightning damage shield" },
      stages: [
        { label: "Deafening Essence of Scorn + exalt until good suffixes", cost: [["Deafening Essence of Scorn", 1]], chance: "1/10", est: true },
        { label: "Matron + Harvest Reforge Lightning", cost: [["Beast: Suffixes/Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Lightning", 1]], chance: 1 },
        { label: "Bench prefix", cost: [["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-phys-spell-shield", name: "+1 Physical Spell shield", group: "Gear", category: "Shield", tier: "$$", phases: ["v1", "mid"],
    summary: "Fractured spell damage, Harvest Reforge Physical until +1 phys spells (~1/20), then crit + double damage.",
    steps: ["Buy a shield with fractured high spell damage.", "Harvest Reforge Physical until +1 Physical Spell Skills with a free suffix (for Prefixes Cannot Be Changed) – annul when the suffixes are full; an annul that hits +1 Physical Spells means starting over.", "Prefixes Cannot Be Changed + Reforge Caster (spell crit), exalt + bench double damage."],
    sell: { category: "armour.shield", rarity: "rare", mods: [{ text: "+# to Level of all Physical Spell Skill Gems", min: 1 }] },
    usage: { skills: ["Exsanguinate"] },
    methods: [{ id: "m0", name: "Harvest Physical", base: { trade: { category: "armour.shield", mods: [{ kind: "fractured", text: "#% increased Spell Damage", min: 40 }] }, note: "Fractured spell damage shield" },
      stages: [
        { label: "Reforge Physical until +1 Physical Spells, annul until a suffix is free", cost: [["Harvest: Reforge Physical", 1]], chance: "1/20", est: true,
          odds: { kind: "reforge", base: "Titanium Spirit Shield", ilvl: 84, tag: "physical", targets: [{ stat: "physical_spell_skill_gem_level_+", min: 1 }], keep: { type: "WeaponSpellDamage" }, open: { suffix: 1 }, annul: true } },
        { label: "Prefixes Cannot Be Changed + Reforge Caster", cost: [["Bench: Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Caster", 1]], chance: 1 },
        { label: "Exalt + bench double damage", cost: [["Exalted Orb", 1], ["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-block-shield", name: "High block spell damage shield (Titanium)", group: "Gear", category: "Shield", tier: "$$", phases: ["v1", "mid"],
    summary: "Fractured spell damage Titanium Spirit Shield, Deafening Essence of Loathing for spell block, multimod.",
    steps: ["Buy a fractured spell damage Titanium Spirit Shield.", "Deafening Essence of Loathing until high spell block.", "Multimod + double damage + res."],
    sell: { type: "Titanium Spirit Shield", rarity: "rare", mods: [{ text: "#% Chance to Block Spell Damage", min: 8 }, { text: "#% increased Spell Damage", min: 40 }] },
    usage: { keypassives: ["Versatile Combatant"] },
    methods: [{ id: "m0", name: "Loathing", base: { trade: { type: "Titanium Spirit Shield", mods: [{ kind: "fractured", text: "#% increased Spell Damage", min: 40 }] }, note: "Fractured spell damage Titanium Spirit Shield" },
      stages: [
        { label: "Deafening Essence of Loathing until high spell block", cost: [["Deafening Essence of Loathing", 1]], chance: "1/8", est: true },
        { label: "Multimod + 2 bench mods", cost: [["Bench: Multimod", 1], ["Bench: mod", 2]], chance: 1 },
      ] }],
  },
  {
    id: "g-phys-weapon", name: "Physical weapon (fractured, Contempt)", group: "Gear", category: "Weapon", tier: "$$", phases: ["v1", "mid"],
    summary: "Fractured phys base, Deafening Essence of Contempt until prefixes are done, Prefixes Cannot Be Changed + Reforge Speed, Warlord exalt.",
    steps: ["Buy a fractured phys/hybrid phys base (e.g. a two-hand axe).", "Deafening Essence of Contempt until T1–T2 hybrid phys (the essence gives the flat phys) with a free suffix for Prefixes Cannot Be Changed – annul when the suffixes are full; an annul that hits a phys prefix means starting over.", "Prefixes Cannot Be Changed + Reforge Speed (repeat for good attack speed).", "Warlord's Exalted Orb, bench crit or double damage."],
    sell: { category: "weapon.twoaxe", rarity: "rare", pdps: 550, mods: [] },
    usage: { skills: ["Boneshatter"] },
    methods: [{ id: "m0", name: "Contempt + Harvest", base: { trade: { category: "weapon.twoaxe", mods: [{ kind: "fractured", text: "#% increased Physical Damage", min: 155 }], ilvl: [83] }, note: "Fractured %phys two-hand axe ilvl 83+" },
      stages: [
        { label: "Deafening Essence of Contempt until T1–T2 hybrid phys, annul until a suffix is free", cost: [["Deafening Essence of Contempt", 1]], chance: "1/20", est: true,
          odds: { kind: "essence", base: "Vaal Axe", ilvl: 84, essence: "Deafening Essence of Contempt", keep: { type: "LocalPhysicalDamagePercent" },
            targets: [{ stat: "local_physical_damage_+%", min: 65, type: "LocalIncreasedPhysicalDamagePercentAndAccuracyRating" }, { stat: "local_minimum_added_physical_damage", type: "LocalPhysicalDamageTwoHanded" }],
            open: { suffix: 1 }, annul: true } },
        { label: "Prefixes Cannot Be Changed + Reforge Speed", cost: [["Bench: Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Speed", 1]], chance: "1/3", est: true },
        { label: "Warlord's Exalted Orb + bench", cost: [["Warlord's Exalted Orb", 1], ["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-triele-weapon", name: "Triple elemental weapon (fractured)", group: "Gear", category: "Weapon", tier: "$$", phases: ["v1", "mid"],
    summary: "Fractured T1 flat element, deafening essence of another element until the third (1/350), multimod suffixes.",
    steps: ["Buy a fractured T1 flat elemental base (or fracture your own).", "Deafening essence of another element until the third T1 flat (1/350).", "Multimod attack speed + crit, or Prefixes Cannot Be Changed + Reforge Speed."],
    sell: { category: "weapon.onesword", rarity: "rare", mods: [{ text: "Adds # to # Fire Damage (Local)", min: 1 }, { text: "Adds # to # Cold Damage (Local)", min: 1 }, { text: "Adds # to # Lightning Damage (Local)", min: 1 }] },
    usage: { skills: ["Elemental Hit"] },
    methods: [{ id: "m0", name: "Essence", base: { trade: { category: "weapon.onesword", mods: [{ kind: "fractured", text: "Adds # to # Cold Damage (Local)", min: 1 }], ilvl: [83] }, note: "Fractured flat cold sword" },
      stages: [
        { label: "Deafening Essence of Anger until the other two flat elements", cost: [["Deafening Essence of Anger", 1]], chance: "1/350" },
        { label: "Multimod + attack speed + crit", cost: [["Bench: Multimod", 1], ["Bench: mod", 2]], chance: 1 },
      ] }],
  },
  {
    id: "g-dot-wand", name: "Minion Damage + Chaos DoT Multi wand", group: "Gear", category: "Weapon", tier: "$$", phases: ["v1", "mid"],
    summary: "Convoking Wand with fractured chaos DoT multi, Essence of Fear until generic DoT multi, bench the last.",
    steps: ["Buy a Convoking Wand with fractured Chaos DoT Multiplier.", "Deafening Essence of Fear (minion damage) until T1–T2 generic DoT multi with a free prefix for the bench – annul when the prefixes are full; an annul that hits DoT multi or minion damage means starting over.", "Bench craft the DoT prefix."],
    sell: { type: "Convoking Wand", rarity: "rare", mods: [{ text: "+#% to Chaos Damage over Time Multiplier", min: 20 }, { text: "+#% to Damage over Time Multiplier", min: 20 }, { text: "Minions deal #% increased Damage", min: 20 }] },
    usage: { skills: ["Summon Raging Spirit"] },
    methods: [{ id: "m0", name: "Essence of Fear", base: { trade: { type: "Convoking Wand", mods: [{ kind: "fractured", text: "+#% to Chaos Damage over Time Multiplier", min: 20 }] }, note: "Convoking Wand with fractured chaos DoT multi" },
      stages: [
        { label: "Deafening Essence of Fear until T1–T2 DoT multi, annul until a prefix is free", cost: [["Deafening Essence of Fear", 1]], chance: "1/15", est: true,
          odds: { kind: "essence", base: "Convoking Wand", ilvl: 84, essence: "Deafening Essence of Fear", keep: { type: "ChaosDamageOverTimeMultiplier" },
            targets: [{ stat: "dot_multiplier_+", min: 20, type: "GlobalDamageOverTimeMultiplier" }, { stat: "minion_damage_+%", type: "MinionDamageOnWeapon" }],
            open: { prefix: 1 }, annul: true } },
        { label: "Bench DoT prefix", cost: [["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-phys-spell-wand", name: "+2 Physical Spells + Proj Speed wand (Profane)", group: "Gear", category: "Weapon", tier: "$$$", phases: ["v1", "mid", "late"],
    summary: "Profane Wand with fractured proj speed, Corroded + Shuddering + Aetheric for +1 all spells, Cannot Roll Attacks + Add/Remove Physical.",
    steps: ["Profane Wand with fractured T1 Projectile Speed (42-46%).", "3-socket resonator: Corroded + Shuddering + Aetheric until +1 Spell Skills with a free prefix (for Add Physical) and a free suffix (for the bench metamod) – the fractured projectile speed takes one suffix. Annul when the slots are full; an annul that hits +1 Spells means starting over.", "Cannot Roll Attack Modifiers + Harvest Add/Remove Physical for +1 Physical Spells.", "Prefixes Cannot Be Changed + Reforge Critical/Caster, bench the last."],
    sell: { type: "Profane Wand", rarity: "rare", mods: [{ text: "+# to Level of all Spell Skill Gems", min: 1 }, { text: "+# to Level of all Physical Spell Skill Gems", min: 1 }] },
    usage: { skills: ["Exsanguinate"] },
    methods: [{ id: "m0", name: "Fossil + Add/Remove", base: { trade: { type: "Profane Wand", mods: [{ kind: "fractured", text: "#% increased Projectile Speed", min: 42 }] }, note: "Profane Wand with fractured T1 projectile speed (42-46%)" },
      stages: [
        { label: "Corroded + Shuddering + Aetheric until +1 Spells, annul until a prefix and a suffix are free", cost: [["Corroded Fossil", 1], ["Shuddering Fossil", 1], ["Aetheric Fossil", 1], ["Powerful Chaotic Resonator", 1]], chance: "1/20", est: true,
          odds: { kind: "fossil", base: "Profane Wand", ilvl: 84, fossils: ["Corroded Fossil", "Shuddering Fossil", "Aetheric Fossil"], targets: [{ stat: "spell_skill_gem_level_+", min: 1 }], keep: { type: "ProjectileSpeed" }, open: { prefix: 1, suffix: 1 }, annul: true } },
        { label: "Cannot Roll Attacks + Add/Remove Physical", cost: [["Bench: Cannot Roll Attack Modifiers", 1], ["Harvest: Add/Remove Physical", 1]], chance: 1 },
        { label: "Prefixes Cannot Be Changed + Reforge Critical + bench", cost: [["Bench: Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Critical", 1], ["Bench: mod", 1]], chance: "1/2", est: true },
      ] }],
  },
  {
    id: "g-chaos-kinetic", name: "Chaos Attack Kinetic Wand", group: "Gear", category: "Weapon", tier: "$$$", phases: ["v1", "mid"],
    summary: "Kinetic Wand with fractured crit, Deafening Essence of Zeal until crit, lock suffixes + Reforge Chaos for flat chaos.",
    steps: ["Kinetic Wand with fractured crit chance/multi.", "Deafening Essence of Zeal until T1–T2 crit chance (the essence gives attack speed) with a free prefix for the suffix lock – annul when the prefixes are full; an annul that hits crit or attack speed means starting over.", "Lock suffixes + Harvest Reforge Chaos (guaranteed flat chaos).", "Pricier: veiled exalt for chaos pen; cheaper: exalt + bench spell damage."],
    sell: { type: "Kinetic Wand", rarity: "rare", mods: [{ text: "Adds # to # Chaos Damage (Local)", min: 1 }, { text: "#% increased Critical Strike Chance", min: 30 }, { kind: "pseudo", text: "+#% total Attack Speed", min: 15 }] },
    usage: { skills: ["Kinetic Blast"] },
    methods: [{ id: "m0", name: "Zeal + Reforge Chaos", base: { trade: { type: "Kinetic Wand", mods: [{ kind: "fractured", text: "+#% to Global Critical Strike Multiplier", min: 25 }] }, note: "Kinetic Wand with fractured crit multi" },
      stages: [
        { label: "Deafening Essence of Zeal until T1–T2 crit chance, annul until a prefix is free", cost: [["Deafening Essence of Zeal", 1]], chance: "1/10", est: true,
          odds: { kind: "essence", base: "Kinetic Wand", ilvl: 84, essence: "Deafening Essence of Zeal", keep: { type: "CriticalStrikeMultiplier" },
            targets: [{ stat: "local_critical_strike_chance_+%", min: 30, type: "LocalCriticalStrikeChance" }, { stat: "local_attack_speed_+%", type: "LocalIncreasedAttackSpeed" }],
            open: { prefix: 1 }, annul: true } },
        { label: "Lock suffixes + Reforge Chaos", cost: [["Beast: Suffixes/Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Chaos", 1]], chance: 1 },
        { label: "Exalt + bench spell damage", cost: [["Exalted Orb", 1], ["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-plus2-chaos-wand", name: "+2 Chaos/Physical Spell wand", group: "Gear", category: "Weapon", tier: "$$$", phases: ["v1", "mid", "late"],
    summary: "Fractured spell damage wand, Metallic + Corroded + Shuddering for +1 all spells (1/15), Add/Remove Chaos or Physical.",
    steps: ["Wand/Rune Dagger with fractured spell damage.", "Metallic + Corroded + Shuddering until +1 all spells (1/15).", "Annul until an open prefix + suffix, Prefixes Cannot Be Changed + scour.", "Multimod + Prefixes Cannot Be Changed + Cannot Roll Attacks, Harvest Add/Remove Chaos (guaranteed).", "Multimod suffixes or veiled chaos."],
    sell: { category: "weapon.wand", rarity: "rare", mods: [{ text: "+# to Level of all Spell Skill Gems", min: 1 }, { text: "+# to Level of all Chaos Spell Skill Gems", min: 1 }] },
    usage: { skills: ["Essence Drain"] },
    methods: [{ id: "m0", name: "Fossil + Add/Remove", base: { trade: { category: "weapon.wand", mods: [{ kind: "fractured", text: "#% increased Spell Damage", min: 60 }] }, note: "Wand with fractured spell damage" },
      stages: [
        { label: "Metallic + Corroded + Shuddering until +1 all spells", cost: [["Metallic Fossil", 1], ["Corroded Fossil", 1], ["Shuddering Fossil", 1], ["Powerful Chaotic Resonator", 1]], chance: "1/15" },
        { label: "Annul until an open prefix + suffix", cost: [["Orb of Annulment", 2]], chance: "1/2", est: true, restart: true },
        { label: "Multimod + locks + Add/Remove Chaos", cost: [["Bench: Multimod", 1], ["Bench: Prefixes Cannot Be Changed", 1], ["Bench: Cannot Roll Attack Modifiers", 1], ["Harvest: Add/Remove Chaos", 1]], chance: 1 },
        { label: "Multimod suffixes", cost: [["Bench: Multimod", 1], ["Bench: mod", 2]], chance: 1 },
      ] }],
  },
  {
    id: "g-plus2-minion-wand", name: "+2 Minion wand (Convoking)", group: "Gear", category: "Weapon", tier: "$$$", phases: ["v1", "mid", "late"],
    summary: "Convoking Wand ilvl ≤82 with fractured minion damage, Corroded + Metallic + Shuddering for +1 spells & +1 minion (1/18).",
    steps: ["Convoking Wand with fractured high minion damage, ideally ilvl ≤82.", "Corroded + Metallic + Shuddering until +1 all spells + +1 minion (1/18 at ilvl ≤82, 1/120 at 83+).", "Prefixes Cannot Be Changed + scour, 3 bench mods; or Reforge Minion; or veiled chaos."],
    sell: { type: "Convoking Wand", rarity: "rare", mods: [{ text: "+# to Level of all Spell Skill Gems", min: 1 }, { text: "+# to Level of all Minion Skill Gems", min: 1 }] },
    usage: { skills: ["Raise Spectre"] },
    methods: [{ id: "m0", name: "Fossil", base: { trade: { type: "Convoking Wand", mods: [{ kind: "fractured", text: "Minions deal #% increased Damage", min: 30 }], ilvl: [1, 82] }, note: "Convoking Wand ilvl ≤82 with fractured minion damage" },
      stages: [
        { label: "Corroded + Metallic + Shuddering until +1 spells & +1 minion", cost: [["Corroded Fossil", 1], ["Metallic Fossil", 1], ["Shuddering Fossil", 1], ["Powerful Chaotic Resonator", 1]], chance: "1/18" },
        { label: "Prefixes Cannot Be Changed + scour + 3 bench mods", cost: [["Bench: Prefixes Cannot Be Changed", 1], ["Orb of Scouring", 1], ["Bench: Multimod", 1], ["Bench: mod", 2]], chance: 1 },
      ] }],
  },
  {
    id: "g-plus2-bow", name: "+2 Arrow Physical Bow (Spine)", group: "Gear", category: "Weapon", tier: "$$$", phases: ["v1", "mid", "late"],
    summary: "Fractured +2 arrows Spine Bow, Contempt until good hybrid/%phys, veiled chaos or Add/Remove Physical, Reforge Speed.",
    steps: ["Spine Bow with fractured +2 arrows.", "Deafening Essence of Contempt until T1–T2 %phys (the essence gives the flat phys). Multimod and Prefixes Cannot Be Changed need two free suffixes and Add/Remove Physical a free prefix – with the fractured arrows taking a suffix, that usually means annulling; an annul that hits a phys prefix means starting over.", "Hybrid: Prefixes Cannot Be Changed + veiled chaos for %phys. %phys: multimod + Add/Remove Physical for hybrid.", "Prefixes Cannot Be Changed + Reforge Speed, bench crit."],
    sell: { type: "Spine Bow", rarity: "rare", pdps: 380, mods: [{ text: "Bow Attacks fire # additional Arrows", min: 2 }] },
    usage: { skills: ["Tornado Shot"] },
    methods: [{ id: "m0", name: "Contempt + Add/Remove", base: { trade: { type: "Spine Bow", mods: [{ kind: "fractured", text: "Bow Attacks fire # additional Arrows", min: 2 }] }, note: "Spine Bow with fractured +2 arrows" },
      stages: [
        { label: "Deafening Essence of Contempt until T1–T2 %phys, annul until a prefix and two suffixes are free", cost: [["Deafening Essence of Contempt", 1]], chance: "1/15", est: true,
          odds: { kind: "essence", base: "Spine Bow", ilvl: 86, essence: "Deafening Essence of Contempt", keep: { type: "AdditionalArrows" },
            targets: [{ stat: "local_physical_damage_+%", min: 155, type: "LocalPhysicalDamagePercent" }, { stat: "local_minimum_added_physical_damage", type: "LocalPhysicalDamageTwoHanded" }],
            open: { prefix: 1, suffix: 2 }, annul: true } },
        { label: "Multimod + Prefixes Cannot Be Changed + Add/Remove Physical", cost: [["Bench: Multimod", 1], ["Bench: Prefixes Cannot Be Changed", 1], ["Harvest: Add/Remove Physical", 1]], chance: 1 },
        { label: "Prefixes Cannot Be Changed + Reforge Speed + crit", cost: [["Bench: Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Speed", 1], ["Bench: mod", 1]], chance: "1/3", est: true },
      ] }],
  },
  {
    id: "g-quiver", name: "+1 Arrows Quiver", group: "Gear", category: "Quiver", tier: "$$", phases: ["v1", "mid"],
    summary: "Fractured bow crit multi quiver, essence until +1 arrows (1/141), annul, Cannot Roll Attacks + exalt.",
    steps: ["Fractured quiver with crit multi for bows (Feathered/Primal/Broadhead).", "Deafening Essence of Torment/Contempt until +1 arrows (1/141).", "Annul until essence mod + arrows + an open suffix.", "Cannot Roll Attacks + exalt for life/bow damage, bench attack speed."],
    sell: { category: "armour.quiver", rarity: "rare", mods: [{ text: "Bow Attacks fire # additional Arrows", min: 1 }, { kind: "pseudo", text: "+# total maximum Life", min: 60 }] },
    usage: { skills: ["Lightning Arrow"] },
    methods: [{ id: "m0", name: "Essence", base: { trade: { category: "armour.quiver", mods: [{ kind: "fractured", text: "+#% to Critical Strike Multiplier with Bows", min: 15 }] }, note: "Fractured crit multi quiver" },
      stages: [
        { label: "Deafening Essence of Torment until +1 arrows", cost: [["Deafening Essence of Torment", 1]], chance: "1/141" },
        { label: "Annul to a clean base", cost: [["Orb of Annulment", 2]], chance: "1/2", est: true, restart: true },
        { label: "Cannot Roll Attacks + exalt + bench", cost: [["Bench: Cannot Roll Attack Modifiers", 1], ["Exalted Orb", 1], ["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-generic-amulet", name: "Fractured generic amulet (bulk)", group: "Gear", category: "Amulet", tier: "$", phases: ["start", "v1"],
    summary: "Fractured crit multi/ele attack/life amulet, Reforge Chaos or Life, exalt + bench. Bulk early league.",
    steps: ["Buy a fractured crit multi / ele damage with attacks / life amulet.", "Harvest Reforge Chaos (chaos res) or Reforge Life.", "Exalt what is missing, bench the last."],
    sell: { category: "accessory.amulet", rarity: "rare", mods: [{ kind: "pseudo", text: "+# total maximum Life", min: 60 }, { kind: "pseudo", text: "+#% total to Chaos Resistance", min: 20 }, { kind: "pseudo", text: "+#% total Elemental Resistance", min: 40 }] },
    usage: { keypassives: [] },
    methods: [{ id: "m0", name: "Reforge Chaos", base: { trade: { category: "accessory.amulet", mods: [{ kind: "fractured", text: "+# to maximum Life", min: 60 }] }, note: "Fractured life amulet" },
      stages: [
        { label: "Reforge Chaos until good chaos res + mods", cost: [["Harvest: Reforge Chaos", 1]], chance: "1/5", est: true },
        { label: "Exalt + bench", cost: [["Exalted Orb", 2], ["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-simplex", name: "% Attributes Simplex Amulet", group: "Gear", category: "Amulet", tier: "$$$", phases: ["v1", "mid", "late"],
    summary: "Shaper Simplex, essence for T1 % attributes (1/87), fodder with a specific % attribute (Fundamental 1/26), Awakener, Reforge Influence.",
    steps: ["Simplex Amulet + Shaper's Exalted Orb (or buy Shaper), scour, transmute, imprint.", "Cheap essence until T1 % attributes (1/87).", "Fodder with the right influence: Fundamental Fossil until T1 % attribute (1/26).", "Awakener's Orb: fodder first, then the Simplex.", "Lock suffixes + Harvest Reforge Influence for damage per 15 attribute (1/8 int, 1/9 dex, 1/28 str)."],
    sell: { type: "Simplex Amulet", rarity: "rare", mods: [{ text: "#% increased Attributes", min: 1 }], anyOf: [{ text: "#% increased Strength", min: 1 }, { text: "#% increased Dexterity", min: 1 }, { text: "#% increased Intelligence", min: 1 }] },
    usage: { keypassives: [] },
    methods: [{ id: "m0", name: "Awakener", base: { ninjaBase: { name: "Simplex Amulet", influence: "", ilvl: [83, 86] }, note: "Uninfluenced Simplex Amulet (poe.ninja)" },
      stages: [
        { label: "Shaper's Exalted Orb", cost: [["Shaper's Exalted Orb", 1]], chance: 1 },
        { label: "Imprint + essence until T1 % attributes", cost: [["Beast: Imprint", 0.05], ["Screaming Essence of Contempt", 1]], chance: "1/87" },
        { label: "Fodder: Fundamental Fossil until T1 % attribute", cost: [["Fundamental Fossil", 1], ["Primitive Chaotic Resonator", 1]], chance: "1/26" },
        { label: "Awakener's Orb", cost: [["Awakener's Orb", 1]], chance: 1 },
        { label: "Lock suffixes + Reforge Influence (int)", cost: [["Beast: Suffixes/Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Influence", 1]], chance: "1/8" },
      ] }],
  },
  {
    id: "g-plus2-amulet", name: "+2 Spell Amulet (fractured)", group: "Gear", category: "Amulet", tier: "$$$", phases: ["v1", "mid", "late"],
    summary: "Fractured DoT/crit multi amulet, alt until +1 spells (1/1700), regal, Cannot Roll Attacks + Add/Remove for the specific +1.",
    steps: ["Fractured DoT multi or crit multi amulet.", "Alt spam until +1 Spell Skills (1/1700), regal.", "Bench multimod + Cannot Roll Attacks, Harvest Add/Remove (e.g. Chaos for +1 chaos).", "Finish with multimod or veiled chaos."],
    sell: { category: "accessory.amulet", rarity: "rare", anyOfMin: 2, anyOf: [{ text: "+# to Level of all Spell Skill Gems", min: 1 }, { text: "+# to Level of all Chaos Spell Skill Gems", min: 1 }, { text: "+# to Level of all Cold Spell Skill Gems", min: 1 }, { text: "+# to Level of all Physical Spell Skill Gems", min: 1 }, { text: "+# to Level of all Fire Spell Skill Gems", min: 1 }, { text: "+# to Level of all Lightning Spell Skill Gems", min: 1 }, { text: "+# to Level of all Chaos Skill Gems", min: 1 }, { text: "+# to Level of all Cold Skill Gems", min: 1 }, { text: "+# to Level of all Physical Skill Gems", min: 1 }, { text: "+# to Level of all Fire Skill Gems", min: 1 }, { text: "+# to Level of all Lightning Skill Gems", min: 1 }] },
    usage: { skills: ["Essence Drain"] },
    methods: [{ id: "m0", name: "Alt + Add/Remove", base: { trade: { category: "accessory.amulet", mods: [{ kind: "fractured", text: "+#% to Damage over Time Multiplier", min: 15 }] }, note: "Fractured DoT multi amulet" },
      stages: [
        { label: "Alt spam until +1 Spell Skills", cost: [["Orb of Alteration", 1]], chance: "1/1700" },
        { label: "Regal + multimod + Cannot Roll Attacks + Add/Remove Chaos", cost: [["Regal Orb", 1], ["Bench: Multimod", 1], ["Bench: Cannot Roll Attack Modifiers", 1], ["Harvest: Add/Remove Chaos", 1]], chance: 1 },
        { label: "Multimod finish", cost: [["Bench: mod", 2]], chance: 1 },
      ] },
      { id: "buy", name: "Buy the fractured amulet with +1 Spells + Add/Remove", base: { trade: { category: "accessory.amulet", rarity: "nonunique", noInfluence: true, mirrored: false, mods: [{ kind: "fractured", text: "+#% to Damage over Time Multiplier", min: 15 }, { text: "+# to Level of all Spell Skill Gems", min: 1 }] }, note: "Fractured DoT multi amulet that already has +1 Spell Skills (trade, 2nd cheapest)" },
        stages: [
          { label: "Regal + multimod + Cannot Roll Attacks + Add/Remove Chaos", cost: [["Regal Orb", 1], ["Bench: Multimod", 1], ["Bench: Cannot Roll Attack Modifiers", 1], ["Harvest: Add/Remove Chaos", 1]], chance: 1 },
          { label: "Multimod finish", cost: [["Bench: mod", 2]], chance: 1 },
        ] }],
  },
  {
    id: "g-focused-4", name: "Focused +4 Amulet", group: "Gear", category: "Amulet", tier: "$$$", phases: ["mid", "late"],
    summary: "Focused Amulet, chaos/essence until +2 all spells (1/900), annul clean, Cannot Roll Attacks + Harvest augment a specific +2 (50% brick).",
    steps: ["Buy an uninfluenced Focused Amulet.", "Chaos Orb or a cheap essence until +2 all spells (1/900).", "Annul until only +2 remains (2/3 then 1/2 – otherwise restart).", "Cannot Roll Attacks + Harvest augment a specific +2 (50% brick risk).", "Bench cast speed / min charges, or Reforge Crit/Caster."],
    sell: { type: "Focused Amulet", rarity: "rare", anyOf: [{ text: "+# to Level of all Spell Skill Gems", min: 2 }, { text: "+# to Level of all Skill Gems", min: 2 }] },
    usage: { skills: ["Arc"] },
    methods: [{ id: "m0", name: "Chaos + annul + augment", base: { ninjaBase: { name: "Focused Amulet", influence: "", ilvl: [84, 86] }, note: "Focused Amulet (poe.ninja)" },
      stages: [
        { label: "Chaos Orb until +2 all spells", cost: [["Chaos Orb", 1]], chance: "1/900" },
        { label: "Annul clean (2/3 × 1/2)", cost: [["Orb of Annulment", 2]], chance: "1/3", restart: true },
        { label: "Cannot Roll Attacks + Harvest Add/Remove (50% brick)", cost: [["Bench: Cannot Roll Attack Modifiers", 1], ["Harvest: Add/Remove Cold", 1]], chance: "1/2", restart: true },
        { label: "Bench the last mod", cost: [["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-talisman", name: "+2 Spell Talisman (Gilded + Ducat)", group: "Gear", category: "Amulet", tier: "$$$", phases: ["mid", "late"],
    summary: "Talisman with a good implicit, Gilded Fossil, alt until +1 spells, imprint, regal, Add/Remove, Ukatoa's Ducat.",
    steps: ["Talisman with the desired implicit, Gilded Fossil.", "Alt spam until +1 Spell Skills, imprint, regal (revert on a prefix).", "Cannot Roll Attacks, imprint, Add/Remove Cold/Physical/Chaos.", "Lock prefixes, life, Reforge Critical/Caster or veiled exalt.", "Ukatoa's Ducat for an Eldritch/Influence implicit."],
    sell: { category: "accessory.amulet", rarity: "rare", anyOfMin: 2, anyOf: [{ text: "+# to Level of all Spell Skill Gems", min: 1 }, { text: "+# to Level of all Chaos Spell Skill Gems", min: 1 }, { text: "+# to Level of all Cold Spell Skill Gems", min: 1 }, { text: "+# to Level of all Physical Spell Skill Gems", min: 1 }, { text: "+# to Level of all Fire Spell Skill Gems", min: 1 }, { text: "+# to Level of all Lightning Spell Skill Gems", min: 1 }, { text: "+# to Level of all Chaos Skill Gems", min: 1 }, { text: "+# to Level of all Cold Skill Gems", min: 1 }, { text: "+# to Level of all Physical Skill Gems", min: 1 }, { text: "+# to Level of all Fire Skill Gems", min: 1 }, { text: "+# to Level of all Lightning Skill Gems", min: 1 }] },
    usage: { skills: ["Essence Drain"] },
    methods: [{ id: "m0", name: "Gilded + Ducat", base: { chaos: 50, note: "Talisman with a good implicit (manual price ~50c)" },
      stages: [
        { label: "Gilded Fossil", cost: [["Gilded Fossil", 1]], chance: 1 },
        { label: "Alt spam until +1 Spell Skills", cost: [["Orb of Alteration", 1]], chance: "1/1700", est: true },
        { label: "Imprint + regal (suffix)", cost: [["Beast: Imprint", 1], ["Regal Orb", 1]], chance: "1/2" },
        { label: "Cannot Roll Attacks + Add/Remove Cold", cost: [["Bench: Cannot Roll Attack Modifiers", 1], ["Harvest: Add/Remove Cold", 1]], chance: 1 },
        { label: "Lock prefixes + Reforge Critical", cost: [["Bench: Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Critical", 1]], chance: "1/2", est: true },
        { label: "Ukatoa's Ducat", cost: [["Ukatoa's Ducat", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-chaos-ring", name: "Chaos Res ring (Amethyst)", group: "Gear", category: "Ring", tier: "$", phases: ["start", "v1"],
    summary: "Fractured Amethyst Ring (life/res/attribute), Reforge Chaos until chaos res + life, exalt, bench ele + chaos res.",
    steps: ["Fractured life/attribute/res Amethyst Ring (or a Jun ring).", "Harvest Reforge Chaos until good chaos res + life, exalt as needed.", "Bench elemental + chaos res."],
    sell: { type: "Amethyst Ring", rarity: "rare", mods: [{ kind: "pseudo", text: "+# total maximum Life", min: 50 }, { kind: "pseudo", text: "+#% total to Chaos Resistance", min: 40 }] },
    usage: { keypassives: [] },
    methods: [{ id: "m0", name: "Reforge Chaos", base: { trade: { type: "Amethyst Ring", mods: [{ kind: "fractured", text: "+# to maximum Life", min: 40 }] }, note: "Fractured life Amethyst Ring" },
      stages: [
        { label: "Reforge Chaos until chaos res + life", cost: [["Harvest: Reforge Chaos", 1]], chance: "1/6", est: true },
        { label: "Exalt + bench", cost: [["Exalted Orb", 1], ["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-curse-ring", name: "Curse on Hit ring (Warlord)", group: "Gear", category: "Ring", tier: "$", phases: ["start", "v1", "mid"],
    summary: "Warlord Vermillion/Amethyst, Reforge Caster for Flammability/Vulnerability on Hit.",
    steps: ["Warlord Vermillion or Amethyst Ring.", "Harvest Reforge Caster until Flammability/Vulnerability on Hit.", "Exalt + bench for life and res."],
    sell: { category: "accessory.ring", rarity: "rare", anyOf: [{ text: "Curse Enemies with Flammability on Hit" }, { text: "Curse Enemies with Vulnerability on Hit" }] },
    usage: { skills: ["Righteous Fire"] },
    methods: [{ id: "m0", name: "Reforge Caster", base: { ninjaBase: { name: "Vermillion Ring", influence: "Warlord", ilvl: [75, 86] }, note: "Warlord Vermillion Ring (poe.ninja)" },
      stages: [
        { label: "Reforge Caster until curse on hit", cost: [["Harvest: Reforge Caster", 1]], chance: "1/6", est: true },
        { label: "Exalt + bench", cost: [["Exalted Orb", 2], ["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-bone-ring", name: "Bone Ring (minion)", group: "Gear", category: "Ring", tier: "$$", phases: ["v1", "mid"],
    summary: "Fractured Bone Ring, Reforge Caster for minion attack/cast speed, Matron + Reforge Minion for minion damage.",
    steps: ["Fractured life/chaos res/minion speed Bone Ring.", "Reforge Caster (minion speed) or Chaos (res) until good suffixes.", "Matron + Reforge Minion (Crystallised Rancour) for the minion damage prefix.", "Exalt + bench life or -mana cost."],
    sell: { type: "Bone Ring", rarity: "rare", mods: [{ text: "Minions deal #% increased Damage", min: 15 }, { text: "Minions have #% increased Attack and Cast Speed", min: 5 }] },
    usage: { skills: ["Raise Spectre"] },
    methods: [{ id: "m0", name: "Reforge Caster + Minion", base: { trade: { type: "Bone Ring", mods: [{ kind: "fractured", text: "+# to maximum Life", min: 30 }] }, note: "Fractured life Bone Ring" },
      stages: [
        { label: "Reforge Caster until minion speed + good suffix", cost: [["Harvest: Reforge Caster", 1]], chance: "1/6", est: true },
        { label: "Matron + Reforge Minion", cost: [["Beast: Suffixes/Prefixes Cannot Be Changed", 1], ["Harvest: Reforge Minion", 1]], chance: 1 },
        { label: "Exalt + bench", cost: [["Exalted Orb", 1], ["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-dot-ring", name: "DoT Multi ring (Essence of Delirium)", group: "Gear", category: "Ring", tier: "$$", phases: ["v1", "mid"],
    summary: "Fractured life Amethyst/Vermillion, Essence of Delirium (DoT multi) until good res.",
    steps: ["Fractured life Amethyst or Vermillion Ring.", "Essence of Delirium until good res (strength is valuable for some DoT builds).", "Niche – depends on the meta."],
    sell: { category: "accessory.ring", rarity: "rare", mods: [{ text: "+#% to Damage over Time Multiplier", min: 1 }, { kind: "pseudo", text: "+#% total Elemental Resistance", min: 50 }] },
    usage: { skills: ["Righteous Fire"] },
    methods: [{ id: "m0", name: "Essence of Delirium", base: { trade: { type: "Vermillion Ring", mods: [{ kind: "fractured", text: "+# to maximum Life", min: 40 }] }, note: "Fractured life Vermillion Ring" },
      stages: [
        { label: "Essence of Delirium until good res", cost: [["Essence of Delirium", 1]], chance: "1/10", est: true },
        { label: "Bench", cost: [["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-helical", name: "Helical attribute ring", group: "Gear", category: "Ring", tier: "$$$", phases: ["v1", "mid", "late"],
    summary: "Helical Ring, Deafening Essence of Scorn until a T1 attribute, Ducats to reroll the attribute.",
    steps: ["Helical Ring, Deafening Essence of Scorn (or Delirium) until T1 str/dex/int.", "Ducats to change the attribute for the meta.", "All attributes craft, or annul the prefix + Suffixes Cannot Be Changed + Add/Remove Chaos for chaos res."],
    sell: { type: "Helical Ring", rarity: "rare", anyOf: [{ text: "+# to Strength", min: 50 }, { text: "+# to Dexterity", min: 50 }, { text: "+# to Intelligence", min: 50 }] },
    usage: { keypassives: [] },
    methods: [{ id: "m0", name: "Scorn", base: { ninjaBase: { name: "Helical Ring", influence: "", ilvl: [83, 86] }, note: "Helical Ring (poe.ninja)" },
      stages: [
        { label: "Deafening Essence of Scorn until a T1 attribute", cost: [["Deafening Essence of Scorn", 1]], chance: "1/12", est: true },
        { label: "Bench all attributes", cost: [["Bench: mod", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-belt", name: "Stygian Vise / Cord Belt (Envy)", group: "Gear", category: "Belt", tier: "$", phases: ["start", "v1"],
    summary: "ilvl 86 Stygian Vise in bulk, Essence of Envy for chaos res, look for high life, exalt res, bench chaos + ele res.",
    steps: ["Buy ilvl 86 Stygian Vise in bulk (83–84 early).", "Deafening Essence of Envy (Screaming early) until high life.", "Exalt open affixes for res, keep a suffix for the chaos + ele res craft.", "Best belts: Hunter's Exalted Orb for % life."],
    sell: { type: "Stygian Vise", rarity: "rare", mods: [{ kind: "pseudo", text: "+# total maximum Life", min: 90 }, { kind: "pseudo", text: "+#% total to Chaos Resistance", min: 25 }, { kind: "pseudo", text: "+#% total Elemental Resistance", min: 60 }] },
    usage: { keypassives: [] },
    methods: [{ id: "m0", name: "Envy spam", base: { ninjaBase: { name: "Stygian Vise", influence: "", ilvl: [86, 86] }, note: "Stygian Vise ilvl 86 (poe.ninja)" },
      stages: [
        { label: "Deafening Essence of Envy until high life", cost: [["Deafening Essence of Envy", 1]], chance: "1/8", est: true },
        { label: "Exalt res + bench chaos/ele res", cost: [["Exalted Orb", 2], ["Bench: mod", 1]], chance: "1/2", est: true },
      ] }],
  },
  {
    id: "g-dot-jewel", name: "DoT jewels (fractured)", group: "Gear", category: "Jewel", tier: "$", phases: ["start", "v1", "mid"],
    summary: "Fractured faster ailments / DoT multi jewel, Reforge Life for a second damage mod, exalt open affixes.",
    steps: ["Fractured faster damaging ailments or DoT multi jewel.", "Harvest Reforge Life for a second damage mod (or a specific type like Fire).", "Exalt open affixes, look out for max res."],
    sell: { category: "jewel", rarity: "rare", mods: [{ text: "+#% to Damage over Time Multiplier", min: 1 }, { kind: "pseudo", text: "+# total maximum Life" }] },
    usage: { keypassives: [] },
    methods: [{ id: "m0", name: "Reforge Life", base: { trade: { category: "jewel", mods: [{ kind: "fractured", text: "+#% to Damage over Time Multiplier", min: 1 }] }, note: "Fractured DoT multi jewel" },
      stages: [
        { label: "Reforge Life until %life + DoT mod", cost: [["Harvest: Reforge Life", 1]], chance: "1/6", est: true },
        { label: "Exalt", cost: [["Exalted Orb", 1]], chance: 1 },
      ] }],
  },
  {
    id: "g-crit-jewel", name: "Crit jewels (fractured)", group: "Gear", category: "Jewel", tier: "$$", phases: ["v1", "mid"],
    summary: "Fractured life/ES/crit multi jewel, Reforge Critical until 2 crit multi + life/ES.",
    steps: ["Fractured life, ES or crit multi jewel.", "Harvest Reforge Critical, exalt open affixes.", "Goal: 2 crit multi + life/ES. Max res / mine speed are valuable too."],
    sell: { category: "jewel", rarity: "rare", mods: [{ text: "#% increased maximum Life", min: 5 }, { text: "+#% to Global Critical Strike Multiplier", min: 12 }] },
    usage: { keypassives: [] },
    methods: [{ id: "m0", name: "Reforge Critical", base: { trade: { category: "jewel", mods: [{ kind: "fractured", text: "#% increased maximum Life", min: 5 }] }, note: "Fractured %life jewel" },
      stages: [
        { label: "Reforge Critical until 2 crit multi", cost: [["Harvest: Reforge Critical", 1]], chance: "1/8", est: true },
        { label: "Exalt/annul", cost: [["Exalted Orb", 1], ["Orb of Annulment", 0.5]], chance: 1 },
      ] }],
  },
];

// What the finished item is expected to look like, beyond what the trade search requires.
// (Search mods, the base's fractured mod, notables etc. are listed automatically.)
const RESULTS = {
  "g-suppress": ["High-tier life (Essence of Greed)", "Two or three good resistances", "Crafted mod"],
  "g-dense-armour": ["Tier 1-2 flat, % and hybrid % ES prefixes", "Good suffixes from eldritch chaos/annul", "Crafted mod"],
  "g-archdemon": ["Shaper + Elder influence", "Socketed Gems are Supported by Level 20 Concentrated Effect", "+3% to Critical Strike Chance (base crit)", "+1 to Level of Socketed AoE Gems (crafted)"],
  "g-8link-gloves": ["Shaper + Elder influence", "High-tier Cast Speed (Essence of Horror)", "+% to Critical Strike Multiplier for Spells", "Projectile speed (crafted)"],
  "g-strike-gloves": ["Warlord + Hunter influence", "Elevated: Non-Vaal Strike Skills target 2 additional nearby Enemies", "+1 to Maximum Frenzy Charges", "Open suffix for Level 30 Aspect of the Cat (crafted)"],
  "g-accuracy-boots": ["Redeemer influence", "High-tier Spell Suppression + a resistance", "Redeemer prefix (accuracy/movement)", "Crafted mod"],
  "g-tailwind-boots": ["Redeemer + Hunter influence", "Elevated Tailwind", "Elevated Onslaught", "Elusive (Redeemer prefix)", "Spell Suppression or high resistance", "Movement Speed or Life"],
  "g-shaper-shield": ["Shaper influence", "Recover % of Life on Block (or ES on Block)", "Resistances", "Crafted mod"],
  "g-caster-shield": ["Spell damage", "Resistances", "Crafted mod"],
  "g-ele-shield": ["+1 to Level of all Fire/Cold/Lightning Spell Skill Gems", "Spell crit chance/multi or resistances", "Crafted prefix"],
  "g-phys-spell-shield": ["Spell Critical Strike Chance", "Life or Chance to Block", "Double damage (crafted)"],
  "g-block-shield": ["Double damage (crafted)", "Resistance (crafted)"],
  "g-phys-weapon": ["Tier 1-2 flat + % + hybrid physical", "Good attack speed (Reforge Speed)", "Warlord suffix", "Crit chance or double damage (crafted)"],
  "g-triele-weapon": ["All three flat elements tier 1", "Attack speed + crit (multimod)"],
  "g-dot-wand": ["Generic Damage over Time Multiplier", "Good suffixes", "DoT prefix (crafted)"],
  "g-phys-spell-wand": ["Spell damage", "Critical Strike Multiplier", "Cast Speed", "Crafted last mod"],
  "g-chaos-kinetic": ["High-tier crit chance or multi", "Chaos penetration or spell damage"],
  "g-plus2-chaos-wand": ["Chaos spell damage", "Cast speed, crit multi or double damage", "Crafted suffixes (multimod)"],
  "g-plus2-minion-wand": ["Minion attack and cast speed", "Trigger a socketed spell every 8 seconds (crafted)", "Or crit chance/multi via Reforge Minion"],
  "g-plus2-bow": ["Tier 1 hybrid + % physical damage", "Good attack speed", "Critical strike chance (crafted)"],
  "g-quiver": ["Essence mod (e.g. lightning/physical damage to attacks)", "Damage with bows", "Attack speed (crafted)"],
  "g-generic-amulet": ["Crit multi / ele damage with attacks", "Crafted mod"],
  "g-simplex": ["Damage per 15 attribute (Reforge Influence)", "Open prefix or crafted mod"],
  "g-plus2-amulet": ["Crafted suffixes or veiled chaos/elemental resistance"],
  "g-focused-4": ["+2 to a specific spell type (Harvest augment)", "Cast speed / minimum charges / crit multi"],
  "g-talisman": ["Eldritch/Influence implicit (Ducat)", "Life", "Crit, cast speed or mine throwing speed"],
  "g-chaos-ring": ["Elemental + chaos resistance (crafted)"],
  "g-curse-ring": ["Warlord influence", "Life", "Resistances"],
  "g-bone-ring": ["Life or -mana cost"],
  "g-dot-ring": ["Strength for some DoT builds"],
  "g-helical": ["All attributes (crafted)"],
  "g-belt": ["Chaos + ele res (crafted)", "Bonus: flask effect duration/charges, armour"],
  "g-dot-jewel": ["Second damage mod"],
  "g-crit-jewel": ["Second crit multiplier mod"],
};
for (const g of gear) g.result = RESULTS[g.id] || [];

for (const c of [...gear, ...clusters, ...fractured]) c.source ||= "WizChamp's League Start Wealth Plan";

export const crafts = [...gear, ...pohx, ...community, ...clusters, ...fractured, ...fracturedT2, ...scan];
