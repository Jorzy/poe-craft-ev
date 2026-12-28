// Which trade searches to refresh first. GGG allows ~600 searches per 6 h, so not every price can be
// fresh: this spends the searches where a fresh price changes a decision.
//
// Each craft gets a rough profit from the latest prices (the same sums as the page, without the
// page's own settings). A search is "hot" when a craft that reads it makes a profit or is within
// NEAR of breaking even – prices move, so a craft just below break-even can turn into a profit –
// "warm" for a smaller loss (down to FAR), "cold" for a big one. Hot searches get a short target age,
// big losses a long one; the queue is sorted by how far past
// its target each search is (age / target), so when the budget is short everything just ages
// proportionally and hot searches stay several times fresher than the rest.

export const NEAR = -0.2; // margin (profit / cost) at or above this counts as hot
export const FAR = -0.6; // below NEAR down to this: warm; below this (sells for under 40 % of the cost): cold
// Target ages in hours. Scan searches (the fractured-base scan) only run once due; guide crafts
// always use the rest of the run's budget, most overdue first. Kept so that nothing waits more than
// about 24 h: simulated on the Dec 2026 list (~690 searches, 576 per 6 h) the guide crafts come out at
// about 2 / 3 / 6 h and the scan at 3 / 8 / 22 h, at most 24 h.
export const TARGET_HOURS = {
  guide: { hot: 2, warm: 3, unknown: 2, cold: 6 },
  scan: { hot: 3, warm: 8, unknown: 6, cold: 22 },
};

// The targets above assume ~576 searches per 6 h (PoE 1). PoE 2's trade2 allows ~11 per run (~530 a day) for
// ~420 searches, so the targets couldn't all be met and every night some health check failed (the owner, 20 Dec
// 2026: "something went wrong with the scans every single night"). update.mjs works out each run how many
// searches a day the targets ask for against what GGG's limit gives and stretches the targets by that factor
// (never below 1), separately for craft and scan searches: the scan's queue and health use it, the craft searches only in the health check.
const SCALE = { guide: 1, scan: 1 };
export function setTargetScale(s) { Object.assign(SCALE, s); }
export function targetScale() { return { ...SCALE }; }

const chanceNum = (c) => {
  if (typeof c === "number") return c;
  const m = String(c).match(/^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/);
  return m ? Number(m[1]) / Number(m[2]) : Number(c);
};

// Rough profit per craft: { [craftId]: { profit, margin } } (null where a price is missing).
// roleKey(craftId, role) -> trade entry key; ninjaKeyOf(base) -> poe.ninja base key or null.
// Same rule as site/app.js: one new listing at less than half of the rest doesn't set a fractured base's price
export function loneLow(vals, indexed, at) {
  if (!(vals?.length >= 5) || !indexed?.[0] || !at) return false;
  const hours = (Date.parse(at) - Date.parse(indexed[0])) / 36e5;
  return hours <= 6 && vals[0] < vals[1] / 2 && vals[2] <= vals[1] * 1.5;
}

// Fractured bases searched on a whole class: the finished item and the base must be the same base type (the owner, 28 Dec
// 2026: the cheapest crossbow of any kind is 0.04 div, but the ones that sell are Siege Crossbows and those cost 2 div).
// The type most of the fractured listings have; its cheapest listing and its 2nd cheapest base. No such base among the
// cheapest we saw: it costs at least as much as the dearest of them (atLeast). Same rule as site/app.js.
// What a base costs to buy: the 2nd cheapest listing whatever its age – with instant buyout an old listing can be
// bought like a new one (the owner, 28 Dec 2026). The age limit is only for what finished items sell for.
export function buyPrice(e) {
  const v = e?.vals;
  return v?.length ? (v.length >= 3 ? v[1] : v[0]) : e?.low ?? null;
}

export function mainBase(sell, base) {
  if (!sell?.types?.length || sell.types.length !== sell.vals?.length) return null;
  const n = {};
  for (const t of sell.types) n[t] = (n[t] || 0) + 1;
  const type = sell.types.reduce((a, t) => (n[t] > n[a] ? t : a), sell.types[0]);
  const out = { type, n: n[type], sell: sell.vals[sell.types.indexOf(type)], base: null, atLeast: false };
  if (base?.types?.length && base.types.length === base.vals?.length) {
    const b = base.vals.filter((_, i) => base.types[i] === type);
    out.atLeast = !b.length && base.total == null;
    out.base = b.length ? b[Math.min(1, b.length - 1)] : base.total == null ? base.vals[base.vals.length - 1] : null;
  }
  return out;
}

