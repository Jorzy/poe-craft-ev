// Crafts from other content creators. Each one names its source; odds come from game data (compute-odds).

export const community = [
  {
    id: "fx-vaal-axe-alt", name: "Vaal Axe alt spam (top phys prefixes for recombinators)", group: "Gear", category: "Weapon", tier: "$",
    phases: ["start", "v1", "mid"], source: "xTheFarmerX – Vaal Axe alteration spam (3.26), youtube.com/watch?v=OGVKZ_mDr4c",
    summary: "Alt + Aug ilvl 83+ Vaal Axes until one of the top physical prefixes, sell the magic axe to recombinator crafters. No bench crafts needed.",
    steps: [
      "Buy ilvl 83+ Vaal Axes.",
      "Alt (+ Aug) until Merciless/Tyrannical (155%+ phys), Dictator's/Emperor's (phys + accuracy) or Flaring (T1 flat phys). Stash regex from the video: cil|flar|dic|pero|yr",
      "Sell the magic axe as it is.",
    ],
    sell: { type: "Vaal Axe", rarity: "magic", ilvl: [83], anyOf: [{ text: "#% increased Physical Damage", min: 155 }, { text: "Adds # to # Physical Damage (Local)", min: 34 }], anyOfMin: 1 },
    result: ["The hybrid phys/accuracy prefixes count as hits too, but the search only prices the 155%+ phys and T1 flat phys axes"],
    usage: { keypassives: [] },
    methods: [{ id: "m0", name: "Alt + Aug", base: { ninjaBase: { name: "Vaal Axe", influence: "", ilvl: [83, 86] }, note: "Vaal Axe ilvl 83–86 (poe.ninja)" },
      stages: [
        { label: "Alt + Aug until a top phys prefix", cost: [["Alt+Aug", 1]], chance: "1/140",
          odds: { kind: "alt", base: "Vaal Axe", ilvl: 83, anyOf: [
            { stat: "local_physical_damage_+%", min: 155, type: "LocalPhysicalDamagePercent" },
            { stat: "local_physical_damage_+%", min: 65, type: "LocalIncreasedPhysicalDamagePercentAndAccuracyRating" },
            { stat: "local_minimum_added_physical_damage", min: 34, type: "LocalPhysicalDamageTwoHanded" },
          ] } },
      ] }],
  },
];
