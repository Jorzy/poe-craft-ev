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
// Empty until PoE 2 1.0 (Conquerors of Wraeclast, 2026-12-11) is out and its mod weights are published
// (RePoE / Craft of Exile). Until then the page shows live PoE 2 currency prices only.

export const recipes = {};

export const fallbackPrices = {};

export const crafts = [];
