// Vaal a unique for a corrupted implicit. A Vaal Orb has four outcomes, 1/4 each: no change, a corrupted
// implicit (replaces the existing one), reroll into a rare, or new sockets – every outcome corrupts the
// item, so a miss uses up the base (restart: true). Chance per Vaal = 1/4 × the implicit's weight in the
// slot's corrupted pool (RePoE mods.min.json, generation_type "corrupted", spawn weights at the item's ilvl).
//
// Only pairs where the market pays: across all unique gloves Despair on Hit sells from 1c, so the value is
// in one specific unique + implicit, not the implicit. Tested 2026-12-10 (see corrupt-analysis.md):
// Aegis Aurora / Shavronne's / Ashes with +1% max res, Tribunal +2 aura, Shako +1 power all lose money.

const SRC = "Own find (Vaal spam on a unique); odds from RePoE 3.30.0.6";

// Gloves corrupted-implicit pool at ilvl 75+: total weight 27 500 (26 500 at ilvl 60–74)
const GLOVES_POOL = 27500;
const vaalChance = (weight, pool) => 0.25 * weight / pool;

export const vaal = [
  {
    id: "v-aurseize-despair", name: "Aurseize with Despair on Hit (Vaal)", group: "Vaal", category: "Gloves", tier: "$$", phases: ["v1", "mid", "late"], source: SRC,
    summary: "Buy uncorrupted Aurseize (5–15c) and Vaal Orb them until the corrupted implicit is Curse Enemies with Despair on Hit (1/110). Every miss corrupts the gloves, so buy them in bulk.",
    steps: [
      "Buy uncorrupted, non-Foulborn Aurseize – the cheapest are 5–15c; ilvl 75+ keeps the chance at 1/110.",
      "Vaal Orb: 1/4 gives a corrupted implicit, and Despair on Hit is 1 000 of the 27 500 weight in the gloves pool.",
      "A miss (no change, other implicit, rare reroll or new sockets) corrupts the gloves – sell or vendor them, take the next pair.",
    ],
    sell: { name: "Aurseize", type: "Steelscale Gauntlets", rarity: "unique", corrupted: true, mutated: false, mods: [{ kind: "implicit", text: "Curse Enemies with Despair on Hit" }] },
    usage: { items: ["Aurseize"] },
    methods: [{
      id: "m0", name: "Vaal Orb spam",
      base: { trade: { name: "Aurseize", type: "Steelscale Gauntlets", rarity: "unique", corrupted: false, mutated: false }, note: "Uncorrupted, non-Foulborn Aurseize (trade, 2nd cheapest)" },
      stages: [
        { label: "Vaal Orb until Despair on Hit", cost: [["Vaal Orb", 1]], chance: vaalChance(1000, GLOVES_POOL), restart: true,
          computed: "RePoE 3.30.0.6: 1/4 (corrupted implicit) × 1 000 / 27 500 (Despair on Hit in the gloves pool, ilvl 75+) = 1/110" },
      ],
    }],
  },
];
