// Vaal a unique for a corrupted implicit. A Vaal Orb has four outcomes, 1/4 each: no change, a corrupted
// implicit (replaces the existing one), reroll into a rare, or new sockets – every outcome corrupts the
// item, so a miss uses up the base (restart: true). Chance per Vaal = 1/4 × the implicit's weight in the
// slot's corrupted pool (RePoE mods.min.json, generation_type "corrupted", spawn weights at the item's ilvl).
//
// Only pairs where the market pays: across all unique gloves Despair on Hit sells from 1c, so the value is
// in one specific unique + implicit, not the implicit. Tested 2026-12-10 (see corrupt-analysis.md):
// Aegis Aurora / Shavronne's / Ashes with +1% max res, Tribunal +2 aura, Shako +1 power all lose money.
//
// Hand-picked entries are in `handPicked`; the Vaal scan (scripts/gen-vaal.mjs → data/vaal-scan.json)
// adds the pairs it finds. A hand-picked entry wins when both cover the same unique and implicit.

import { readFileSync } from "node:fs";

const SRC = "Own find (Vaal spam on a unique); odds from RePoE 3.30.0.6";

// Gloves corrupted-implicit pool at ilvl 75+: total weight 27 500 (26 500 at ilvl 60–74)
const GLOVES_POOL = 27500;
const vaalChance = (weight, pool) => 0.25 * weight / pool;

const handPicked = [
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

let scan = { pairs: [] };
try { scan = JSON.parse(readFileSync(new URL("./vaal-scan.json", import.meta.url), "utf8")); } catch { /* not generated yet */ }

const slug = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const covered = new Set(handPicked.map((c) => `${c.sell.name}|${c.sell.mods[0].text}`));

// at most MAX_SCAN pairs (best margin first – gen-vaal sorts them): each one costs a trade search per refresh
const MAX_SCAN = 30;
const fromScan = scan.pairs.filter((p) => p.text && !covered.has(`${p.name}|${p.text}`)).slice(0, MAX_SCAN).map((p) => {
  // implicits that need a higher item level than most drops: buy the base on trade with that ilvl;
  // otherwise poe.ninja's price for the uncorrupted unique (no trade search needed)
  const gated = p.level > 68;
  const links = p.sockets ? 4 : undefined; // never Vaal a 5/6-link for this; don't price the result as one
  const odds = `1/${Math.round(1 / p.p)}`;
  return {
    id: `v-${slug(p.name)}-${slug(p.modType)}`, name: `${p.name}: ${p.text} (Vaal)`, group: "Vaal", category: p.slot,
    tier: (p.basePrice + 1) * (1 / p.p) > 2500 ? "$$$" : "$$", phases: ["mid", "late"], scanned: true,
    source: `Vaal scan (${scan.source}; screened ${p.at.slice(0, 10)})`,
    summary: `Buy uncorrupted ${p.name} and Vaal Orb it until the corrupted implicit is "${p.text}" (${odds}). Found by the Vaal scan: corrupted ${p.name} with it were listed from ${Math.round(p.seen[0])}c – check the trade listings before you start.`,
    steps: [
      `Buy uncorrupted, non-Foulborn ${p.name}${gated ? ` with item level ${p.level}+ (the implicit needs it)` : ""}${links ? ", at most 4-linked" : ""}.`,
      `Vaal Orb: 1/4 gives a corrupted implicit, and this one is ${p.weight.toLocaleString("en-US")} of the ${p.pool.toLocaleString("en-US")} weight in the pool – ${odds} per orb.`,
      `A miss corrupts the item (no change, another implicit, a rare reroll or new sockets) – sell it or move on to the next one.`,
    ],
    sell: { name: p.name, type: p.type, rarity: "unique", corrupted: true, mutated: false, maxLinks: links, mods: [{ kind: "implicit", id: p.tradeId, text: p.text }] },
    usage: { items: [p.name] },
    methods: [{
      id: "m0", name: "Vaal Orb spam",
      base: gated
        ? { trade: { name: p.name, type: p.type, rarity: "unique", corrupted: false, mutated: false, ilvl: [p.level], maxLinks: links }, note: `Uncorrupted ${p.name}, ilvl ${p.level}+ (trade, 2nd cheapest)` }
        : { ninjaUnique: { name: p.name, type: p.type }, note: `Uncorrupted ${p.name} (poe.ninja)` },
      stages: [{
        label: `Vaal Orb until ${p.text}`, cost: [["Vaal Orb", 1]], chance: p.p, restart: true,
        computed: `${scan.source}: 1/4 (corrupted implicit) × ${p.weight} / ${p.pool} (its weight in the ${p.slot.toLowerCase()} corrupted pool, ilvl 84) = ${odds}`,
      }],
    }],
  };
});

export const vaal = [...handPicked, ...fromScan];
