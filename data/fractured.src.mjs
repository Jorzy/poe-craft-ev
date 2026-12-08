// Fractured bases: which bases are worth fracturing right now.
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

export function fracture(o) {
  const target = { kind: "fractured", text: o.mod, min: o.min };
  // extraMods: other stats of the same (hybrid) mod – fractured too, so they pin the hybrid
  const extra = (o.extraMods || []).map((m) => ({ kind: "fractured", text: m.text, min: m.min }));
  const sell = { ...(o.type ? { type: o.type } : {}), ...(o.category ? { category: o.category } : {}), mods: [target, ...extra], ...(o.sellIlvl ? { ilvl: o.sellIlvl } : {}) };
  const base = { ninjaBase: { name: o.base, influence: "", ilvl: o.baseIlvl }, note: `${o.base} ilvl ${o.baseIlvl[0]}–${o.baseIlvl[1]} (poe.ninja)` };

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

  return {
    id: o.id, name: o.name, group: "Fractured", category: o.slot, tier: o.tier || "$$", phases: o.phases || ["v1", "mid", "late"],
    summary: o.summary || `Fractured ${o.short} on ${o.base}. Used as the starting point for other crafts, so demand follows the meta.`,
    steps: [
      `Buy ${o.base} (ilvl ${o.baseIlvl[0]}+).`,
      o.essence ? `Spam ${o.essence} – it guarantees ${o.short}.` : o.hollow ? "Hollow Fossil guarantees the abyssal socket." : `Alt + Aug until ${o.short}${o.altFromGuide ? ` (${o.alt}, from the guide)` : ""}, then Regal + Exalt to reach 4 mods.`,
      `Fracturing Orb: ${k === 4 ? "1/4" : "≈1/4.3"} to fracture the right mod – a miss means starting over.`,
      `Alternative: ${helperSets.map((hs) => ["Fractured Fossil", ...hs].join(" + ")).join(" or ")} on a fresh base – the mod must roll and be the fractured one.`,
      ...(o.extraSteps || []),
    ],
    usedBy: o.usedBy || [],
    sell,
    usage: o.usage || { keypassives: [] },
    methods: [orb, ...fossils],
    ...(o.scan ? { scan: true, source: o.source, defence: o.defence } : {}),
  };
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
    id: "fr-necrotic-suppress", target: { stat: "base_spell_suppression_chance_%", min: 22 }, name: "Necrotic Armour – fractured T1 Suppress", slot: "Body Armour", tier: "$$$",
    base: "Necrotic Armour", baseIlvl: [86, 86], type: "Necrotic Armour", mod: "+#% chance to Suppress Spell Damage", min: 22, short: "22% Suppress",
    alt: "1/150", altFromGuide: true, pModOnRare: 1 / 40,
    usage: { keypassives: ["Acrobatics"] },
    extraSteps: ["Needs ilvl 86 for the top suppress tier."],
  }),
  fracture({
    id: "fr-convoking-minion", target: { stat: "minion_damage_+%", min: 30 }, name: "Convoking Wand (ilvl ≤82) – fractured Minion Damage", slot: "Wand", tier: "$$",
    base: "Convoking Wand", baseIlvl: [1, 82], type: "Convoking Wand", sellIlvl: [1, 82], mod: "Minions deal #% increased Damage", min: 30, short: "Minion Damage",
    essence: "Deafening Essence of Fear", helper: "Bound Fossil", pModOnRare: 0.5,
    usedBy: ["g-plus2-minion-wand"], usage: { skills: ["Raise Spectre"] },
    extraSteps: ["ilvl ≤82 matters: the +2 minion fossil craft is 1/18 there vs 1/120 at 83+."],
  }),
  fracture({
    id: "fr-convoking-chaosdot", target: { stat: "chaos_dot_multiplier_+", min: 20 }, name: "Convoking Wand – fractured Chaos DoT Multi", slot: "Wand",
    base: "Convoking Wand", baseIlvl: [83, 86], type: "Convoking Wand", mod: "+#% to Chaos Damage over Time Multiplier", min: 20, short: "Chaos DoT Multi",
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
    id: "fr-kinetic-critmulti", target: { stat: "base_critical_strike_multiplier_+", min: 25 }, name: "Kinetic Wand – fractured Crit Multi", slot: "Wand",
    base: "Kinetic Wand", baseIlvl: [83, 86], type: "Kinetic Wand", mod: "+#% to Global Critical Strike Multiplier", min: 25, short: "Crit Multi",
    essence: "Deafening Essence of Scorn", helper: "Deft Fossil", pModOnRare: 0.3,
    usedBy: ["g-chaos-kinetic"], usage: { skills: ["Kinetic Blast"] },
  }),
  fracture({
    id: "fr-wand-spelldmg", target: { stat: "spell_damage_+%", min: 60 }, name: "Wand – fractured Spell Damage", slot: "Wand",
    base: "Profane Wand", baseIlvl: [83, 86], category: "weapon.wand", mod: "#% increased Spell Damage", min: 60, short: "Spell Damage",
    alt: "1/20", helper: "Aetheric Fossil", pModOnRare: 0.4,
    usedBy: ["g-plus2-chaos-wand"], usage: { skills: ["Essence Drain"] },
  }),
  fracture({
    id: "fr-tss-spelldmg", target: { stat: "spell_damage_+%", min: 40 }, name: "Titanium Spirit Shield – fractured Spell Damage", slot: "Shield",
    base: "Titanium Spirit Shield", baseIlvl: [83, 86], type: "Titanium Spirit Shield", mod: "#% increased Spell Damage", min: 40, short: "Spell Damage",
    alt: "1/20", helper: "Aetheric Fossil", pModOnRare: 0.4,
    usedBy: ["g-block-shield"], usage: { keypassives: ["Versatile Combatant"] },
  }),
  fracture({
    id: "fr-boots-suppress", target: { stat: "base_spell_suppression_chance_%", min: 8 }, name: "Two-Toned Boots – fractured Suppress", slot: "Boots", tier: "$",
    base: "Two-Toned Boots", baseIlvl: [84, 86], category: "armour.boots", sellIlvl: [84], mod: "+#% chance to Suppress Spell Damage", min: 8, short: "Suppress",
    alt: "1/25", pModOnRare: 0.2,
    usedBy: ["g-suppress"], usage: { keypassives: ["Acrobatics"] },
  }),
  fracture({
    id: "fr-boots-abyss", name: "Two-Toned Boots – fractured Abyssal Socket", slot: "Boots",
    base: "Two-Toned Boots", baseIlvl: [84, 86], category: "armour.boots", mod: "Has # Abyssal Sockets", min: 1, short: "the Abyssal Socket",
    hollow: true, helper: "Hollow Fossil", fossilChance: "1/4.5", fossilFromGuide: true,
    summary: "Hollow Fossil guarantees an abyssal socket; fracture it. The guide's Hollow + Fractured Fossil gamble is 1/4.5.",
    usage: { keypassives: [] },
  }),
  fracture({
    id: "fr-amethyst-life", target: { stat: "base_maximum_life", min: 40 }, name: "Amethyst Ring – fractured Life", slot: "Ring", tier: "$",
    base: "Amethyst Ring", baseIlvl: [84, 86], type: "Amethyst Ring", mod: "+# to maximum Life", min: 40, short: "Life",
    essence: "Deafening Essence of Greed", helper: "Pristine Fossil", pModOnRare: 0.6,
    usedBy: ["g-chaos-ring"],
  }),
  fracture({
    id: "fr-bone-life", target: { stat: "base_maximum_life", min: 30 }, name: "Bone Ring – fractured Life", slot: "Ring", tier: "$",
    base: "Bone Ring", baseIlvl: [84, 86], type: "Bone Ring", mod: "+# to maximum Life", min: 30, short: "Life",
    essence: "Deafening Essence of Greed", helper: "Pristine Fossil", pModOnRare: 0.6,
    usedBy: ["g-bone-ring"], usage: { skills: ["Raise Spectre"] },
  }),
  fracture({
    id: "fr-vermillion-life", target: { stat: "base_maximum_life", min: 40 }, name: "Vermillion Ring – fractured Life", slot: "Ring", tier: "$",
    base: "Vermillion Ring", baseIlvl: [84, 86], type: "Vermillion Ring", mod: "+# to maximum Life", min: 40, short: "Life",
    essence: "Deafening Essence of Greed", helper: "Pristine Fossil", pModOnRare: 0.6,
    usedBy: ["g-dot-ring"],
  }),
  fracture({
    id: "fr-amulet-dotmulti", target: { stat: "dot_multiplier_+", min: 15 }, name: "Amulet – fractured DoT Multi", slot: "Amulet",
    base: "Onyx Amulet", baseIlvl: [84, 86], category: "accessory.amulet", mod: "+#% to Damage over Time Multiplier", min: 15, short: "DoT Multi",
    essence: "Essence of Delirium", pModOnRare: 0.15,
    usedBy: ["g-plus2-amulet"], usage: { skills: ["Essence Drain"] },
  }),
  fracture({
    id: "fr-amulet-life", target: { stat: "base_maximum_life", min: 60 }, name: "Amulet – fractured Life", slot: "Amulet", tier: "$",
    base: "Onyx Amulet", baseIlvl: [84, 86], category: "accessory.amulet", mod: "+# to maximum Life", min: 60, short: "Life",
    essence: "Deafening Essence of Greed", helper: "Pristine Fossil", pModOnRare: 0.6,
    usedBy: ["g-generic-amulet"],
  }),
  fracture({
    id: "fr-quiver-bowcrit", target: { stat: "bow_critical_strike_multiplier_+", min: 15 }, name: "Quiver – fractured Bow Crit Multi", slot: "Quiver",
    base: "Primal Arrow Quiver", baseIlvl: [84, 86], category: "armour.quiver", mod: "+#% to Critical Strike Multiplier with Bows", min: 15, short: "Bow Crit Multi",
    alt: "1/20", helper: "Deft Fossil", pModOnRare: 0.3,
    usedBy: ["g-quiver"], usage: { skills: ["Lightning Arrow"] },
  }),
  fracture({
    id: "fr-regalia-es", target: { stat: "local_energy_shield_+%", min: 1 }, name: "Vaal Regalia – fractured %ES", slot: "Body Armour",
    base: "Vaal Regalia", baseIlvl: [84, 86], type: "Vaal Regalia", sellIlvl: [84], mod: "#% increased Energy Shield (Local)", min: 1, short: "%ES",
    alt: "1/15", helper: "Dense Fossil", pModOnRare: 0.4,
    usedBy: ["g-dense-armour"], usage: { keypassives: ["Chaos Inoculation"] },
  }),
  fracture({
    id: "fr-axe-phys", target: { stat: "local_physical_damage_+%", min: 155 }, name: "Two-Hand Axe – fractured %Phys", slot: "Weapon",
    base: "Vaal Axe", baseIlvl: [83, 86], category: "weapon.twoaxe", sellIlvl: [83], mod: "#% increased Physical Damage", min: 155, short: "high %Phys",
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
    id: "fr-jewel-dotmulti", target: { stat: "dot_multiplier_+", min: 1 }, name: "Jewel – fractured DoT Multi", slot: "Jewel", tier: "$",
    base: "Viridian Jewel", baseIlvl: [1, 86], category: "jewel", mod: "+#% to Damage over Time Multiplier", min: 1, short: "DoT Multi",
    alt: "1/15", pModOnRare: 0.2,
    usedBy: ["g-dot-jewel"],
  }),
];
