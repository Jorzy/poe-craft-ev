// Fractured bases: which bases are worth fracturing right now. Only T1 is worth fracturing, so every
// entry with a tiered mod requires its top tier (from RePoE, 3.30). Essence routes are used only where
// the essence really gives that mod at T1 (checked against RePoE essences.json).
//
// Each entry is priced two ways:
//   Fracturing Orb  – get the target mod on a rare with 4+ mods (alt/regal/exalt or an essence),
//                     then a Fracturing Orb fractures one random mod (1/4 with 4 mods, ~1/4.3 on essence rares).
//                     A miss leaves a fractured item with the wrong mod, so the whole attempt restarts.
//   Fractured Fossil – reroll a fresh base with Fractured Fossil (+ an optional helper fossil).
//                     Hit = the target mod rolls AND is the one that gets fractured (~1/4.5 of mods).
//                     A miss also consumes the base.
//
// `sell` is the trade search for the finished fractured base. Where a gear craft starts from that base,
// the search is identical, so both share one trade lookup (see `usedBy`).

// A rare from an essence/fossil has 4 (8/12), 5 (3/12) or 6 (1/12) mods; a Fracturing Orb hits
// the right one with chance E[1/n] = 0.2306, i.e. about 1/4.34.
const ESSENCE_K = 1 / ((8 / 12) / 4 + (3 / 12) / 5 + (1 / 12) / 6);

const RESONATOR = { 1: "Primitive Chaotic Resonator", 2: "Potent Chaotic Resonator", 3: "Powerful Chaotic Resonator" };

const OPTS = new WeakMap(); // craft -> the options it was built from (for tier variants)

// poe.ninja's highest level is 86, which means 86 and up – so a range ending there has no upper limit.
const ilvlText = ([lo, hi]) => (hi >= 86 ? `${lo}+` : lo > 1 ? `${lo}–${hi}` : `≤${hi}`);

// The owner buys armour bases with extra quality (1 Jan 2027). Only a text and a link on the page – pricing it would double the base searches.
const ARMOUR = new Set(["Body Armour", "Helmet", "Gloves", "Boots", "Shield"]);