export function roughProfits({ skipLone = false, crafts, recipes = {}, fallbackPrices = {}, prices, bases, entries, roleKey, ninjaKeyOf }) {
  const priceOf = (name, seen = new Set()) => {
    if (recipes[name] && !seen.has(name)) {
      seen.add(name);
      let c = 0;
      for (const [it, q] of recipes[name]) {
        const p = priceOf(it, seen);
        if (p == null) return null;
        c += p * q;
      }
      return c;
    }
    if (name.startsWith("cheapest:")) {
      const pre = name.slice(9) + " of ";
      const v = Object.entries(prices).filter(([n]) => n.startsWith(pre) && !/of (Delirium|Horror|Hysteria|Insanity|the Abyss|the Breach)$/.test(n)).map(([, x]) => x.c).filter((x) => x != null);
      return v.length ? Math.min(...v) : null;
    }
    if (name.startsWith("base:")) return bases[name]?.c ?? null;
    return prices[name]?.c ?? fallbackPrices[name] ?? null;
  };
  const basePrice = (craft, m) => {
    const b = m.base || {};
    if (b.chaos != null) return b.chaos;
    const nk = ninjaKeyOf(b);
    if (nk) return bases[nk]?.c ?? null;
    if (b.trade) {
      const be = entries[roleKey(craft.id, `base:${m.id}`)], main = craft.group === "Fractured" ? mainBase(entries[roleKey(craft.id, "sell")], be) : null;
      const bought = main && be?.types ? main.base : buyPrice(be);
      // a base you can fracture yourself: the cheaper of the two (same rule as the page)
      const self = b.fracturedFrom != null ? selfCost[b.fracturedFrom] ?? null : null;
      return self != null && (bought == null || self < bought) ? self : bought;
    }
    return 0;
  };
  const out = {};
  const selfCost = {};
  // fractured bases first, so the crafts that start from one can use their cost
  const order = [...crafts.filter((c) => c.group === "Fractured"), ...crafts.filter((c) => c.group !== "Fractured")];
  for (const c of order) {
    let best = null;
    for (const m of c.methods || []) {
      let total = basePrice(c, m);
      if (total == null) continue;
      let ok = true;
      for (const s of m.stages || []) {
        let cost = 0;
        for (const [it, q] of s.cost) {
          const p = priceOf(it);
          if (p == null) { ok = false; break; }
          cost += p * q;
        }
        const p = chanceNum(s.chance);
        if (!ok || !(p > 0)) { ok = false; break; }
        total = s.restart ? (total + cost) / p : total + cost / p;
      }
      if (ok && (best == null || total < best)) best = total;
    }
    const t = entries[roleKey(c.id, "sell")];
    const avg = (names) => { const v = names.map((n) => prices[n]?.c).filter((x) => x != null); return v.length ? v.reduce((a, x) => a + x, 0) / v.length : null; };
    let sell = c.sellNinjaAvg ? avg(c.sellNinjaAvg) : c.sellNinja ? prices[c.sellNinja]?.c ?? null : c.group === "Fractured" && mainBase(t) ? mainBase(t).sell : c.group === "Fractured" ? (skipLone && loneLow(t?.vals, t?.indexed, t?.updatedAt) ? t.vals[1] : t?.vals?.[0] ?? t?.low) : c.sellLow ? t?.low : t?.chaos; // fractured: cheapest listing, as on the page
    // floor + goodChance: the average of the good result and the floor, as on the page
    if (c.floor) {
      const f = entries[roleKey(c.id, "floor")]?.low ?? null, md = c.mid ? entries[roleKey(c.id, "mid")]?.chaos ?? f : f, pm = c.midChance || 0;
      sell = f == null ? null : c.goodChance * (sell ?? md) + pm * md + (1 - c.goodChance - pm) * f;
    }
    const profit = sell != null && best != null ? sell - best : null;
    out[c.id] = { profit, margin: profit != null && best > 0 ? profit / best : null };
    if (c.group === "Fractured" && best != null) selfCost[c.id] = best;
  }
  return out;
}

// "hot" | "warm" | "unknown" | "cold" for one trade entry: the hottest craft that reads it decides.
export function heat(entry, profits) {
  if (entry.uses?.length && entry.uses.every((u) => u.craft.startsWith("p2-tab-"))) return "cold"; // tablet mods: about daily is enough
  let unknown = false, warm = false;
  for (const u of entry.uses || []) {
    const r = profits[u.craft];
    if (r?.margin == null && r?.profit == null) { unknown = true; continue; }
    if (r.profit > 0 || (r.margin != null && r.margin >= NEAR)) return "hot";
    if (r.margin == null || r.margin >= FAR) warm = true;
  }
  return warm ? "warm" : unknown ? "unknown" : "cold";
}

// How overdue an entry is: age / target age. Never-run searches come first (Infinity).
export function overdue(entry, kind, now = Date.now()) {
  const seen = entry.updatedAt || entry.attemptedAt;
  if (!seen) return Infinity;
  const k = entry.scan ? "scan" : "guide";
  return (now - Date.parse(seen)) / 36e5 / (TARGET_HOURS[k][kind] * SCALE[k]);
}
