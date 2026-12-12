// Utility flasks: roll a magic flask with a wanted prefix + suffix and sell it.
//
// All utility flasks share one mod pool (RePoE 3.30: prefix weight 22 800, suffix 62 250), so the odds
// are computed from game data (scripts/compute-odds.mjs, kinds "magic" and "annulAug"):
//   Alt + Aug – an alt that hits one wanted mod alone gets an Aug for the other: 1 alt = a × b to hit
//               both (a, b = the prefix's and suffix's weight share), plus ¼ × (a + b) Augs per alt.
//   Buy + Annul/Aug (charges-when-hit flasks) – buy a flask that already has the prefix and a bad
//               suffix, annul (½ removes the prefix: start over with a new flask), aug for the suffix.
// Sell: magic flask with both mods at the given minimum (trade, instant buyout). Quality isn't
// required, so the sell price is on the low side – Glassblower's Baubles to 20 % add a little.
// From the craft notes: T1 combos with armour / evasion / movement speed, "Gain 3 Charges when Hit"
// flasks, and 25 % increased effect for Mageblood.

const MOD = {
  effect: { trade: "#% increased effect", stat: "local_flask_effect_+%", min: 25, label: "25% increased effect" },
  charges: { trade: "Gain # Charge when you are Hit by an Enemy", stat: "local_flask_gain_X_charges_when_hit", min: 3, label: "Gain 3 Charges when Hit" },
  duration: { trade: "#% increased Duration", stat: "local_flask_duration_+%", min: 36, label: "T1 36–40% increased Duration" },
  armour: { trade: "#% increased Armour during Effect", stat: "local_flask_armour_+%_while_healing", min: 56, label: "T1 56–60% Armour during Effect" },
  evasion: { trade: "#% increased Evasion Rating during Effect", stat: "local_flask_evasion_+%_while_healing", min: 56, label: "T1 56–60% Evasion during Effect" },
  ms: { trade: "#% increased Movement Speed during Effect", stat: "local_flask_movement_speed_+%_while_healing", min: 12, label: "T1 12–14% Movement Speed during Effect" },
  res: { trade: "#% additional Elemental Resistances during Effect", stat: "local_flask_resistances_+%_while_healing", min: 18, label: "T1 18–20% additional Elemental Resistances" },
};
const ILVL = 85; // T1 movement speed needs 85, T1 armour/evasion/duration 84

const FLASKS = [
  { flask: "Granite Flask", prefix: "effect", suffix: "armour", why: "Mageblood armour flask" },
  { flask: "Jade Flask", prefix: "effect", suffix: "evasion", why: "Mageblood evasion flask" },
  { flask: "Quicksilver Flask", prefix: "effect", suffix: "ms", why: "Mageblood movement flask" },
  { flask: "Ruby Flask", prefix: "effect", suffix: "res", why: "Mageblood / RF fire resistance flask" },
  { flask: "Quicksilver Flask", prefix: "duration", suffix: "ms", why: "classic movement flask" },
  { flask: "Granite Flask", prefix: "charges", suffix: "armour", why: "always-up armour flask (with a bench life regen craft)", annul: true },
  { flask: "Jade Flask", prefix: "charges", suffix: "evasion", why: "always-up evasion flask", annul: true },
];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const target = (k) => ({ stat: MOD[k].stat, min: MOD[k].min });
const tradeMod = (k) => ({ text: MOD[k].trade, min: MOD[k].min });

export const flasks = FLASKS.map((f) => {
  const p = MOD[f.prefix], s = MOD[f.suffix];
  const methods = [{
    id: "alt", name: "Alt + Aug spam",
    base: { chaos: 1, note: `White ${f.flask} ilvl ${ILVL}+ (rough price – flask bases aren't on poe.ninja)` },
    stages: [{
      label: `Alt (+Aug) until ${p.label} + ${s.label}`,
      cost: [["Orb of Alteration", 1]],
      chance: "1/500", est: true,
      odds: { kind: "magic", base: f.flask, ilvl: ILVL, prefix: target(f.prefix), suffix: target(f.suffix) },
    }],
  }];
  if (f.annul) methods.push({
    id: "annul", name: `Buy ${p.label} flask + Annul/Aug`,
    base: { trade: { type: f.flask, rarity: "magic", mods: [tradeMod(f.prefix)] }, note: `Magic ${f.flask} that already has ${p.label} (trade, 2nd cheapest)` },
    stages: [{
      label: `Annul the bad suffix, Aug for ${s.label} (½ per annul to lose the flask)`,
      cost: [["Orb of Annulment", 1], ["Orb of Augmentation", 1]],
      chance: "1/80", est: true, restart: true,
      odds: { kind: "annulAug", base: f.flask, ilvl: ILVL, target: target(f.suffix) },
    }],
  });
  return {
    id: `f-${slug(f.flask)}-${f.prefix}-${f.suffix}`,
    name: `${f.flask}: ${p.label} + ${s.label}`,
    group: "Flask", category: "Utility Flask", tier: "$", phases: ["start", "v1", "mid", "late"],
    summary: `${f.why[0].toUpperCase()}${f.why.slice(1)}. Magic ${f.flask} with ${p.label} and ${s.label}.`,
    steps: [
      `Buy white ${f.flask}s ilvl ${ILVL}+.`,
      "Alt spam. When an alt gives only one of the two wanted mods, Aug for the other.",
      ...(f.annul ? [`Cheaper when ${p.label} flasks are cheap: buy one with a bad suffix, annul (50% to keep the prefix) and Aug.`] : []),
      "Optional: Glassblower's Baubles to 20% quality before selling.",
    ],
    sell: { type: f.flask, rarity: "magic", mods: [tradeMod(f.prefix), tradeMod(f.suffix)] },
    methods,
  };
});