export function fracture(o) {
  const target = { kind: "fractured", text: o.mod, min: o.min };
  // extraMods: other stats of the same (hybrid) mod – fractured too, so they pin the hybrid
  const extra = (o.extraMods || []).map((m) => ({ kind: "fractured", text: m.text, min: m.min }));
  const sell = { ...(o.type ? { type: o.type } : {}), ...(o.category ? { category: o.category } : {}), mods: [target, ...extra], ...(o.sellIlvl ? { ilvl: o.sellIlvl } : {}) };
  const base = { ninjaBase: { name: o.base, influence: "", ilvl: o.baseIlvl }, note: `${o.base} ilvl ${ilvlText(o.baseIlvl)} (poe.ninja)` };

  // Route to the target mod on a rare with 4+ mods
  let prep, k;
  if (o.essence) {
    prep = [
      { label: `${o.essence} (guarantees the mod)`, cost: [[o.essence, 1]], chance: 1 },
      { label: "Exalt if the item has fewer than 4 mods", cost: [["Exalted Orb", 0.3]], chance: 1 },
    ];
    k = ESSENCE_K;
  } else if (o.hollow) {
    prep = [
      { label: "Hollow Fossil (guarantees the abyssal socket)", cost: [["Hollow Fossil", 1], [RESONATOR[1], 1]], chance: 1 },
      { label: "Exalt if the item has fewer than 4 mods", cost: [["Exalted Orb", 0.3]], chance: 1 },
    ];
    k = ESSENCE_K;
  } else {
    prep = [
      { label: `Alt + Aug until ${o.short}`, cost: [["Alt+Aug", 1]], chance: o.alt, est: !o.altFromGuide,
        ...(o.target && !o.altFromGuide ? { odds: { kind: "alt", base: o.base, ilvl: o.baseIlvl[1], target: o.target } } : {}) },
      { label: "Regal + Exalt to reach 4 mods", cost: [["Regal+Exalt", 1]], chance: 1 },
    ];
    k = 4;
  }
  const orb = {
    id: "orb", name: "Fracturing Orb", base,
    stages: [...prep, { label: `Fracturing Orb hits ${o.short}`, cost: [["Fracturing Orb", 1]], chance: 1 / k, restart: true }],
  };

  // Buy instead of roll: an item that already has the mod (not fractured, corrupted, mirrored or influenced),
  // then Fracturing Orb. A miss fractures the wrong mod, so every attempt buys a new item.
  const buyMods = [{ text: o.mod, min: o.min }, ...(o.extraMods || []).map((m) => ({ text: m.text, min: m.min }))];
  const buy = {
    id: "buy", name: "Buy an item with the mod + Fracturing Orb",
    base: {
      trade: { ...(o.type ? { type: o.type } : {}), ...(o.category ? { category: o.category } : {}), rarity: "nonunique", mods: buyMods, fractured: false, mirrored: false, noInfluence: true, ...(o.sellIlvl ? { ilvl: o.sellIlvl } : {}) },
      note: `${o.type || o.base} with ${o.short}, not fractured (trade, 2nd cheapest)`,
    },
    stages: [
      { label: "Regal/Exalt up to 4 mods if it has fewer (the Fracturing Orb needs a rare with 4+)", cost: [["Regal+Exalt", 0.5]], chance: 1, est: true },
      { label: `Fracturing Orb hits ${o.short} (a miss: buy another)`, cost: [["Fracturing Orb", 1]], chance: 1 / ESSENCE_K, restart: true },
    ],
  };

  // helpers: alternative helper-fossil sets, one Fractured Fossil method each (the page shows the cheapest)
  const helperSets = o.helpers || [o.helper ? [o.helper] : []];
  const fossilChance = o.fossilChance ?? (o.pModOnRare ? o.pModOnRare / 4.5 : 0.01);
  const fossils = helperSets.map((hs, i) => ({
    id: i ? `fossil-${i + 1}` : "fossil", name: `Fractured Fossil${hs.length ? " + " + hs.join(" + ") : ""}`, base,
    stages: [{
      label: `${["Fractured Fossil", ...hs].join(" + ")} until ${o.short} rolls and is the fractured mod`,
      cost: [["Fractured Fossil", 1], ...hs.map((h) => [h, 1]), [RESONATOR[1 + hs.length], 1]],
      chance: fossilChance, restart: true, est: !o.fossilFromGuide,
      ...(o.target && !o.fossilFromGuide ? { odds: { kind: "fossil", base: o.base, ilvl: o.baseIlvl[1], fossils: ["Fractured Fossil", ...hs], target: o.target, fracture: true } } : {}),
    }],
  }));

  const craft = {
    id: o.id, name: o.name, group: "Fractured", category: o.slot, tier: o.tier || "$$", phases: o.phases || ["v1", "mid", "late"],
    summary: o.summary || `Fractured ${o.short} on ${o.base}. Used as the starting point for other crafts, so demand follows the meta.`,
    steps: [
      `Buy ${o.base} (ilvl ${ilvlText(o.baseIlvl)}).${ARMOUR.has(o.slot) ? " Extra quality (21%+) usually costs only a little more." : ""}`,
      o.essence ? `Spam ${o.essence} – it guarantees ${o.short}.` : o.hollow ? "Hollow Fossil guarantees the abyssal socket." : `Alt + Aug until ${o.short}${o.altFromGuide ? ` (${o.alt}, from the guide)` : ""}, then Regal + Exalt to reach 4 mods.`,
      `Fracturing Orb: ${k === 4 ? "1/4" : "≈1/4.3"}. A miss: start over.`,
      `Alternative: ${helperSets.map((hs) => ["Fractured Fossil", ...hs].join(" + ")).join(" or ")} on a fresh base.`,
      ...(o.noBuy ? [] : [`Or buy one that already has ${o.short} and Fracturing Orb it – often the cheapest.`]),
      ...(o.extraSteps || []),
    ],
    usedBy: o.usedBy || [],
    sell,
    usage: o.usage || { keypassives: [] },
    methods: [orb, ...fossils, ...(o.noBuy ? [] : [buy])],
    ...(o.scan ? { scan: true, source: o.source, defence: o.defence } : {}),
  };
  OPTS.set(craft, o);
  return craft;
}

export const fractured = [
  fracture({
    id: "fr-spine-arrows", target: { stat: "number_of_additional_arrows", min: 2 }, name: "Spine Bow – fractured +2 Arrows", slot: "Bow", tier: "$$$",
    base: "Spine Bow", baseIlvl: [86, 86], type: "Spine Bow", mod: "Bow Attacks fire # additional Arrows", min: 2, short: "+2 Arrows",
    alt: "1/591", altFromGuide: true, pModOnRare: 1 / 200,
    usedBy: ["g-plus2-bow"], usage: { skills: ["Tornado Shot"] },
    extraSteps: ["+2 Arrows only rolls on ilvl 86 bases."],
  }),
  fracture({
    id: "fr-necrotic-suppress", target: { stat: "base_spell_suppression_chance_%", min: 20 }, name: "Necrotic Armour – fractured T1 Suppress", slot: "Body Armour", tier: "$$$",
    base: "Necrotic Armour", baseIlvl: [86, 86], type: "Necrotic Armour", mod: "+#% chance to Suppress Spell Damage", min: 20, short: "T1 Suppress (20–22)",
    alt: "1/150", altFromGuide: true, pModOnRare: 1 / 40,
    usage: { keypassives: ["Acrobatics"] },
    extraSteps: ["Needs ilvl 86 for the top suppress tier."],
  }),
  fracture({
    id: "fr-convoking-minion", target: { stat: "minion_damage_+%", min: 85 }, name: "Convoking Wand (ilvl ≤82) – fractured T1 Minion Damage", slot: "Wand", tier: "$$",
    base: "Convoking Wand", baseIlvl: [1, 82], type: "Convoking Wand", sellIlvl: [1, 82], mod: "Minions deal #% increased Damage", min: 85, short: "T1 Minion Damage (85–99)",
    helper: "Bound Fossil", pModOnRare: 0.5,
    usedBy: ["g-plus2-minion-wand"], usage: { skills: ["Raise Spectre"] },
    extraSteps: ["ilvl ≤82 matters: the +2 minion fossil craft is 1/18 there vs 1/120 at 83+."],
  }),
  fracture({
    id: "fr-convoking-chaosdot", target: { stat: "chaos_dot_multiplier_+", min: 34 }, name: "Convoking Wand – fractured T1 Chaos DoT Multi", slot: "Wand",
    base: "Convoking Wand", baseIlvl: [83, 86], type: "Convoking Wand", mod: "+#% to Chaos Damage over Time Multiplier", min: 34, short: "T1 Chaos DoT Multi (34–38)",
    alt: "1/40", helper: "Corroded Fossil", pModOnRare: 0.25,
    usedBy: ["g-dot-wand"], usage: { skills: ["Summon Raging Spirit"] },
  }),
  fracture({
    id: "fr-profane-projspeed", target: { stat: "base_projectile_speed_+%", min: 42 }, name: "Profane Wand – fractured T1 Projectile Speed", slot: "Wand",
    base: "Profane Wand", baseIlvl: [83, 86], type: "Profane Wand", mod: "#% increased Projectile Speed", min: 42, short: "T1 Projectile Speed (42-46%)",
    alt: "1/25", pModOnRare: 0.2,
    usedBy: ["g-phys-spell-wand"], usage: { skills: ["Exsanguinate"] },
  }),
  fracture({
    id: "fr-kinetic-critmulti", target: { stat: "base_critical_strike_multiplier_+", min: 35 }, name: "Kinetic Wand – fractured T1 Crit Multi", slot: "Wand",
    base: "Kinetic Wand", baseIlvl: [83, 86], type: "Kinetic Wand", mod: "+#% to Global Critical Strike Multiplier", min: 35, short: "T1 Crit Multi (35–38)",
    helper: "Deft Fossil", pModOnRare: 0.3,
    usedBy: ["g-chaos-kinetic"], usage: { skills: ["Kinetic Blast"] },
  }),
  fracture({
    id: "fr-wand-spelldmg", target: { stat: "spell_damage_+%", min: 100 }, name: "Wand – fractured T1 Spell Damage", slot: "Wand",
    base: "Profane Wand", baseIlvl: [83, 86], category: "weapon.wand", mod: "#% increased Spell Damage", min: 100, short: "T1 Spell Damage (100–109)",
    alt: "1/20", helper: "Aetheric Fossil", pModOnRare: 0.4,
    usedBy: ["g-plus2-chaos-wand"], usage: { skills: ["Essence Drain"] },
  }),
  fracture({
    id: "fr-tss-spelldmg", target: { stat: "spell_damage_+%", min: 100 }, name: "Titanium Spirit Shield – fractured T1 Spell Damage", slot: "Shield",
    base: "Titanium Spirit Shield", baseIlvl: [83, 86], type: "Titanium Spirit Shield", mod: "#% increased Spell Damage", min: 100, short: "T1 Spell Damage (100–109)",
    alt: "1/20", helper: "Aetheric Fossil", pModOnRare: 0.4,
    usedBy: ["g-block-shield"], usage: { keypassives: ["Versatile Combatant"] },
  }),
  fracture({
    id: "fr-boots-suppress", target: { stat: "base_spell_suppression_chance_%", min: 13 }, name: "Two-Toned Boots – fractured T1 Suppress", slot: "Boots", tier: "$",
    base: "Two-Toned Boots", baseIlvl: [85, 86], category: "armour.boots", sellIlvl: [84], mod: "+#% chance to Suppress Spell Damage", min: 13, short: "T1 Suppress (13–14)",
    alt: "1/25", pModOnRare: 0.2,
    usedBy: ["g-suppress"], usage: { keypassives: ["Acrobatics"] },
  }),
  fracture({
    id: "fr-boots-abyss", name: "Two-Toned Boots – fractured Abyssal Socket", slot: "Boots",
    base: "Two-Toned Boots", baseIlvl: [84, 86], type: "Two-Toned Boots", mod: "Has # Abyssal Sockets", min: 1, short: "the Abyssal Socket",
    hollow: true, helper: "Hollow Fossil", fossilChance: "1/4.5", fossilFromGuide: true,
    summary: "Hollow Fossil guarantees an abyssal socket; fracture it. The guide's Hollow + Fractured Fossil gamble is 1/4.5.",
    usage: { keypassives: [] },
  }),
  fracture({
    id: "fr-amethyst-life", target: { stat: "base_maximum_life", min: 100 }, name: "Amethyst Ring – fractured T1 Life", slot: "Ring", tier: "$",
    base: "Amethyst Ring", baseIlvl: [84, 86], type: "Amethyst Ring", mod: "+# to maximum Life", min: 100, short: "T1 Life (100–114)",
    helper: "Pristine Fossil", pModOnRare: 0.6,
    usedBy: ["g-chaos-ring"],
  }),
  fracture({
    id: "fr-bone-life", target: { stat: "base_maximum_life", min: 100 }, name: "Bone Ring – fractured T1 Life", slot: "Ring", tier: "$",
    base: "Bone Ring", baseIlvl: [84, 86], type: "Bone Ring", mod: "+# to maximum Life", min: 100, short: "T1 Life (100–114)",
    helper: "Pristine Fossil", pModOnRare: 0.6,
    usedBy: ["g-bone-ring"], usage: { skills: ["Raise Spectre"] },
  }),
  fracture({
    id: "fr-vermillion-life", target: { stat: "base_maximum_life", min: 100 }, name: "Vermillion Ring – fractured T1 Life", slot: "Ring", tier: "$",
    base: "Vermillion Ring", baseIlvl: [84, 86], type: "Vermillion Ring", mod: "+# to maximum Life", min: 100, short: "T1 Life (100–114)",
    helper: "Pristine Fossil", pModOnRare: 0.6,
    usedBy: ["g-dot-ring"],
  }),
  fracture({
    id: "fr-amulet-dotmulti", target: { stat: "dot_multiplier_+", min: 24 }, name: "Amulet – fractured T1 DoT Multi", slot: "Amulet",
    base: "Onyx Amulet", baseIlvl: [84, 86], category: "accessory.amulet", mod: "+#% to Damage over Time Multiplier", min: 24, short: "T1 DoT Multi (24–26)",
    pModOnRare: 0.15,
    usage: { skills: ["Essence Drain"] },
  }),
  fracture({
    id: "fr-amulet-life", target: { stat: "base_maximum_life", min: 115 }, name: "Amulet – fractured T1 Life", slot: "Amulet", tier: "$",
    base: "Onyx Amulet", baseIlvl: [84, 86], category: "accessory.amulet", mod: "+# to maximum Life", min: 115, short: "T1 Life (115–129)",
    helper: "Pristine Fossil", pModOnRare: 0.6,
    usedBy: ["g-generic-amulet"],
  }),
  fracture({
    id: "fr-quiver-bowcrit", target: { stat: "bow_critical_strike_multiplier_+", min: 35 }, name: "Quiver – fractured T1 Bow Crit Multi", slot: "Quiver",
    base: "Primal Arrow Quiver", baseIlvl: [84, 86], category: "armour.quiver", mod: "+#% to Critical Strike Multiplier with Bows", min: 35, short: "T1 Bow Crit Multi (35–38)",
    alt: "1/20", helper: "Deft Fossil", pModOnRare: 0.3,
    usedBy: ["g-quiver"], usage: { skills: ["Lightning Arrow"] },
  }),
  fracture({
    id: "fr-regalia-es", target: { stat: "local_energy_shield_+%", min: 101 }, name: "Vaal Regalia – fractured T1 %ES", slot: "Body Armour",
    base: "Vaal Regalia", baseIlvl: [86, 86], type: "Vaal Regalia", sellIlvl: [84], mod: "#% increased Energy Shield (Local)", min: 101, short: "T1 %ES (101–110)",
    alt: "1/15", helper: "Dense Fossil", pModOnRare: 0.4,
    usedBy: ["g-dense-armour"], usage: { keypassives: ["Chaos Inoculation"] },
  }),
  fracture({
    id: "fr-axe-phys", target: { stat: "local_physical_damage_+%", min: 170 }, name: "Two-Hand Axe – fractured T1 %Phys", slot: "Weapon",
    base: "Vaal Axe", baseIlvl: [83, 86], category: "weapon.twoaxe", sellIlvl: [83], mod: "#% increased Physical Damage", min: 170, short: "T1 high %Phys (170–179)",
    alt: "1/40", helper: "Jagged Fossil", pModOnRare: 0.15,
    usedBy: ["g-phys-weapon"], usage: { skills: ["Boneshatter"] },
  }),
  fracture({
    id: "fr-sword-cold", target: { stat: "local_minimum_added_cold_damage", min: 1 }, name: "One-Hand Sword – fractured Flat Cold", slot: "Weapon",
    base: "Jewelled Foil", baseIlvl: [83, 86], category: "weapon.onesword", sellIlvl: [83], mod: "Adds # to # Cold Damage (Local)", min: 1, short: "Flat Cold",
    essence: "Deafening Essence of Hatred", helper: "Frigid Fossil", pModOnRare: 0.6,
    usedBy: ["g-triele-weapon"], usage: { skills: ["Elemental Hit"] },
  }),
  fracture({
    id: "fr-jewel-life", target: { stat: "maximum_life_+%", min: 5 }, name: "Jewel – fractured %Life", slot: "Jewel", tier: "$",
    base: "Cobalt Jewel", baseIlvl: [1, 86], category: "jewel", mod: "#% increased maximum Life", min: 5, short: "%Life",
    alt: "1/10", helper: "Pristine Fossil", pModOnRare: 0.5,
    usedBy: ["g-crit-jewel"],
  }),
  fracture({
    id: "fr-jewel-dotmulti", target: { stat: "dot_multiplier_+", min: 4 }, name: "Jewel – fractured T1 DoT Multi", slot: "Jewel", tier: "$",
    base: "Viridian Jewel", baseIlvl: [1, 86], category: "jewel", mod: "+#% to Damage over Time Multiplier", min: 4, short: "T1 DoT Multi (4–6)",
    alt: "1/15", pModOnRare: 0.2,
    usedBy: ["g-dot-jewel"],
  }),
];

// T2+ variants of the hand-picked bases: the page shows T1 by default and lets you lower a base to
// "T2 or better" when T1 is too expensive. The variant has its own trade search and computed odds, and
// build-crafts.mjs makes the same switch drive the guide craft that starts from the base.
// id: [T2 min, T2 max, base ilvl override] – tier ranges from RePoE 3.30.
const T2 = {
  "fr-necrotic-suppress": [17, 19],
  "fr-convoking-minion": [70, 84],
  "fr-convoking-chaosdot": [29, 33],
  "fr-profane-projspeed": [34, 41],
  "fr-kinetic-critmulti": [30, 34],
  "fr-wand-spelldmg": [85, 99],
  "fr-tss-spelldmg": [85, 99],
  "fr-boots-suppress": [11, 12, [84, 86]],
  "fr-amethyst-life": [85, 99],
  "fr-bone-life": [85, 99],
  "fr-vermillion-life": [85, 99],
  "fr-amulet-dotmulti": [20, 23],
  "fr-amulet-life": [100, 114],
  "fr-quiver-bowcrit": [30, 34],
  "fr-regalia-es": [92, 100, [84, 86]],
  "fr-axe-phys": [155, 169],
};

export const fracturedT2 = fractured.filter((c) => T2[c.id]).map((c) => {
  const o = OPTS.get(c);
  const [lo, hi, ilvl] = T2[c.id];
  const label = o.short.replace(/^T1 /, "").replace(/ \(.*\)$/, "");
  const v = fracture({
    ...o, id: `${c.id}@T2`, min: lo, ...(o.target ? { target: { ...o.target, min: lo } } : {}),
    ...(ilvl ? { baseIlvl: ilvl } : {}),
    short: `T2+ ${label} (${lo}+)`, name: o.name.replace("fractured T1 ", "fractured T2+ "),
    altFromGuide: false, fossilFromGuide: false, usedBy: [],
  });
  v.variantOf = c.id;
  c.tierOptions = { T1: o.short, T2: `T2+ ${label} (${lo}–${hi} or T1)` };
  v.tierOptions = c.tierOptions;
  return v;
});
