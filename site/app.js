// PoE Craft EV – computes expected cost/profit, risk, confidence and trends in the browser
// from the generated JSON files.

const STALE_MIN = 90; // poe.ninja prices older than this are flagged red
const SIMS = 4000; // Monte Carlo runs per craft for the risk columns
const PHASES = { start: "Start", v1: "W1", mid: "W2–4", late: "Late" };
const LIFEFORCE = ["Wild Crystallised Lifeforce", "Vivid Crystallised Lifeforce", "Primal Crystallised Lifeforce", "Sacred Crystallised Lifeforce"];
// PoE 1 or PoE 2: ?game=poe2 in the address, otherwise the last choice. Each game has its own data
// folder, settings and small price unit (chaos in PoE 1, exalted orbs in PoE 2).
const GAME_KEY = "poe-craft-ev.game";
const GAME = (() => {
  const g = new URLSearchParams(location.search).get("game") || localStorage.getItem(GAME_KEY);
  return g === "poe2" ? "poe2" : "poe1";
})();
const P2 = GAME === "poe2";
try { localStorage.setItem(GAME_KEY, GAME); } catch {}
const DATA_DIR = P2 ? "data/poe2" : "data";
const UNIT_ID = P2 ? "exalted" : "chaos"; // trade currency worth 1 unit
const UNIT = P2 ? " ex" : "c"; // suffix after an amount
const STORE = P2 ? "poe-craft-ev.poe2.settings.v1" : "poe-craft-ev.settings.v1";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let DATA = null;
let ROWS = [];
let BY_ID = {};
const state = { tab: "crafts", sort: "profit", asc: false, open: new Set(), openGroups: new Set(), openSlots: new Set(), page: 1, view: "", before: null, minp: {} };
const PAGE_SIZES = [25, 50, 100, 0]; // 0 = all

// ---------- settings (saved in this browser) ----------

const FILTERS = ["q", "group", "source", "defence", "category", "phase", "tier", "maxcost", "minlist", "minsales", "minprofit", "hidenosell", "groupmods", "unit"];
// Filters that are checkbox dropdowns (site/multiselect.js): any number ticked, none = all
const MULTI = ["group", "source", "defence", "category", "phase", "tier"];
const picked = (id) => MultiSelect.values($(id));
const DEFAULTS = { freeLifeforce: false, sellPct: 100, maxAge: 5, useSold: true, runBudget: 60, runScan: 30, overrides: {}, tiers: {}, saved: [] };
let SETTINGS = { ...DEFAULTS, ui: {} };
try { SETTINGS = { ...SETTINGS, ...JSON.parse(localStorage.getItem(STORE) || "{}") }; } catch {}
const saveSettings = () => localStorage.setItem(STORE, JSON.stringify(SETTINGS));
// What the filters start as; anything else counts as "changed" (the number on the filter button, "Reset filters")
const DEF_FILTERS = { q: "", maxcost: "", minlist: "0", minsales: "0", get minprofit() { return state.tab === "gems" ? "0" : "0.5"; }, hidenosell: true, groupmods: true, unit: "div" };
// Gems earn little each, so their tab has its own Min profit (state.minp: tab kind → the value set there)
const minpKind = () => (state.tab === "gems" ? "gems" : "main");
const loadMinp = () => { $("minprofit").value = state.minp[minpKind()] ?? DEF_FILTERS.minprofit; };
const MAIN_FILTERS = ["group", "category", "maxcost", "minprofit"]; // in the first row, folded on phones
const filterValue = (f) => (MULTI.includes(f) ? picked(f) : $(f).type === "checkbox" ? $(f).checked : $(f).value);
const isChanged = (f) => (MULTI.includes(f) ? picked(f).length > 0 : f in DEF_FILTERS && filterValue(f) !== DEF_FILTERS[f]);
function setFilters(values) {
  for (const [f, v] of Object.entries(values)) {
    if (!$(f)) continue;
    if (MULTI.includes(f)) MultiSelect.set($(f), v);
    else if ($(f).type === "checkbox") $(f).checked = !!v; else $(f).value = v;
  }
}
const allFilters = () => Object.fromEntries(FILTERS.map((f) => [f, filterValue(f)]));
const noPicks = () => Object.fromEntries(MULTI.map((f) => [f, []]));
const resetFilters = () => { setFilters({ ...DEF_FILTERS, ...noPicks(), unit: $("unit").value }); state.view = ""; };
// every craft, losses and unpriced ones included
const showAll = () => { setFilters({ maxcost: "", minlist: 0, minsales: 0, minprofit: "", hidenosell: false, ...noPicks() }); state.view = ""; };

function saveUi() {
  if (state.before) return; // filters cleared to show one craft: keep the user's own as the saved ones
  state.minp[minpKind()] = $("minprofit").value;
  SETTINGS.ui = { tab: state.tab, minp: state.minp, sort: state.sort, asc: state.asc, view: state.view, more: SETTINGS.ui?.more, statusOpen: SETTINGS.ui?.statusOpen, pageSize: pageSize(), filters: allFilters() };
  saveSettings();
}
function restoreUi() {
  const ui = SETTINGS.ui || {};
  state.minp = { ...ui.minp };
  if (["#fractured", "#gems", "#chance"].includes(location.hash)) state.tab = location.hash.slice(1);
  else if (ui.tab) state.tab = ui.tab;
  if (ui.sort) { state.sort = ui.sort; state.asc = !!ui.asc; }
  if (VIEWS[ui.view]) state.view = ui.view;
  for (const [f, v] of Object.entries(ui.filters || {})) {
    if (!$(f) || f === "category") continue;
    if (MULTI.includes(f)) MultiSelect.set($(f), v); // older saves hold one value as a string
    else if ($(f).type === "checkbox") $(f).checked = !!v; else $(f).value = v;
  }
  if ((ui.tab === "gems") !== (state.tab === "gems")) loadMinp();
}

// ---------- data ----------

async function load() {
  const bust = `?t=${Math.floor(Date.now() / 60000)}`;
  const [crafts, prices, trade, history] = await Promise.all(
    ["crafts", "prices", "trade", "history"].map((f) => fetch(`${DATA_DIR}/${f}.json${bust}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)),
  );
  if (!crafts || !prices) throw new Error("Price data missing – has the GitHub Action run?");
  DATA = { crafts, prices, trade: trade || { entries: {} }, history: history?.days || [] };
  DATA.allCrafts = crafts.crafts; // includes the "<id>@T2" tier variants
  DATA.useKey = {}; // "craftId|role" -> trade entry key
  for (const [key, e] of Object.entries(DATA.trade.entries || {})) {
    for (const u of e.uses || (e.craft ? [{ craft: e.craft, role: e.role }] : [])) DATA.useKey[`${u.craft}|${u.role}`] = key;
  }
}

// Tier switch: a hand-picked fractured base (and the guide craft that starts from it) is shown at T1
// unless the user lowered it to T2+ – then the "<id>@T2" variant stands in under the original id.
function applyTiers() {
  const tiers = SETTINGS.tiers || {};
  const byId = Object.fromEntries(DATA.allCrafts.map((c) => [c.id, c]));
  if (!DATA.useKeyAll) DATA.useKeyAll = { ...DATA.useKey };
  DATA.useKey = { ...DATA.useKeyAll };
  DATA.crafts.crafts = DATA.allCrafts.filter((c) => !c.variantOf).map((c) => {
    const key = c.group === "Fractured" ? c.id : c.tierFrom;
    const v = key && tiers[key] === "T2" ? byId[`${c.id}@T2`] : null;
    if (!v) return c;
    for (const [k, val] of Object.entries(DATA.useKeyAll)) {
      if (k.startsWith(`${v.id}|`)) DATA.useKey[`${c.id}|${k.slice(v.id.length + 1)}`] = val;
      else if (k.startsWith(`${c.id}|`) && !DATA.useKeyAll[`${v.id}|${k.slice(c.id.length + 1)}`]) delete DATA.useKey[k];
    }
    return { ...v, id: c.id, usedBy: c.usedBy, tierFrom: c.tierFrom, tierActive: "T2" };
  });
}
const tierKey = (c) => (c.group === "Fractured" ? (c.tierOptions ? c.id : null) : c.tierFrom || null);
function tierOptionsOf(c) {
  const key = tierKey(c);
  if (!key) return null;
  const base = DATA.allCrafts.find((x) => x.id === key);
  return base?.tierOptions ? { key, opts: base.tierOptions } : null;
}
function tierSwitchHtml(c) {
  const t = tierOptionsOf(c);
  if (!t) return "";
  const cur = (SETTINGS.tiers || {})[t.key] === "T2" ? "T2" : "T1";
  const what = c.group === "Fractured" ? "Tier" : "Fractured base";
  return `<div class="tierswitch"><span class="muted small">${what}:</span>
    ${["T1", "T2"].map((k) => `<button type="button" data-tier="${k}" data-tierkey="${esc(t.key)}" aria-pressed="${k === cur}">${esc(t.opts[k])}</button>`).join("")}
    <span class="muted small">${c.group === "Fractured" ? "also used for the craft that starts from it" : "same switch as on the base"}</span></div>`;
}

// Trade currency ids in old listing samples ("5 divine") -> poe.ninja names
const CUR = { chaos: "Chaos Orb", divine: "Divine Orb", exalted: "Exalted Orb", alch: "Orb of Alchemy", alt: "Orb of Alteration", fusing: "Orb of Fusing", chrome: "Chromatic Orb", regal: "Regal Orb", vaal: "Vaal Orb", annul: "Orb of Annulment", mirror: "Mirror of Kalandra" };

function entryVals(e) {
  if (e.vals?.length) return e.vals;
  return (e.sample || []).map((s) => {
    const [amt, cur] = s.split(" ");
    const c = cur === UNIT_ID ? 1 : CUR[cur] ? DATA.prices.prices[CUR[cur]]?.c : null;
    return c != null ? Number(amt) * c : null;
  }).filter((v) => v != null && v > 0).sort((a, b) => a - b);
}

// A price context: everything a craft's cost/profit depends on. The live one, or one per history day.
// Same rule as scripts/update.mjs listingStats: listings older than maxAge days have usually not sold
// at that price, so when at least MIN_FRESH newer listings exist only those set the price.
const MIN_FRESH = 3;
// Sell price: a low listed price, not the median – see sellFrom in scripts/update.mjs
const sellFrom = (v) => (v.length >= 8 ? v[Math.floor(v.length / 4)] : v.length >= 3 ? v[1] : v[0]);
// A base costs its 2nd cheapest listing whatever its age: instant buyout (buyPrice in scripts/priority.mjs)
const buyFrom = (v) => (v.length >= 3 ? v[1] : v[0]);
const ageDays = (iso) => (iso ? (Date.now() - Date.parse(iso)) / 864e5 : null);
function listingStats(vals, indexed, maxAge) {
  const hasAge = maxAge > 0 && indexed?.length === vals.length;
  const freshIdx = hasAge ? vals.map((_, i) => i).filter((i) => indexed[i] && ageDays(indexed[i]) <= maxAge) : vals.map((_, i) => i);
  // PoE 1: all listings count – with few players left an old one is still what a new item has to undercut
  const usedFresh = P2 && hasAge && freshIdx.length >= MIN_FRESH;
  const v = usedFresh ? freshIdx.map((i) => vals[i]) : vals;
  if (!v.length) return null;
  return { sell: sellFrom(v), low: v.length >= 3 ? v[1] : v[0], min: v[0], fresh: hasAge ? freshIdx.length : null, usedFresh };
}

// Estimated sales (see detectSales in scripts/update.mjs): items that vanished from the cheapest
// listings between two looks. perDay is only given once a search has been watched for a few hours.
const MIN_SALES = 3;
const SALES_DAYS = P2 ? 7 : 14; // as in scripts/update.mjs
function salesStats(e) {
  if (!e.observedSince) return null;
  const now = Date.now();
  const days = Math.min(SALES_DAYS, (now - Date.parse(e.observedSince)) / 864e5);
  const s = (e.sales || []).filter(([, at]) => now - Date.parse(at) <= SALES_DAYS * 864e5);
  const prices = s.map(([c]) => c).sort((a, b) => a - b);
  // PoE 1: one sale in half a day is not "two a day" – a rate needs 3 sales, 2 over a day or 3 days of watching
  const tooFew = !P2 && s.length > 0 && s.length < 3 && days < (s.length === 1 ? 3 : 1);
  return { n: s.length, days, perDay: days >= 0.25 && !tooFew ? s.length / days : null, median: prices.length ? prices[Math.floor(prices.length / 2)] : null };
}

function liveContext() {
  const trade = {};
  for (const [key, e] of Object.entries(DATA.trade.entries || {})) {
    const vals = entryVals(e);
    const st = e.indexed?.length ? listingStats(vals, e.indexed, SETTINGS.maxAge) : null;
    trade[key] = st
      ? { sell: st.sell, low: st.low, min: st.min, entry: e, vals, fresh: st.fresh, usedFresh: st.usedFresh, fetched: vals.length }
      : { sell: e.chaos, low: e.low ?? (vals.length >= 3 ? vals[1] : vals[0] ?? e.chaos), min: vals[0] ?? e.low ?? e.chaos, entry: e, vals };
    trade[key].buy = vals.length ? buyFrom(vals) : trade[key].low;
    trade[key].sales = salesStats(e);
  }
  return { prices: Object.fromEntries(Object.entries(DATA.prices.prices).map(([k, v]) => [k, v.c])), bases: Object.fromEntries(Object.entries(DATA.prices.bases || {}).map(([k, v]) => [k, v?.c ?? null])), trade, live: true };
}
function dayContext(day) {
  const trade = Object.fromEntries(Object.entries(day.trade || {}).map(([k, [sell, low, buy]]) => [k, { sell, low: low ?? sell, buy: buy ?? low ?? sell }]));
  return withSelfFrac({ prices: day.prices || {}, bases: day.bases || {}, trade, live: false });
}
// Fractured bases' own expected cost in a context, so crafts that start from one can use the cheaper of buying it
// and fracturing it yourself (basePrice). Evaluated first, before the crafts that need them.
function withSelfFrac(ctx) {
  ctx.selfFrac = {};
  for (const c of DATA.crafts.crafts) {
    if (c.group !== "Fractured") continue;
    const r = evalCraft(ctx, c);
    if (r.best.complete && !r.unsure.base) ctx.selfFrac[c.id] = r.best.total;
  }
  return ctx;
}
let DAY_CTX = new Map(); // date → context, for the trend lines (rebuilt with the rows)

// ---------- pricing ----------

function chanceNum(c) {
  if (typeof c === "number") return c;
  const m = String(c).match(/^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/);
  return m ? Number(m[1]) / Number(m[2]) : Number(c);
}

const CHEAPEST_SKIP = /of (Delirium|Horror|Hysteria|Insanity|the Abyss|the Breach)$/;
// Chaos price of an item or recipe in a context. Returns { c, flags:Set }
function priceOf(ctx, name, seen = new Set()) {
  const { recipes, fallbackPrices } = DATA.crafts;
  if (recipes[name] && !seen.has(name)) {
    seen.add(name);
    let c = 0;
    const flags = new Set();
    for (const [it, q] of recipes[name]) {
      const p = priceOf(ctx, it, seen);
      if (p.c == null) { flags.add(`no price: ${it}`); continue; }
      c += p.c * q;
      p.flags.forEach((f) => flags.add(f));
    }
    return { c, flags };
  }
  // "cheapest:Greater Essence": the cheapest "<prefix> of …" on poe.ninja (corrupted/special essences left out)
  if (name.startsWith("cheapest:")) {
    const pre = name.slice(9) + " of ";
    const v = Object.entries(ctx.prices).filter(([n]) => n.startsWith(pre) && !CHEAPEST_SKIP.test(n)).map(([, c]) => c).filter((c) => c != null);
    return v.length ? { c: Math.min(...v), flags: new Set() } : { c: null, flags: new Set([`no price: ${name}`]) };
  }
  if (name.startsWith("base:")) {
    const c = ctx.bases[name];
    return c != null ? { c, flags: new Set() } : { c: null, flags: new Set([`no price: ${prettyItem(name)}`]) };
  }
  if (SETTINGS.overrides[name] != null && SETTINGS.overrides[name] !== "") return { c: Number(SETTINGS.overrides[name]), flags: new Set([`your price: ${name}`]) };
  if (SETTINGS.freeLifeforce && LIFEFORCE.includes(name)) return { c: 0, flags: new Set() };
  if (ctx.prices[name] != null) return { c: ctx.prices[name], flags: new Set() };
  if (fallbackPrices[name] != null) return { c: fallbackPrices[name], flags: new Set([`estimated price: ${name}`]) };
  return { c: null, flags: new Set([`no price: ${name}`]) };
}

// "base:Colossal Tower Shield|Hunter|84-86" -> "Hunter Colossal Tower Shield (ilvl 84+)"
function prettyItem(name) {
  if (!name.startsWith("base:")) return name;
  const [n, inf, range] = name.slice(5).split("|");
  const [lo, hi] = range.split("-").map(Number);
  return `${inf ? inf + " " : ""}${n} (ilvl ${hi >= 86 ? `${lo}+` : lo > 1 ? `${lo}–${hi}` : `≤${hi}`})`;
}

const baseKey = (b) => `base:${b.name}|${b.influence || ""}|${(b.ilvl || [0, 100]).join("-")}`;
const clusterKey = (b) => `cluster:${b.size}|${b.enchant}|${b.passives}|${b.ilvl.join("-")}`;
const uniqueKey = (b) => `unique:${b.name}|${b.type}`;
const ninjaKey = (b) => (b.ninjaBase ? baseKey(b.ninjaBase) : b.ninjaCluster ? clusterKey(b.ninjaCluster) : uniqueKey(b.ninjaUnique));
const tradeOf = (ctx, craftId, role) => ctx.trade[DATA.useKey[`${craftId}|${role}`]] || null;
const tradeBody = (craftId, role) => DATA.trade.entries?.[DATA.useKey[`${craftId}|${role}`]]?.body || null;

function tradeUrl(body) {
  if (!body) return null;
  const where = P2 ? "trade2/search/poe2" : "trade/search";
  return `https://www.pathofexile.com/${where}/${encodeURIComponent(DATA.prices.league)}?q=${encodeURIComponent(JSON.stringify(body))}`;
}

// Fractured bases searched on a whole class: item and base must be the same base type (the owner, 28 Dec 2026). Same rule
// as mainBase in scripts/priority.mjs; `types` only exists in PoE 2's data.
function mainBase(sell, base) {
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
const mainOf = (ctx, c, m) => (c.group === "Fractured" && ctx.live ? mainBase(tradeOf(ctx, c.id, "sell")?.entry, m && tradeOf(ctx, c.id, `base:${m.id}`)?.entry) : null);

// minimum requirements: the row's own, or the base type a fractured mod sells on
const needsOf = (c) => { if (c.needs) return c.needs; const k = c.group === "Fractured" && DATA.useKey?.[`${c.id}|sell`], m = k && mainBase(DATA.trade.entries[k]); return m ? [`${m.type} (most sold type)`] : null; };

function basePrice(ctx, craft, m) {
  const b = m.base || {};
  if (b.chaos != null) return { c: b.chaos, flags: new Set(["estimated base price"]), src: "manual" };
  if (b.ninjaBase || b.ninjaCluster || b.ninjaUnique) {
    const c = ctx.bases[ninjaKey(b)];
    const v = DATA.prices.bases?.[ninjaKey(b)]?.v;
    return c != null ? { c, flags: new Set(), src: "poe.ninja", listings: v } : { c: null, flags: new Set(["no base price"]), src: "poe.ninja" };
  }
  if (b.trade) {
    const t = tradeOf(ctx, craft.id, `base:${m.id}`);
    // A base that can be fractured yourself (b.fracturedFrom → its "Fractured" row): when that is cheaper than
    // buying one – or none is listed – the craft's cost uses it (owner, 17 Dec 2026: the craft showed 116 div with
    // the bought base while fracturing it yourself was 37 div expected).
    const self = b.fracturedFrom != null ? ctx.selfFrac?.[b.fracturedFrom] : null;
    if (self != null && (t?.buy == null || self < t.buy)) {
      return { c: self, flags: new Set(), src: "fractured yourself, expected – buying costs more", self: true, bought: t?.buy ?? null, listings: t?.entry?.total, url: tradeUrl(tradeBody(craft.id, `base:${m.id}`)) };
    }
    const main = t?.entry?.types ? mainOf(ctx, craft, m) : null;
    if (main) {
      return main.base != null
        ? { c: main.base, flags: new Set(main.atLeast ? [`${main.type} costs more than the cheapest bases`] : []), src: `trade, ${main.atLeast ? "at least – no" : "2nd cheapest"} ${main.type}${main.atLeast ? " among the cheapest" : ""}`, listings: t.entry.total, url: tradeUrl(tradeBody(craft.id, `base:${m.id}`)) }
        : { c: null, flags: new Set([`no ${main.type} base listed`]), src: "trade", url: tradeUrl(tradeBody(craft.id, `base:${m.id}`)) };
    }
    return t?.buy != null
      ? { c: t.buy, flags: new Set(), src: "trade, 2nd cheapest", listings: t.entry?.total, url: tradeUrl(tradeBody(craft.id, `base:${m.id}`)) }
      : { c: null, flags: new Set(["base price from trade not fetched yet"]), src: "trade", url: tradeUrl(tradeBody(craft.id, `base:${m.id}`)) };
  }
  return { c: 0, flags: new Set(), src: "-" };
}

function evalMethod(ctx, craft, m) {
  const base = basePrice(ctx, craft, m);
  const flags = new Set(base.flags);
  let total = base.c ?? 0;
  let est = false, computed = false;
  let minChance = 1;
  const stages = m.stages.map((s) => {
    let cost = 0;
    const parts = s.cost.map(([it, q]) => {
      const p = priceOf(ctx, it);
      p.flags.forEach((f) => flags.add(f));
      const c = p.c == null ? null : p.c * q;
      cost += c ?? 0;
      return { it, q, c };
    });
    const p = chanceNum(s.chance);
    if (s.est) est = true;
    if (s.computed) computed = true;
    if (p < minChance) minChance = p;
    const before = total;
    total = s.restart ? (total + cost) / p : total + cost / p;
    return { label: s.label, cost, p, tries: 1 / p, expected: total - before, restart: !!s.restart, est: !!s.est, computed: s.computed, parts };
  });
  // A bulk recipe (sellNinja) with an input poe.ninja doesn't price would look like free profit: not complete
  const missingInput = (craft.sellNinja || craft.sellNinjaAvg) && [...flags].some((f) => f.startsWith("no price"));
  return { m, base, stages, total, est, computed, minChance, flags, complete: base.c != null && !missingInput };
}

// Fractured bases (both games, instant-buyout searches): priced at the cheapest instant-buyout listing – what a new base has to undercut.
// Not the sold median: the search also matches finished items, and the dear ones that vanish (sold or
// delisted) made a 9 div base look like 124.
const fracMin = (c) => c.group === "Fractured";
// One new listing at less than half of the rest is a mispriced item that is gone soon, so the next one sets the price. If it has been
// up for more than 6 hours nobody wanted it at that price either: then it counts (the owner, 27 Dec 2026).
// Both games since 1 Jan 2027. Same rule as scripts/priority.mjs.
function loneLow(vals, indexed, at) {
  if (!(vals?.length >= 5) || !indexed?.[0] || !at) return false;
  const hours = (Date.parse(at) - Date.parse(indexed[0])) / 36e5;
  return hours <= 6 && vals[0] < vals[1] / 2 && vals[2] <= vals[1] * 1.5;
}
const skipLow = (t) => !!t?.entry && loneLow(t.vals, t.entry.indexed, t.entry.updatedAt);

// ---------- unsure prices (the owner, 30 Dec 2026: "no more wrong prices") ----------
// Both games since 1 Jan 2027. A price that fails one of these checks is shown as "unsure" with the reason, never as a number, and
// the craft gets no profit. Checked against the live data of 30 Dec: a 125 div base shown as 25, a 2 div item as 39.
const UNSURE_AGE_H = 48;      // older than this
const UNSURE_JUMP = 2;        // base this many times cheaper / item this many times dearer than its usual price
const UNSURE_NO_SALE_D = 3;   // PoE 1: watched this many days without one sale – nobody pays the asked price
const UNSURE_CUT_LISTED = 40; // GGG's filter limit left out some variants of a mod: with few listings the price is off
// Usual price: the median of the last three days before today, in divines (the divine moves). what = 1 low, 2 to buy
function usualPrice(key, what) {
  const today = new Date().toISOString().slice(0, 10);
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10); // older days say nothing about today's price
  const v = DATA.history.filter((d) => d.date < today && d.date >= since && d.trade?.[key] && d.divine).slice(-3)
    .map((d) => { const [sell, low, buy] = d.trade[key]; return (what === 2 ? buy ?? low ?? sell : low ?? sell) / d.divine; }).filter((x) => x > 0).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] * DATA.prices.divine : null;
}
// Why a trade price can't be trusted, or null. kind: "base" (what you buy) or "sell"
function unsureTrade(ctx, craftId, role, kind, capped = false) {
  if (!ctx.live) return null;
  const key = DATA.useKey[`${craftId}|${role}`], t = ctx.trade[key], e = t?.entry;
  if (!e || !t.vals?.length) return null; // no price at all is already shown as missing
  const h = e.updatedAt ? (Date.now() - Date.parse(e.updatedAt)) / 36e5 : Infinity;
  if (h > UNSURE_AGE_H) return `price is ${Math.round(h / 24)} days old`;
  const n = e.total ?? e.totalMin ?? t.vals.length, sold = t.sales?.n ?? 0;
  if (role === "sell" && n < 5 && sold < MIN_SALES) return `only ${n} listed, ${sold || "none"} seen sold`;
  // fractured bases: nothing but finished items (6+ mod lines) is listed, so nothing shows what a base sells for
  if (P2 && role === "sell" && /^p2-frac-/.test(craftId) && e.lines?.length && e.lines.every((x) => x >= 6)) return "only finished items are listed";
  if (!P2 && role === "sell" && !sold && (t.sales?.days ?? 0) >= UNSURE_NO_SALE_D) return `none seen sold in ${Math.floor(t.sales.days)} days`;
  if (!P2 && role === "sell" && (t.sales?.perDay ?? 0) < 1 && t.vals.length >= 3 && t.vals[0] * 2.5 < t.low) return `listed from ${money(t.vals[0], false, true)}, the next ${money(t.vals[1], false, true)}, and few sold`;
  const nots = (e.body?.query?.stats || []).filter((g) => g.type === "not").reduce((a, g) => a + g.filters.length, 0);
  if (kind === "sell" && (e.cut || 0) > nots && e.total != null && e.total < UNSURE_CUT_LISTED) return "GGG's search limit hides some of the listings";
  if (capped) return null; // priced at what sold, not at what is asked
  const now = kind === "base" ? t.buy : t.low, was = usualPrice(key, kind === "base" ? 2 : 1), div = DATA.prices.divine;
  if (now != null && was != null && Math.abs(now - was) > div && (kind === "base" ? now * UNSURE_JUMP < was : now > was * UNSURE_JUMP)) return `was ${money(was, false, true)}, now ${money(now, false, true)}`;
  return null;
}
function unsureBase(ctx, c, x) {
  if (!ctx.live || !x.m.base?.trade || x.base.self) return null;
  if ([...x.base.flags].some((f) => f.includes("costs more than the cheapest bases"))) return "its base type isn't among the cheapest listings";
  return unsureTrade(ctx, c.id, `base:${x.m.id}`, "base");
}

function evalCraft(ctx, c) {
  const methods = c.methods.map((m) => evalMethod(ctx, c, m));
  for (const x of methods) x.unsure = unsureBase(ctx, c, x);
  // a method with an unsure base only counts when there is no other
  const complete = methods.filter((x) => x.complete), valid = complete.some((x) => !x.unsure) ? complete.filter((x) => !x.unsure) : complete;
  const best = (valid.length ? valid : methods).reduce((a, b) => (a.total <= b.total ? a : b));
  const t = tradeOf(ctx, c.id, "sell");
  // sellNinja: what the craft makes is priced on poe.ninja (bulk items, e.g. the PoE 2 Reforging Bench)
  // sellNinjaAvg: a random outcome among these, each equally likely – the average poe.ninja price
  const avgOf = (names) => { const v = names.map((n) => ctx.prices[n]).filter((x) => x != null); return v.length >= names.length * 0.8 ? v.reduce((a, x) => a + x, 0) / v.length : null; };
  // PoE 1, less than one sold a day: you have to be among the cheapest, so the 2nd cheapest listing counts
  const slow = !P2 && ctx.live && t?.low != null && (t.sales?.perDay ?? 0) < 1;
  const asking = c.sellNinjaAvg ? avgOf(c.sellNinjaAvg) : c.sellNinja ? ctx.prices[c.sellNinja] ?? null : mainOf(ctx, c) ? mainOf(ctx, c).sell : fracMin(c) ? (skipLow(t) ? t.vals[1] : t?.min ?? t?.low) : c.group === "Fractured" || c.sellLow || slow ? t?.low : t?.sell;
  // With enough estimated sales, price from what actually sold instead of what is listed (not for sellLow:
  // what sold from its search includes the better items)
  const useSold = ctx.live && SETTINGS.useSold && !c.sellLow && !fracMin(c) && t?.sales?.n >= MIN_SALES && t.sales.median != null
    // PoE 1: never more than what is asked now (1 Jan 2027: three vanished listings made a jewel listed from 25 div worth 1000)
    && (P2 || asking == null || t.sales.median < asking);
  // fractured bases: never more than what they seem to sell for (30 Dec 2026: maces listed from 89 div, sold around 55)
  const capped = ctx.live && fracMin(c) && asking != null && t?.sales?.n >= MIN_SALES && t.sales.median < asking;
  let raw = useSold || capped ? t.sales.median : asking;
  // floor + goodChance: the sell search is a good result; the other tries sell for the floor, so the price is the average
  let mix = null;
  if (c.floor) {
    const floor = tradeOf(ctx, c.id, "floor")?.low ?? null, k = SETTINGS.sellPct / 100;
    // mid + midChance: a decent result between the two; not priced yet counts as the floor
    const pm = c.midChance || 0, mid = c.mid ? tradeOf(ctx, c.id, "mid")?.sell ?? null : null;
    if (floor != null && raw != null) mix = { good: raw * k, floor: floor * k, p: c.goodChance, pm, mid: (mid ?? floor) * k, midKnown: mid != null };
    raw = floor == null ? null : c.goodChance * (raw ?? mid ?? floor) + pm * (mid ?? floor) + (1 - c.goodChance - pm) * floor;
  }
  const sellC = raw != null ? raw * (SETTINGS.sellPct / 100) : null;
  const byNinja = c.sellNinja || c.sellNinjaAvg;
  const unsureSell = byNinja || sellC == null ? null : unsureTrade(ctx, c.id, "sell", "sell", capped) ?? (c.floor ? unsureTrade(ctx, c.id, "floor", "sell") : null);
  const unsure = { base: best.complete ? best.unsure : null, sell: unsureSell };
  const profit = sellC != null && best.complete && !unsure.base && !unsure.sell ? sellC - best.total : null;
  return { methods, best, t, sellC, mix, unsure, sellSrc: byNinja ? "poe.ninja" : useSold || capped ? "sold" : "listed", asking, profit, margin: profit != null && best.total > 0 ? profit / best.total : null };
}

// ---------- risk (Monte Carlo over the cheapest method) ----------

function simulate(best, sellC, mix = null) {
  if (!best.complete) return null;
  // mulberry32 – a proper 32-bit PRNG (plain LCG math overflows double precision)
  const rnd = (() => { let a = 987654321 >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const geom = (p) => (p >= 1 ? 1 : Math.max(1, Math.ceil(Math.log(1 - rnd()) / Math.log(1 - p))));
  const base = best.base.c, st = best.stages;
  const totals = new Float64Array(SIMS);
  for (let i = 0; i < SIMS; i++) {
    let total = base, k = 0, guard = 0;
    while (k < st.length && guard++ < 100000) {
      const s = st[k];
      if (!s.restart) { total += geom(s.p) * s.cost; k++; }
      else { total += s.cost; if (rnd() < s.p) k++; else { total += base; k = 0; } }
    }
    totals[i] = total;
  }
  totals.sort();
  const q = (x) => totals[Math.min(SIMS - 1, Math.floor(x * SIMS))];
  let loss = null;
  const over = (x) => { let n = 0; for (const t of totals) if (t > x) n++; return n / SIMS; };
  if (sellC != null) loss = mix ? mix.p * over(mix.good) + mix.pm * over(mix.mid) + (1 - mix.p - mix.pm) * over(mix.floor) : over(sellC);
  return { p10: q(0.1), p50: q(0.5), p90: q(0.9), loss };
}

// ---------- confidence ----------

function confidence(r) {
  const reasons = [];
  let score = 3;
  const t = r.t;
  const n = t?.entry?.total ?? null;
  if (r.sellC == null) return { level: 0, label: "–", reasons: ["no sell price"] };
  if (r.cur.unsure.base || r.cur.unsure.sell) return { level: 0, label: "–", reasons: [r.cur.unsure.base && `Base: ${r.cur.unsure.base}`, r.cur.unsure.sell && `Sell price: ${r.cur.unsure.sell}`].filter(Boolean) };
  if (n != null && n < 5) { score -= 2; reasons.push(`only ${n} listed`); }
  else if (n != null && n < 15) { score -= 1; reasons.push(`${n} listed`); }
  if (t?.fresh != null && SETTINGS.maxAge > 0 && t.fetched) {
    const old = t.fetched - t.fresh;
    if (t.fresh < MIN_FRESH) { score -= 1; reasons.push(`only ${t.fresh} of the ${t.fetched} cheapest listed in the last ${SETTINGS.maxAge} days – price from old listings`); }
    else if (old / t.fetched >= 0.5) { score -= 1; reasons.push(`${old} of the ${t.fetched} cheapest are ${SETTINGS.maxAge}+ days old – slow to sell`); }
  }
  const vals = t?.usedFresh ? t.vals.filter((_, i) => t.entry.indexed[i] && ageDays(t.entry.indexed[i]) <= SETTINGS.maxAge) : t?.vals || [];
  if (vals.length >= 4) {
    const v = vals.slice(1), med = v[Math.floor(v.length / 2)];
    const spread = (v[Math.floor(v.length * 0.75)] - v[Math.floor(v.length * 0.25)]) / med;
    if (spread > 1) { score -= 1; reasons.push(`wide price spread (${Math.round(spread * 100)}%)`); }
  }
  const age = t?.entry?.updatedAt ? (Date.now() - new Date(t.entry.updatedAt)) / 3600e3 : null;
  if (age != null && age > 6) { score -= 1; reasons.push(`sell price ${age.toFixed(0)} h old`); }
  const sl = t?.sales;
  if (sl && sl.days >= 1 && sl.n === 0) { score -= 1; reasons.push(`no sales seen in ${sl.days.toFixed(1)} days`); }
  else if (sl?.perDay != null && sl.days >= 1 && sl.perDay < 0.5) { score -= 1; reasons.push(`sells slowly (~${sl.perDay.toFixed(1)}/day)`); }
  if (r.cur.best.est) { score -= 1; reasons.push("some chances are estimates"); }
  if (r.c.group === "Gear") { score -= 1; reasons.push("trade search matches key mods only"); }
  if ([...r.cur.best.flags].some((f) => f.startsWith("no price") || f.startsWith("estimated"))) { score -= 1; reasons.push("a cost item is missing or estimated"); }
  const level = score >= 3 ? 3 : score === 2 ? 2 : 1;
  return { level, label: ["–", "Low", "Medium", "High"][level], reasons: reasons.length ? reasons : ["many listings, tight prices, guide or game-data odds"] };
}

// ---------- trend ----------

function trend(c) {
  const days = DATA.history.slice(-30);
  if (days.length < 2) return null;
  const ctxOf = (d) => { if (!DAY_CTX.has(d.date)) DAY_CTX.set(d.date, dayContext(d)); return DAY_CTX.get(d.date); };
  const pts = days.map((d) => ({ date: d.date, profit: evalCraft(ctxOf(d), c).profit }));
  const valid = pts.filter((p) => p.profit != null);
  if (valid.length < 2) return null;
  const last = valid[valid.length - 1].profit;
  const weekAgo = valid.find((p) => p.date >= new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)) || valid[0];
  return { pts, change: last - weekAgo.profit };
}

function sparkline(tr) {
  if (!tr) return '<span class="muted small">building…</span>';
  const vals = tr.pts.map((p) => p.profit);
  const ok = vals.filter((v) => v != null);
  const min = Math.min(0, ...ok), max = Math.max(0, ...ok), w = 84, h = 24;
  const x = (i) => (i / Math.max(1, vals.length - 1)) * (w - 2) + 1;
  const y = (v) => h - 2 - ((v - min) / (max - min || 1)) * (h - 4);
  let d = "", pen = false;
  vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
  const cls = tr.change > 0 ? "pos" : tr.change < 0 ? "neg" : "muted";
  const title = tr.pts.map((p) => `${p.date}: ${p.profit == null ? "–" : money(p.profit, true, true)}`).join("\n");
  return `<svg class="spark ${cls}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Profit trend"><title>${esc(title)}</title><line x1="0" x2="${w}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" class="zero"/><path d="${d}"/></svg>
    <div class="small ${cls}">${money(tr.change, true)} 7d</div>`;
}

// ---------- formatting ----------

function money(chaos, signed = false, plain = false) {
  if (chaos == null || !isFinite(chaos)) return plain ? "–" : '<span class="muted">–</span>';
  const div = DATA.prices.divine;
  const sign = signed && chaos > 0 ? "+" : "";
  if ($("unit").value === "c" || !div) return `${sign}${Math.round(chaos).toLocaleString("en-US")}${UNIT}`;
  const d = chaos / div;
  const s = Math.abs(d) >= 100 ? d.toFixed(0) : Math.abs(d) >= 10 ? d.toFixed(1) : d.toFixed(2);
  return `${sign}${s} div`;
}
const pct = (x) => (x == null ? '<span class="muted">–</span>' : `${(x * 100).toFixed(0)}%`);
function chanceTxt(p) {
  if (p >= 0.995) return "100%";
  if (p >= 0.1) return `${(p * 100).toFixed(0)}%`;
  return `1/${Math.round(1 / p).toLocaleString("en-US")}`;
}
// How often the update refreshes a price (same rules as scripts/priority.mjs): searches for crafts that
// make money or are within 20% of break-even are "hot", losses down to −60% "warm", bigger losses "cold".
// The fracture scan has its own, longer targets. Night runs (23–10 Stockholm) do fewer searches.
const HEAT_TARGET = { guide: { hot: 2, warm: 3, unknown: 2, cold: 6 }, scan: { hot: 3, warm: 8, unknown: 6, cold: 22 } };
function heatOf(r) {
  if (r.profit == null && r.margin == null) return "unknown";
  if (r.profit > 0 || (r.margin != null && r.margin >= -0.2)) return "hot";
  return r.margin == null || r.margin >= -0.6 ? "warm" : "cold";
}
function freshnessHtml(r) {
  if (r.c.sellNinja || r.c.sellNinjaAvg) return `<div class="small muted">poe.ninja</div>`;
  const at = r.t?.entry?.updatedAt;
  if (!at) return `<div class="small muted">not fetched</div>`;
  const heat = heatOf(r), target = HEAT_TARGET[r.t.entry.scan ? "scan" : "guide"][heat];
  const h = (Date.now() - Date.parse(at)) / 36e5;
  const late = h > target * 1.5 + 1;
  const tip = `${heat === "unknown" ? "No profit estimate yet" : heat[0].toUpperCase() + heat.slice(1)} – refreshed about every ${target} h${r.t.entry.scan ? " (fracture scan)" : ""}${late ? ". Overdue: GGG's search limit is shared by everything, so busy periods push the oldest searches back" : ""}`;
  return `<div class="small ${late ? "warn" : "muted"}" title="${esc(tip)}">${ago(at)} · <span class="heat ${heat}">${heat}</span></div>`;
}

function ago(iso) {
  if (!iso) return "never";
  const min = (Date.now() - new Date(iso).getTime()) / 60000;
  if (min < 1) return "just now";
  if (min < 90) return `${Math.round(min)} min ago`;
  if (min < 48 * 60) return `${(min / 60).toFixed(1)} h ago`;
  return `${Math.round(min / 1440)} days ago`;
}

function ninjaBuildsUrl(usage) {
  if (!usage) return null;
  const params = [];
  if (usage.keypassives?.length) params.push(`keypassives=${usage.keypassives.map(encodeURIComponent).join(",")}`);
  if (usage.skills?.length) params.push(`skills=${usage.skills.map(encodeURIComponent).join(",")}`);
  if (usage.items?.length) params.push(`items=${usage.items.map(encodeURIComponent).join(",")}`);
  if (!params.length) return null;
  return `https://poe.ninja/${GAME}/builds/${DATA.prices.leagueSlug}?${params.join("&")}`;
}

// Link for a base priced from poe.ninja: a trade search for a plain base you can craft on – any
// non-unique rarity, but not fractured, corrupted, mirrored or influenced (unless the craft needs that
// influence), in the craft's ilvl range – so you see what you can actually buy.
// Cluster jewels keep their poe.ninja page – their enchants are awkward to search on trade.
const INFLUENCES = ["shaper", "elder", "crusader", "redeemer", "hunter", "warlord"]; // trade: pseudo.pseudo_has_<x>_influence
// bestQuality = the most chaos to pay: the bases with the highest quality first (same search as qualityBody in scripts/update.mjs)
function ninjaBaseUrl(base, bestQuality) {
  const slug = DATA.prices.leagueSlug;
  if (base?.ninjaCluster) return `https://poe.ninja/poe1/economy/${slug}/cluster-jewels?name=${encodeURIComponent(base.ninjaCluster.enchant)}`;
  if (base?.ninjaUnique) { // uncorrupted, not Foulborn – what you Vaal
    const u = base.ninjaUnique;
    return tradeUrl({ query: { status: { option: "securable" }, name: u.name, type: u.type,
      filters: { type_filters: { filters: { rarity: { option: "unique" } } }, misc_filters: { filters: { corrupted: { option: "false" }, mutated: { option: "false" } } } } }, sort: { price: "asc" } });
  }
  if (!base?.ninjaBase) return null;
  const nb = base.ninjaBase;
  const misc = { fractured_item: { option: "false" }, corrupted: { option: "false" }, mirrored: { option: "false" } };
  // poe.ninja's 86 means 86 and up, so only a lower maximum (≤82 wands) is a real limit
  if (nb.ilvl) misc.ilvl = { min: nb.ilvl[0], ...(nb.ilvl[1] && nb.ilvl[1] < 86 ? { max: nb.ilvl[1] } : {}) };
  if (bestQuality) misc.quality = { min: 21 };
  // exactly the influences the craft needs (usually none): each one required, and no others
  const want = (nb.influence || "").toLowerCase().split("/").filter((x) => INFLUENCES.includes(x));
  const stats = !want.length ? [{ type: "not", filters: [{ id: "pseudo.pseudo_has_influence_count", value: { min: 1 } }] }] : [
    { type: "and", filters: want.map((inf) => ({ id: `pseudo.pseudo_has_${inf}_influence` })) },
    { type: "not", filters: INFLUENCES.filter((inf) => !want.includes(inf)).map((inf) => ({ id: `pseudo.pseudo_has_${inf}_influence` })) },
  ];
  return tradeUrl({
    query: { status: { option: "securable" }, type: nb.name, stats,
      filters: { type_filters: { filters: { rarity: { option: "nonunique" } } }, misc_filters: { filters: misc }, ...(bestQuality ? { trade_filters: { filters: { price: { max: bestQuality } } } } : {}) } },
    sort: bestQuality ? { quality: "desc" } : { price: "asc" },
  });
}

// ---------- expected item ----------

const CATEGORY_NAMES = {
  "armour.boots": "Boots", "armour.chest": "Body Armour", "armour.shield": "Shield", "armour.quiver": "Quiver",
  "accessory.amulet": "Amulet", "accessory.ring": "Ring", "weapon.wand": "Wand", "weapon.twoaxe": "Two Hand Axe",
  "weapon.onesword": "One Hand Sword", jewel: "Jewel",
};

// "+# to Level of all Spell Skill Gems", min 1 -> "+1 to Level of all Spell Skill Gems";
// "#% increased Projectile Speed", min 42 -> "42% increased Projectile Speed" + a "min" tag
function modLine(m) {
  if (m.text == null) return String(m.id || "?"); // a mod given only by its trade id
  const text = m.text.replace(/ \(Local\)$/, "");
  if (m.min == null || (m.text.match(/#/g) || []).length > 1) return text;
  return text.replace("#", m.max != null && m.max !== m.min ? `${m.min}–${m.max}` : String(m.min));
}
const hasMin = (m) => m.min != null && m.min > 1 && m.max == null && m.text != null && (m.text.match(/#/g) || []).length === 1;

// a `counts` group's tag: only fractured, only normal, or either (the default kinds include desecrated too)
const countKind = (g) => {
  const only = (k) => g.mods.every((m) => m.kinds?.length === 1 && m.kinds[0] === k);
  return only("fractured") ? "fractured" : only("explicit") ? "searched" : "either";
};

// Lines for the item tooltip: [text, kind] where kind = searched | fractured | either | notable | expected
function describeItem(c) {
  const s = c.sell || {};
  const lines = [];
  const header = [s.name, s.type].filter(Boolean).join(" ") || CATEGORY_NAMES[s.category] || c.category;
  const rarity = s.gemLevel ? (s.corrupted ? "Skill gem, corrupted" : "Skill gem") : c.category === "Support Gem" ? "Support gem" : c.group === "Fractured" ? "Fractured base" : s.rarity === "unique" ? (s.corrupted ? "Unique, corrupted" : "Unique") : s.rarity === "magic" ? "Magic" : "Rare";
  if (s.influences?.length) lines.push([s.influences.map((x) => x[0].toUpperCase() + x.slice(1)).join(" + ") + " influenced", "searched"]);
  if (s.enchant) lines.push([`Adds ${s.passives?.[0]} Passive Skills`, "enchant"], [`Added Small Passive Skills grant: ${s.enchant}`, "enchant"]);
  if (s.gemLevel) lines.push([`Level ${s.gemLevel[0]}${s.gemLevel[1] === s.gemLevel[0] ? "" : "+"}`, "searched"]);
  if (s.runeSockets) lines.push([`${s.runeSockets}+ augment sockets`, "searched"]);
  if (s.gemSockets) lines.push([`${s.gemSockets[0]}${s.gemSockets[1] === s.gemSockets[0] ? "" : "+"} support sockets`, "searched"]);
  if (s.pdps) lines.push([`Physical DPS ${s.pdps}+`, "searched"]);
  if (s.es) lines.push([`Energy Shield ${s.es}+`, "searched"]);
  if (s.ev) lines.push([`Evasion Rating ${s.ev}+`, "searched"]);
  if (s.ar) lines.push([`Armour ${s.ar}+`, "searched"]);
  for (const m of s.anyKind || []) lines.push([modLine(m), "either", hasMin(m)]);
  for (const m of s.mods || []) lines.push([modLine(m) + (m.kind === "crafted" ? " (crafted)" : m.kind === "implicit" ? " (corrupted implicit)" : ""), m.kind === "fractured" ? "fractured" : "searched", hasMin(m)]);
  // counts: at least N of these mods, each normal, fractured or desecrated
  for (const g of s.counts || []) lines.push([`${g.min > 1 ? `At least ${g.min} of` : g.mods.length > 1 ? "One of" : ""}${g.mods.length > 1 || g.min > 1 ? ": " : ""}${g.mods.map(modLine).join(" / ")}`, countKind(g), g.mods.length === 1 && hasMin(g.mods[0])]);
  for (const n of s.notables || []) lines.push([`1 Added Passive Skill is ${n}`, "notable"]);
  if (s.anyOf?.length) {
    const names = s.anyOf.map((x) => modLine(x).replace("1 Added Passive Skill is ", ""));
    lines.push([`${s.anyOfMin > 1 ? `At least ${s.anyOfMin} of` : "One of"}: ${names.join(" / ")}`, "searched"]);
  }
  if (s.notText) lines.push([s.notText, "searched"]);
  for (const r of c.result || []) lines.push([r, "expected"]);
  return { header, rarity, lines };
}

function itemHtml(c) {
  const d = describeItem(c);
  const tag = { either: "fractured or normal", fractured: "fractured", expected: "not in search" };
  return `<div class="itembox">
    <div class="itemhead"><span class="muted small">${esc(d.rarity)}</span><div>${esc(d.header)}</div></div>
    ${d.lines.map(([t, k, min]) => `<div class="mod ${k}">${esc(t)}${min ? ' <span class="modtag">or more</span>' : ""}${tag[k] ? ` <span class="modtag">${tag[k]}</span>` : ""}</div>`).join("")}
  </div>
${d.lines.some(([, k]) => k === "expected") ? '\n  <p class="small muted">Grey lines are not in the search.</p>' : ""}`;
}

// ---------- rows ----------

function buildRows() {
  // fractured bases first: crafts that start from one use the cheaper of buying it and fracturing it yourself
  const ctx = withSelfFrac(liveContext());
  DAY_CTX = new Map();
  ROWS = DATA.crafts.crafts.map((c) => {
    const cur = evalCraft(ctx, c);
    const r = {
      c, cur, t: cur.t, sellC: cur.sellC, sellSrc: cur.sellSrc, profit: cur.profit, margin: cur.margin,
      listings: c.sellNinja ? DATA.prices.prices[c.sellNinja]?.v ?? null : cur.t?.entry?.total ?? cur.t?.entry?.totalMin ?? null,
      // grouped scan searches only know a lower bound when they didn't see every listing
      listingsMin: !c.sellNinja && cur.t?.entry?.total == null && cur.t?.entry?.totalMin != null,
      search: [c.name, c.category, c.summary, ...(c.sell?.notables || []), ...((c.sell?.anyOf || []).map((x) => x.text))].join(" ").toLowerCase(),
    };
    r.risk = cur.unsure.base ? null : simulate(cur.best, cur.unsure.sell ? null : cur.sellC, cur.mix);
    r.conf = confidence(r);
    r.trend = trend(c);
    return r;
  });
  BY_ID = Object.fromEntries(ROWS.map((r) => [r.c.id, r]));
}

function selfFracture(craftId) {
  return ROWS.find((r) => r.c.group === "Fractured" && (r.c.usedBy || []).includes(craftId)) || null;
}

// ---------- rendering ----------

// The update's own health check (scripts/update.mjs, checkHealth): a warning when prices fall behind
function healthHtml(h) {
  if (!h || h.level === "ok") return "";
  const tip = `Craft searches: median age ${h.guide?.ageP50} h (${h.guide?.overdueP50}× target). Scan: oldest ${h.scan?.ageMax} h. Never run: ${h.never}. Failed: ${h.errors}. Runs stopped at GGG's limit lately: ${h.stoppedRecently}.${h.targetScale && (h.targetScale.guide > 1 || h.targetScale.scan > 1) ? ` Target ages stretched to fit GGG's limit: craft ×${h.targetScale.guide}, scan ×${h.targetScale.scan}.` : ""} Checked ${ago(h.at)}.`;
  // "scan prices are behind: 10% are over 3.75× their target age" says little to a reader: the age does
  const text = h.messages.every((m) => /prices are behind/.test(m)) ? `Some prices are old (the oldest ${Math.round(Math.max(h.guide?.ageMax || 0, h.scan?.ageMax || 0))} h). The age is under each sell price.` : h.messages.join("; ");
  return `<div class="${h.level === "bad" ? "bad" : "warnline"}" title="${esc(h.messages.join("; ") + ". " + tip)}">⚠ ${esc(text)}</div>`;
}

function renderStatus() {
  const p = DATA.prices;
  const min = (Date.now() - new Date(p.updatedAt).getTime()) / 60000;
  const entries = Object.values(DATA.trade.entries || {});
  const withData = entries.filter((e) => e.chaos != null).length;
  const oldest = entries.map((e) => e.updatedAt).filter(Boolean).sort()[0];
  const custom = [SETTINGS.freeLifeforce && "free lifeforce", SETTINGS.sellPct !== 100 && `selling at ${SETTINGS.sellPct}%`, SETTINGS.maxAge !== DEFAULTS.maxAge && (SETTINGS.maxAge ? `listings up to ${SETTINGS.maxAge} days` : "listings of any age"), Object.keys(SETTINGS.overrides).length && `${Object.keys(SETTINGS.overrides).length} own prices`].filter(Boolean);
  const health = DATA.trade.health, stale = min > STALE_MIN;
  $("status").innerHTML = `${esc(p.league)}${P2 && p.league === "Standard" ? " (until 1.0 starts)" : ""} · 1 div = ${Math.round(p.divine).toLocaleString("en-US")}${UNIT} · prices <span class="${stale ? "bad" : "ok"}">${ago(p.updatedAt)}</span>${stale ? " – stale!" : ""}${health && health.level !== "ok" ? ' <span class="warnline">⚠</span>' : ""}`;
  $("statusMore").innerHTML = `
    ${entries.length ? `<div>Trade: ${withData}/${entries.length} searches priced · oldest ${ago(oldest)}</div>` : ""}
    ${healthHtml(health)}
    ${custom.length ? `<div class="warnline">Your settings: ${esc(custom.join(", "))}</div>` : ""}`;
}

const tabOf = (c) => (c.group === "Fractured" ? "fractured" : c.group === "Gem" ? "gems" : "crafts");
const inTab = (r) => tabOf(r.c) === state.tab;

function renderTabChrome() {
  // a tab with nothing in it (PoE 2 before its fractured bases are added) is hidden
  for (const t of ["fractured", "gems", "chance"]) {
    const has = t === "chance" ? !!chanceData() : ROWS.some((r) => tabOf(r.c) === t);
    document.querySelector(`.tabs button[data-tab="${t}"]`).hidden = !has;
    if (!has && state.tab === t) { state.tab = "crafts"; if (t === "gems") loadMinp(); }
  }
  const fr = state.tab === "fractured";
  document.querySelectorAll(".tabs button[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === state.tab)));
  $("groupWrap").hidden = state.tab !== "crafts";
  $("sourceWrap").hidden = !fr;
  $("defenceWrap").hidden = !fr;
  $("tabnote").hidden = !fr || P2;
  $("tabnote2").hidden = !fr || !P2;
  $("groupmodsWrap").hidden = !fr;
  ($("colName").querySelector("button") || $("colName")).textContent = fr ? "Fractured base" : state.tab === "gems" ? "Gem" : "Craft";
  const cats = [...new Set(ROWS.filter(inTab).map((r) => r.c.category))].sort();
  const was = picked("category"), saved = SETTINGS.ui?.filters?.category;
  const cur = new Set(was.length ? was : Array.isArray(saved) ? saved : saved ? [saved] : []);
  // nothing saved = all ticked; a slot this tab didn't have before starts ticked only then
  $("category").innerHTML = cats.map((c) => `<option${!cur.size || cur.has(c) ? " selected" : ""}>${esc(c)}</option>`).join("");
  MultiSelect.enhance($("category"));
}

// Quick views: one click instead of several filters. "saved" ignores the other filters, so a saved craft never
// disappears (the owner, 22 Dec 2026: "where did my crafts from yesterday go?" – Min profit had hidden them).
const isSaved = (r) => (SETTINGS.saved || []).includes(r.c.id);
const perDay = (r) => r.t?.sales?.perDay ?? null;
const FAST = P2 ? 5 : 1, SAFE = P2 ? 1 : 0.5; // sold a day; PoE 1 has few players left
const VIEWS = {
  safe: { label: "Safer", tip: `Loss risk at most 25%, confidence medium or high, at least 5 listed and about one sold ${P2 ? "a day" : "every other day"}`, test: (r) => r.profit > 0 && (r.risk?.loss ?? 1) <= 0.25 && r.conf.level >= 2 && (r.listings ?? 0) >= 5 && (perDay(r) == null ? !!(r.c.sellNinja || r.c.sellNinjaAvg) : perDay(r) >= SAFE) },
  cheap: { label: "Cheap to try", tip: "90% budget at most 5 div", test: (r) => r.risk && r.risk.p90 <= 5 * (DATA.prices.divine || 1) },
  fast: { label: "Sells fast", tip: `About ${FAST} or more sold a day (estimated)`, test: (r) => (perDay(r) ?? 0) >= FAST },
  saved: { label: "★ Saved", tip: "The crafts you starred, whatever the other filters say", test: isSaved },
};

function rowFilter() {
  const g = state.tab === "crafts" ? picked("group") : [];
  const src = state.tab === "fractured" ? picked("source") : [], def = state.tab === "fractured" ? picked("defence") : [];
  const cat = picked("category"), ph = picked("phase"), tier = picked("tier"), div = DATA.prices.divine || 1;
  const maxc = Number($("maxcost").value) * div;
  const minl = Number($("minlist").value) || 0;
  const mins = Number($("minsales").value) || 0;
  const minp = $("minprofit").value === "" ? null : Number($("minprofit").value) * div;
  const noSell = $("hidenosell").checked, view = VIEWS[state.view];
  // null = shown, otherwise the first reason it is hidden (keys of HIDDEN_TEXT)
  return (r) =>
    state.view === "saved" ? (isSaved(r) ? null : "view")
    : (g.length && !g.includes(r.c.group)) || (src.length && !src.includes(r.c.scan ? "scan" : "guide")) || (def.length && !def.includes(r.c.defence))
      || (cat.length && !cat.includes(r.c.category)) || (ph.length && !ph.some((p) => r.c.phases.includes(p))) || (tier.length && !tier.includes(r.c.tier)) ? "picks"
    : noSell && r.sellC == null ? "nosell"
    : minp != null && !(r.profit != null && r.profit >= minp) ? "profit"
    : maxc && !(r.risk && r.risk.p90 <= maxc) ? "cost"
    : minl && !((r.listings ?? 0) >= minl) ? "listings"
    : mins && !((perDay(r) ?? 0) >= mins) ? "sales"
    : view && !view.test(r) ? "view" : null;
}
const HIDDEN_TEXT = {
  picks: () => "by the dropdowns", nosell: () => "without a price", profit: () => `under ${$("minprofit").value} div profit`, cost: () => "over your budget",
  listings: () => "with few listings", sales: () => "that sell slowly", view: () => `outside "${VIEWS[state.view].label}"`,
};
let HIDDEN = {}; // reason → how many, for the summary line
function filterRows() {
  const q = $("q").value.trim().toLowerCase(), why = rowFilter();
  HIDDEN = {};
  return ROWS.filter((r) => {
    if (!inTab(r) || (q && !r.search.includes(q))) return false;
    const w = why(r);
    if (w) HIDDEN[w] = (HIDDEN[w] || 0) + 1;
    return !w;
  });
}

// "15 of 70 crafts · hidden: 41 under 0.5 div profit, 14 without a price [Show all]"
function renderSummary(shown) {
  const hidden = Object.entries(HIDDEN).sort((a, b) => b[1] - a[1]), nHidden = hidden.reduce((a, [, n]) => a + n, 0);
  const what = { fractured: "bases", gems: "gem crafts" }[state.tab] || "crafts", q = $("q").value.trim();
  const changed = state.view || FILTERS.some((f) => f !== "unit" && f !== "groupmods" && isChanged(f));
  $("summary").innerHTML = state.before
    ? `Filters cleared to show this craft. <button type="button" class="linkbtn" data-act="back">← Back to my list</button>`
    : state.view === "saved" ? `<strong>${shown}</strong> saved`
    : `<strong>${shown}</strong> of ${shown + nHidden} ${what}${q ? ` matching “${esc(q)}”` : ""}${nHidden ? ` · hidden: ${hidden.slice(0, 3).map(([k, n]) => `${n} ${esc(HIDDEN_TEXT[k]())}`).join(", ")} <button type="button" class="linkbtn" data-act="all">Show all</button>` : ""}${changed ? ' <button type="button" class="linkbtn" data-act="reset">Reset filters</button>' : ""}`;
}

function renderFilterChrome() {
  const phone = matchMedia("(max-width: 760px)").matches, open = !!SETTINGS.ui?.more;
  const n = FILTERS.filter((f) => f !== "q" && f !== "unit" && (phone || !MAIN_FILTERS.includes(f)) && !$(f).closest("[id$=Wrap]")?.hidden && isChanged(f)).length;
  $("moreFilters").hidden = !open;
  document.querySelector(".controls").classList.toggle("open", open);
  $("moreBtn").textContent = `${phone ? "Filters" : "More filters"}${n ? ` (${n})` : ""} ${open ? "▴" : "▾"}`;
  $("moreBtn").setAttribute("aria-expanded", String(open));
  $("moreBtn").classList.toggle("on", n > 0);
  const nSaved = ROWS.filter((r) => inTab(r) && isSaved(r)).length;
  $("views").innerHTML = [["", { label: "All", tip: "No quick view" }], ...Object.entries(VIEWS)].map(([k, v]) =>
    `<button type="button" class="view" data-view="${k}" aria-pressed="${state.view === k}" title="${esc(v.tip)}">${esc(v.label)}${k === "saved" && nSaved ? ` (${nSaved})` : ""}</button>`).join("");
  $("sortSel").value = [...$("sortSel").options].some((o) => o.value === state.sort) ? state.sort : "profit";
}

function sortRows(rows) {
  const k = state.sort;
  const val = (r) => ({
    name: r.c.name, cost: r.cur.best.complete && !r.cur.unsure.base ? r.cur.best.total : null, budget: r.risk?.p90 ?? null, sell: r.cur.unsure.sell ? null : r.sellC,
    profit: r.profit, margin: r.margin, loss: r.risk?.loss ?? null, conf: r.conf.level || null,
    trend: r.trend?.change ?? null, listings: r.listings,
  }[k]);
  return rows.sort((a, b) => {
    const va = val(a), vb = val(b);
    if (va == null && vb == null) return 0;
    if (va == null) return 1; // missing values always last
    if (vb == null) return -1;
    const d = typeof va === "string" ? va.localeCompare(vb) : va - vb;
    return state.asc ? d : -d;
  });
}

// Minimum requirements in bold, on the row and first in the details (gems; the owner, 23 Dec 2026)
const needsHtml = (c) => (needsOf(c) || []).map((n) => `<div class="needs">${esc(n)}</div>`).join("");

const unsureHtml = (what, why) => `<span class="unsure" title="This price can't be trusted right now, so no profit is shown. Check trade.">unsure</span><div class="small muted">${esc(why)}</div>`;

function rowHtml(r, group = null, level = 0) {
  const c = r.c, best = r.cur.best;
  const flags = [...best.flags];
  const warn = flags.length ? `<span class="badge warn" title="${esc(flags.join("\n"))}">!</span>` : "";
  const est = best.est ? '<span class="badge est" title="At least one chance is an estimate">≈</span>' : best.computed ? '<span class="badge data" title="Chances computed from game data (RePoE)">data</span>' : "";
  const sellUrl = tradeUrl(tradeBody(c.id, "sell"));
  const buildsUrl = ninjaBuildsUrl(c.usage);
  const baseUrl = best.base.url || ninjaBaseUrl(best.m.base);
  const open = state.open.has(c.id);
  const saved = isSaved(r);
  const usedBy = (c.usedBy || []).length ? ` · used by ${c.usedBy.length} craft${c.usedBy.length > 1 ? "s" : ""}` : "";
  const risk = r.risk;
  const lossCls = risk?.loss == null ? "" : risk.loss > 0.5 ? "neg" : risk.loss > 0.25 ? "warn" : "pos";
  return `
  <tr class="craft${open ? " open" : ""}${level ? ` lvl${level}` : ""}" data-id="${esc(c.id)}">
    <td class="c-name"><div class="cname"><button type="button" class="star" data-star="${esc(c.id)}" aria-pressed="${saved}" aria-label="Save ${esc(c.name)}" title="${saved ? "Saved – click to remove" : "Save: find it again under ★ Saved"}">${saved ? "★" : "☆"}</button><span class="tier">${esc(c.tier)}</span><button type="button" class="cbtn" aria-expanded="${open}">${esc(c.name)}</button></div>
        <div class="cmeta">${esc(c.category)} · ${esc(best.m.name)}${c.methods.length > 1 ? ` (best of ${c.methods.length})` : ""}${usedBy}${c.scan ? ` · <span class="scantag" title="Generated by the fracture scan">scan</span>` : ""}${c.phases.map((p) => ` <span class="phase">${PHASES[p] || p}</span>`).join("")}</div>
        ${group ? `<button type="button" class="grouptoggle" data-group="${esc(group.key)}" aria-expanded="${group.open}">${group.open ? "▾ hide" : "▸"} ${group.n} other base${group.n > 1 ? "s" : ""}</button>` : ""}
        ${needsHtml(c)}</td>
    <td class="num c-cost" data-l="Exp. cost">${r.cur.unsure.base ? unsureHtml("base", r.cur.unsure.base) : best.complete ? money(best.total) : '<span class="muted">–</span>'}${warn}${est}<div class="small muted">hardest step ${chanceTxt(best.minChance)}</div></td>
    <td class="num c-budget" title="Budget that finishes the craft in 90% of simulated runs (median ${risk ? money(risk.p50, false, true) : "–"})">${risk ? money(risk.p90) : '<span class="muted">–</span>'}</td>
    <td class="num c-sell" data-l="Sell price">${r.cur.unsure.sell ? unsureHtml("sell price", r.cur.unsure.sell) : money(r.sellC)}${r.sellSrc === "sold" && !r.cur.unsure.sell ? '<span class="badge data" title="Median estimated sold price">sold</span>' : ""}${r.cur.mix && !r.cur.unsure.sell ? `<div class="small muted" title="Average of a good result and the floor">good ${money(r.cur.mix.good)} (${chanceTxt(r.cur.mix.p)})</div>` : ""}${freshnessHtml(r)}</td>
    <td class="num c-profit ${r.profit > 0 ? "pos" : r.profit < 0 ? "neg" : ""}" data-l="Exp. profit">${money(r.profit, true)}</td>
    <td class="num c-margin ${r.margin > 0 ? "pos" : r.margin < 0 ? "neg" : ""}">${pct(r.margin)}</td>
    <td class="num c-loss ${lossCls}" data-l="Loss risk" title="Share of simulated runs that cost more than the sell price">${risk?.loss == null ? '<span class="muted">–</span>' : pct(risk.loss)}</td>
    <td class="c-conf" data-l="Confidence"><span class="conf conf${r.conf.level}" title="${esc(r.conf.reasons.join("\n"))}">${r.conf.label}</span></td>
    <td class="trendcell c-trend">${sparkline(r.trend)}</td>
    <td class="num c-supply" data-l="Supply">${r.listings == null ? '<span class="muted">–</span>' : r.listingsMin ? `<span title="At least this many: one search covered several mods and didn't reach the end of this one's listings">≥${r.listings}</span>` : r.listings}${staleHtml(r.t)}${salesCellHtml(r.t)}</td>
    <td class="links c-links">
      ${sellUrl ? `<a href="${esc(sellUrl)}" target="_blank" rel="noopener">${c.group === "Fractured" ? "Fractured base" : "Finished item"} ↗</a>` : ""}
      ${baseUrl ? `<a href="${esc(baseUrl)}" target="_blank" rel="noopener">${c.group === "Fractured" ? "Plain base" : "Base"} ↗</a>` : ""}
      ${buildsUrl ? `<a href="${esc(buildsUrl)}" target="_blank" rel="noopener">poe.ninja builds ↗</a>` : ""}
    </td>
  </tr>
  ${open ? detailHtml(r) : ""}`;
}

function methodHtml(r, x) {
  const isBest = x === r.cur.best;
  const fr = r.c.group !== "Fractured" && (x.base.src.startsWith("trade") || x.base.self) ? selfFracture(r.c.id) : null;
  const frNote = fr?.cur.best.complete
    ? `<div class="small">Fracture it yourself: <a href="#" data-goto="${esc(fr.c.id)}">${money(fr.cur.best.total)} expected</a>${x.base.c != null ? (x.base.self ? ` <span class="pos">– cheaper than buying${x.base.bought != null ? ` (${money(x.base.bought)})` : ""}, so the cost uses it</span>` : ' <span class="muted">– buying is cheaper</span>') : ""}</div>`
    : "";
  const rows = x.stages.map((s) => `
    <tr>
      <td>${esc(s.label)}${s.est ? ' <span class="badge est" title="Estimated chance">≈</span>' : ""}${s.computed ? ` <span class="badge data" title="${esc(s.computed)}">data</span>` : ""}${s.restart ? ' <span class="muted small">(miss = start over)</span>' : ""}
        <div class="small muted">${s.parts.map((p) => `${p.q}× ${esc(prettyItem(p.it))} = ${p.c == null ? "?" : money(p.c)}`).join(" · ")}</div></td>
      <td class="num">${money(s.cost)}</td>
      <td class="num">${chanceTxt(s.p)}</td>
      <td class="num">${s.tries < 1.05 ? "1" : s.tries.toFixed(1)}</td>
      <td class="num">${money(s.expected)}</td>
    </tr>`).join("");
  return `
  <div class="method${isBest ? " best" : ""}">
    <header><span>${esc(x.m.name)}${isBest ? ' <span class="muted small">– cheapest</span>' : ""}</span><span>${x.unsure ? `<span class="unsure">unsure</span> <span class="small muted">${esc(x.unsure)}</span>` : x.complete ? money(x.total) : "price missing"}</span></header>
    <table>
      <tr><th>Step</th><th class="num">Cost/attempt</th><th class="num">Chance</th><th class="num">Exp. attempts</th><th class="num">Exp. cost</th></tr>
      <tr><td>Base: ${esc(x.m.base?.note || "")} <span class="small muted">(${esc(x.base.src)}${x.base.listings != null ? `, ${x.base.listings} listed` : ""})</span>${frNote}</td>
        <td class="num">${money(x.base.c)}</td><td class="num">–</td><td class="num">1</td><td class="num">${money(x.base.c)}</td></tr>
      ${rows}
    </table>
  </div>`;
}

function salesCellHtml(t) {
  const s = t?.sales;
  if (!s) return "";
  if (s.perDay == null) return '<div class="small muted" title="Sales are estimated from listings that disappear between updates – needs a few hours of watching">measuring sales…</div>';
  if (!s.n) return `<div class="small warn" title="No listing vanished from the cheapest in ${s.days.toFixed(1)} days">no sales seen</div>`;
  const rate = s.perDay < 0.95 ? `~1 per ${Math.round(1 / s.perDay)} days sold` : `~${s.perDay < 10 ? s.perDay.toFixed(1) : Math.round(s.perDay)}/day sold`;
  const cls = s.perDay >= 2 ? "pos" : s.perDay >= 0.5 ? "" : "warn";
  return `<div class="small ${cls}" title="${s.n} estimated sales in ${s.days.toFixed(1)} days (listings that disappeared from the cheapest – an upper bound, delistings count too)">${rate}</div>`;
}

// Market depth: how long until your items sell at this price, assuming buyers take the cheapest
// listings first and the estimated sales rate holds.
function marketHtml(r) {
  const t = r.t, s = t?.sales;
  if (!t || !s) return "";
  if (s.perDay == null) return `<h3>Market</h3><p class="small muted">Watching this search since ${ago(t.entry.observedSince)} – sales rate and time-to-sell appear after a few hours.</p>`;
  const vals = t.vals || [];
  const price = r.cur.mix?.good ?? r.sellC;
  const ahead = price == null ? null : vals.filter((v) => v < price).length;
  const capped = price != null && ahead === vals.length && (t.entry.total ?? 0) > vals.length;
  const days = (k) => (s.perDay > 0 && ahead != null ? (ahead + k) / s.perDay : Infinity);
  const fmt = (d) => (!isFinite(d) ? "no sales seen" : d < 1 ? `~${Math.max(1, Math.round(d * 24))} h` : `~${d < 10 ? d.toFixed(1) : Math.round(d)} days`);
  return `<h3>Market</h3>
    <p>${s.n} estimated sales in the last ${s.days.toFixed(1)} days (~${s.perDay.toFixed(1)}/day)${s.median != null ? `, median sold price ${money(s.median)}` : ""}.
      ${ahead != null ? `${capped ? `${ahead}+` : ahead} listings are cheaper than ${money(price)}.` : ""}</p>
    ${ahead != null ? `<p>Time to sell at ${money(price)}: 1 item ${fmt(days(1))} · 5 items ${fmt(days(5))} · 10 items ${fmt(days(10))}.</p>` : ""}
    <p class="small muted">Estimated from vanished listings – an upper bound.</p>`;
}

function staleHtml(t) {
  if (t?.fresh == null || !t.fetched || SETTINGS.maxAge <= 0) return "";
  const old = t.fetched - t.fresh;
  if (!old) return "";
  return `<div class="small ${old / t.fetched >= 0.5 ? "warn" : "muted"}" title="${old} of the ${t.fetched} cheapest listings were listed ${SETTINGS.maxAge}+ days ago${t.usedFresh ? " and are left out of the price" : ""}">${old}/${t.fetched} old</div>`;
}

const ageTxt = (d) => (d == null ? "" : d < 1 ? `${Math.max(1, Math.round(d * 24))}h` : `${Math.round(d)}d`);

// The last try's error in plain words – the raw text can hold a whole trade fetch URL (owner, 21 Dec 2026).
// A 429 is GGG's rate limit, not a fault: the search is simply retried in a later run.
function tradeErrHtml(e) {
  const raw = String(e.error);
  const code = raw.match(/^\s*(\d{3})\b/)?.[1];
  const when = e.attemptedAt ? ` ${ageTxt(ageDays(e.attemptedAt))} ago` : "";
  const kept = e.updatedAt ? " Older prices shown." : " No price yet.";
  if (code === "429") return `<p class="small muted">Rate limited${when}; retried in a later run.${kept}</p>`;
  const short = raw.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 160);
  return `<p class="small neg">The last trade search${when} failed${short ? `: ${esc(short)}` : ""}.${kept}</p>`;
}

// What to have in the stash: the average amounts for one finished item. Goes backwards through the steps: a miss that
// starts over repeats every step before it. Adds up to the expected cost (evalMethod).
function shoppingList(x) {
  let entries = 1;
  const tries = [];
  for (let i = x.stages.length - 1; i >= 0; i--) {
    tries[i] = entries / x.stages[i].p;
    if (x.stages[i].restart) entries = tries[i];
  }
  const items = new Map();
  x.stages.forEach((s, i) => {
    for (const p of s.parts) { const it = items.get(p.it) || { q: 0, c: 0 }; it.q += p.q * tries[i]; it.c = p.c == null || it.c == null ? null : it.c + p.c * tries[i]; items.set(p.it, it); }
  });
  return { bases: entries, baseC: x.base.c == null ? null : x.base.c * entries, items: [...items].map(([it, v]) => ({ it, ...v })) };
}
const qtyTxt = (q) => (q >= 10 ? Math.round(q).toLocaleString("en-US") : Math.abs(q - Math.round(q)) < 0.05 ? String(Math.round(q)) : q.toFixed(1));
function shoppingHtml(r) {
  const x = r.cur.best;
  if (!x.stages.some((s) => s.parts.length)) return "";
  const l = shoppingList(x);
  const line = (q, name, c) => `<li><span><b>${q}×</b> ${esc(name)}</span><span class="muted">${c == null ? "?" : money(c)}</span></li>`;
  return `<h3>Shopping list</h3>
    <p class="small muted">Average for one finished item, cheapest method (${esc(x.m.name)}). Bad luck can need up to ${r.risk ? money(r.risk.p90) : "more"} (90% budget).</p>
    <ul class="shop">${line(qtyTxt(l.bases), x.m.base?.note || "Base", l.baseC)}${l.items.map((i) => line(qtyTxt(i.q), prettyItem(i.it).replace(/^cheapest:/, "cheapest "), i.c)).join("")}
    <li class="sum"><span>Expected cost</span><span>${x.complete ? money(x.total) : "–"}</span></li></ul>`;
}

function detailHtml(r) {
  const c = r.c;
  const e = r.t?.entry;
  const sample = e?.indexed?.length && e.indexed.length === r.t?.vals?.length
    ? `<p class="sample">Cheapest listings (age): ${r.t.vals.slice(0, 12).map((v, i) => {
        const d = ageDays(e.indexed[i]);
        const old = SETTINGS.maxAge > 0 && d > SETTINGS.maxAge;
        return `<span class="${old ? "stale" : ""}" title="listed ${esc(e.indexed[i] || "?")}">${money(v, false, true)} (${ageTxt(d)})</span>`;
      }).join(", ")}${SETTINGS.maxAge > 0 ? ` <span class="muted">– struck through: ${SETTINGS.maxAge}+ days old${r.t.usedFresh ? ", left out" : ""}</span>` : ""}</p>`
    : e?.sample?.length ? `<p class="sample">Cheapest listings: ${e.sample.map(esc).join(", ")}</p>` : "";
  const err = e?.error ? tradeErrHtml(e) : "";
  const usedBy = (c.usedBy || []).map((id) => BY_ID[id]).filter(Boolean);
  const usedHtml = usedBy.length
    ? `<h3>Used by</h3><ul class="used">${usedBy.map((u) => `<li><a href="#" data-goto="${esc(u.c.id)}">${esc(u.c.name)}</a> <span class="muted small">${u.profit != null ? `exp. profit ${money(u.profit, true)}` : ""}</span></li>`).join("")}</ul>`
    : "";
  const risk = r.risk;
  const riskHtml = risk ? `
    <h3>Risk (${SIMS.toLocaleString("en-US")} simulated runs)</h3>
    <div class="riskbar">
      <div><span class="muted small">Lucky (10%)</span><strong>${money(risk.p10)}</strong></div>
      <div><span class="muted small">Typical (median)</span><strong>${money(risk.p50)}</strong></div>
      <div><span class="muted small">Unlucky (90%)</span><strong>${money(risk.p90)}</strong></div>
      <div><span class="muted small">Loss risk</span><strong>${risk.loss == null ? "–" : pct(risk.loss)}</strong></div>
    </div>
` : "";
  const sellUrl = tradeUrl(tradeBody(c.id, "sell")), baseUrl = r.cur.best.base.url || ninjaBaseUrl(r.cur.best.m.base);
  // armour to fracture: the highest quality on the same base for a few chaos (not part of the cost)
  const plain = c.group === "Fractured" && /^(Body Armour|Helmet|Gloves|Boots|Shield)$/.test(c.category) && c.methods.find((m) => m.base?.ninjaBase)?.base;
  // five: about what one hit takes (Fractured + Hollow Fossil 1 in 4.5)
  const qInfo = plain && DATA.trade.quality?.bases?.[`${plain.ninjaBase.name}|${plain.ninjaBase.ilvl[0]}`];
  const qualityNote = plain ? `<h3>Base with extra quality</h3>
        <table class="qtab"><thead><tr><th>Pay up to</th><th>Best</th><th>At least 5 with</th></tr></thead><tbody>${(DATA.trade.quality?.steps || [20, 50, 100]).map((max) => {
    const st = qInfo?.steps?.find((x) => x.max === max), done = qInfo?.steps?.length && !st;
    const q = (st?.rows || []).map((x) => x[0]).sort((a, b) => b - a), v = (x) => (x ? `${x}%` : st ? "≤20%" : "–");
    return `<tr><td><a href="${esc(ninjaBaseUrl(plain, max))}" target="_blank" rel="noopener" title="The same base for at most ${max}c, highest quality first">${max}c ↗</a></td>${done ? `<td colspan="2" class="muted">no better</td>` : `<td><strong>${v(q[0])}</strong></td><td>${q.length && q.length < 5 ? `only ${q.length}` : v(q[4])}</td>`}</tr>`;
  }).join("")}</tbody></table>
        ${qInfo?.at ? `<p class="small muted">Updated ${ago(qInfo.at)}. Not part of the cost.</p>` : `<p class="small muted">Not searched yet – the links work.</p>`}` : "";
  const recent = r.t?.usedFresh ? ` listed in the last ${SETTINGS.maxAge} days` : "";
  const soldNote = r.sellSrc === "sold" ? `<p class="small">Using the median <strong>sold</strong> price (${r.t.sales.n} estimated sales); listed price ${money(c.group === "Fractured" || c.sellLow ? r.t.low : r.t.sell)}.</p>` : "";
  const sellNote = r.cur.mix ? `average: a good result ${money(r.cur.mix.good)} (${chanceTxt(r.cur.mix.p)}, estimate)${r.cur.mix.pm ? `, a decent one ${r.cur.mix.midKnown ? money(r.cur.mix.mid) : "not priced yet"} (${chanceTxt(r.cur.mix.pm)})` : ""}, otherwise the floor ${money(r.cur.mix.floor)}; good ones` : c.sellLow ? `2nd cheapest${recent}` : mainBase(e) ? `cheapest ${mainBase(e).type} (${mainBase(e).n} of ${e.types.length} listed)` : fracMin(c) ? (skipLow(r.t) ? `2nd cheapest, a lone new one at ${money(r.t.vals[0])} left out` : `cheapest${recent}`) : c.group === "Fractured" ? `2nd cheapest${recent}` : `${(r.t?.vals?.length ?? 0) >= 8 ? "lower quartile" : "2nd cheapest"} of the cheapest listings${recent}`;
  return `
  <tr class="detail"><td colspan="11">
    <div class="dact">
      ${baseUrl ? `<a class="dbtn main" href="${esc(baseUrl)}" target="_blank" rel="noopener">1. Buy the base ↗</a>` : ""}
      ${sellUrl ? `<a class="dbtn${baseUrl ? "" : " main"}" href="${esc(sellUrl)}" target="_blank" rel="noopener">${c.group === "Fractured" ? "Fractured ones for sale" : "Finished items for sale"} ↗</a>` : ""}
      <button type="button" class="dbtn" data-copylink="${esc(c.id)}">Copy link</button>
    </div>
    <div class="detail-grid detail">
      <div>
        ${needsOf(c)?.length ? `<h3>Minimum requirements</h3>${needsHtml(c)}` : ""}
        <h3>Steps</h3>
        <p>${esc(c.summary)}</p>
        <ol>${c.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
        ${qualityNote}
        ${c.source ? `<p class="small muted">Source: ${esc(c.source)}</p>` : ""}
        ${shoppingHtml(r)}
        <h3>Expected item</h3>
        ${itemHtml(c)}
        ${tierSwitchHtml(c)}
      </div>
      <div>
        ${riskHtml}
        <h3>Methods (expected cost)</h3>
        ${[r.cur.best, ...r.cur.methods.filter((x) => x !== r.cur.best)].map((x) => methodHtml(r, x)).join("")}
        <h3>Sell price</h3>
        ${c.sellNinjaAvg
          ? `<p>${money(r.sellC)} – average poe.ninja price of the ${c.sellNinjaAvg.length} possible results (each assumed equally likely). Updated ${ago(DATA.prices.updatedAt)}.</p>`
          : c.sellNinja
          ? `<p>${money(r.sellC)} – poe.ninja price of ${esc(c.sellNinja)}${SETTINGS.sellPct !== 100 ? `, at your ${SETTINGS.sellPct}%` : ""} (volume ${r.listings ?? "?"}). Updated ${ago(DATA.prices.updatedAt)}.</p>`
          : c.floor && r.sellC != null && !r.cur.mix
          ? `<p>${money(r.sellC)} – no good result priced yet, only the lower ones.</p>`
          : r.sellC == null && !(e?.total > 0)
          ? `<p class="muted">${e?.updatedAt ? `None listed on trade when last searched (${ago(e.updatedAt)}).` : e?.error ? "No price yet." : "Not searched yet – a later run fills it in."}</p>`
          : r.cur.unsure.sell
          ? `<p><span class="unsure">Unsure</span> – ${esc(r.cur.unsure.sell)}. Updated ${ago(e?.updatedAt)}.</p>`
          : `<p>${money(r.sellC)} – ${r.sellSrc === "sold" ? "median estimated sold price" : sellNote}${SETTINGS.sellPct !== 100 ? `, at your ${SETTINGS.sellPct}%` : ""}, ${r.listings ?? "?"} listed. Updated ${ago(e?.updatedAt)}.</p>`}
        ${soldNote}
        ${marketHtml(r)}
        ${sample}${err}
        <p class="small">Confidence: <strong>${r.conf.label}</strong> – ${esc(r.conf.reasons.join("; "))}.</p>
        ${usedHtml}
      </div>
    </div>
  </td></tr>`;
}

// ---------- pagination ----------

const pageSize = () => (PAGE_SIZES.includes(SETTINGS.ui?.pageSize) ? SETTINGS.ui.pageSize : 50);

function pagerHtml(total, pages, unit = "") {
  if (!total) return "";
  const size = pageSize(), p = state.page;
  const from = size ? (p - 1) * size + 1 : 1, to = size ? Math.min(total, p * size) : total;
  // page links: first, last, and two around the current page
  const nums = [...new Set([1, p - 2, p - 1, p, p + 1, p + 2, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  let links = "", prev = 0;
  for (const n of nums) {
    if (n - prev > 1) links += '<span class="muted">…</span>';
    links += `<button type="button" data-page="${n}"${n === p ? ' aria-current="page"' : ""}>${n}</button>`;
    prev = n;
  }
  return `<span class="muted">${from}–${to} of ${total}${unit}</span>
    ${pages > 1 ? `<button type="button" data-page="${p - 1}"${p <= 1 ? " disabled" : ""} aria-label="Previous page">‹</button>${links}<button type="button" data-page="${p + 1}"${p >= pages ? " disabled" : ""} aria-label="Next page">›</button>` : ""}
    <label>Per page <select data-pagesize>${PAGE_SIZES.map((n) => `<option value="${n}"${n === size ? " selected" : ""}>${n || "All"}</option>`).join("")}</select></label>`;
}

// Fractured tab as a tree: slot (Gloves, Body Armour…) → mod → base. A slot row shows the best profit
// in it; opened, one row per mod (the best base by the current sort), the other bases behind "N other bases".
const grouped = () => state.tab === "fractured" && $("groupmods").checked;
const groupKey = (c) => `${c.category}|${c.name.split(" – ").slice(1).join(" – ") || c.name}`;
function groupRows(sorted) {
  if (!grouped()) return sorted.map((r) => ({ lead: r, mates: [] }));
  const byKey = new Map(), out = [];
  for (const r of sorted) {
    const k = groupKey(r.c);
    if (byKey.has(k)) byKey.get(k).mates.push(r);
    else { const g = { key: k, lead: r, mates: [] }; byKey.set(k, g); out.push(g); }
  }
  return out;
}

function slotGroups(mods) {
  const bySlot = new Map(), out = [];
  for (const g of mods) {
    const k = g.lead.c.category;
    if (!bySlot.has(k)) { const s = { slot: k, mods: [] }; bySlot.set(k, s); out.push(s); }
    bySlot.get(k).mods.push(g);
  }
  return out;
}
function modGroupHtml(g, level) {
  const open = g.mates.length && state.openGroups.has(g.key);
  return rowHtml(g.lead, g.mates.length ? { key: g.key, n: g.mates.length, open } : null, level) + (open ? g.mates.map((m) => rowHtml(m, null, level + 1)).join("") : "");
}
function slotRowHtml(s) {
  const open = state.openSlots.has(s.slot);
  const bases = s.mods.flatMap((g) => [g.lead, ...g.mates]);
  const best = bases.filter((r) => r.profit != null).sort((x, y) => y.profit - x.profit)[0] || null;
  const winners = s.mods.filter((g) => [g.lead, ...g.mates].some((r) => r.profit > 0)).length;
  const modName = best ? best.c.name.split(" – ").slice(1).join(" – ").replace(/^fractured /, "") : "";
  const baseName = best ? best.c.name.split(" – ")[0] : "";
  return `
  <tr class="slotrow${open ? " open" : ""}" data-slot="${esc(s.slot)}">
    <td><button type="button" class="slottoggle" data-slot="${esc(s.slot)}" aria-expanded="${open}">${open ? "▾" : "▸"} ${esc(s.slot)}</button>
        <div class="cmeta">${s.mods.length} mod${s.mods.length > 1 ? "s" : ""}${bases.length > 1 ? ` · ${bases.length} bases` : ""}</div></td>
    <td class="num x">${best?.cur.best.complete ? money(best.cur.best.total) : ""}</td>
    <td class="x c-budget"></td>
    <td class="num x">${best ? money(best.sellC) : ""}</td>
    <td class="num ${best?.profit > 0 ? "pos" : best?.profit < 0 ? "neg" : ""}" title="Best expected profit in this slot">${best ? money(best.profit, true) : '<span class="muted">–</span>'}</td>
    <td class="num x c-margin ${best?.margin > 0 ? "pos" : best?.margin < 0 ? "neg" : ""}">${best ? pct(best.margin) : ""}</td>
    <td colspan="5" class="slotbest">${best ? `Best: <strong>${esc(modName)}</strong> on ${esc(baseName)}` : ""}<div class="small muted">${winners} of ${s.mods.length} mod${s.mods.length > 1 ? "s" : ""} with a profit</div></td>
  </tr>
  ${open ? s.mods.map((g) => modGroupHtml(g, 1)).join("") : ""}`;
}

// ---------- Chance tab: Orb of Chance + Omen of the Ancients on a white tablet (the owner's idea, 27 Dec 2026) ----------
// The omen guarantees a unique of the same item class, any that can drop, whatever the base (poe2wiki) – so the cheapest white tablet
// does. The odds per unique aren't published: the page shows the cost, the live prices and what the user's own tries gave
// (SETTINGS.chance: name → hits, this browser only).
function chanceData() {
  const t = P2 && DATA.prices.tablets, p = DATA.prices.prices;
  const orb = p["Orb of Chance"]?.c, omen = p["Omen of the Ancients"]?.c;
  const white = (t?.normal || []).filter((x) => x.v >= 50).sort((a, b) => a.c - b.c)[0]; // a few listings only = no real price
  if (!t?.unique?.length || !white || orb == null || omen == null) return null;
  return { list: [...t.unique].sort((a, b) => b.c - a.c), white, orb, omen, cost: orb + omen + white.c };
}
function renderChance() {
  const d = chanceData(), hits = SETTINGS.chance || {}, n = (x) => hits[x.n] || 0;
  const tries = d.list.reduce((a, x) => a + n(x), 0), got = d.list.reduce((a, x) => a + n(x) * x.c, 0);
  const listed = d.list.reduce((a, x) => a + x.v, 0), guess = d.list.reduce((a, x) => a + x.v * x.c, 0) / listed;
  const best = d.list[0], profit = got - tries * d.cost;
  const link = (q) => `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(DATA.prices.league)}?q=${encodeURIComponent(JSON.stringify({ query: { status: { option: "securable" }, stats: [{ type: "and", filters: [] }], ...q }, sort: { price: "asc" } }))}`;
  $("chance").innerHTML = `
    <h2>Unique tablets with Orb of Chance</h2>
    <p><strong>Cost per try: ${money(d.cost)}</strong> <span class="muted">= Orb of Chance ${money(d.orb)} + Omen of the Ancients ${money(d.omen)} + white ${esc(d.white.b)} ${money(d.white.c)}</span></p>
    <ol>
      <li>Buy <a href="${esc(link({ type: d.white.b, filters: { type_filters: { filters: { rarity: { option: "normal" } } } } }))}" target="_blank" rel="noopener">white ${esc(d.white.b)}s ↗</a>. With the omen any tablet can become any of these, so the cheapest will do.</li>
      <li>Right-click <strong>Omen of the Ancients</strong> so it is active – one per try. Without it the orb can destroy the tablet.</li>
      <li>Use the <strong>Orb of Chance</strong>: always a unique tablet, a random one.</li>
    </ol>
    <p><strong>Break-even: ${esc(best.n)} once in ${Math.floor(best.c / d.cost)} tries</strong> <span class="muted">– the odds aren't published. Guess from how many are listed: ${money(guess)} per try.</span></p>
    <div class="chancewrap"><table class="pricelist"><thead><tr><th>Unique</th><th class="num">Price</th><th class="num listed">Listed</th><th>My hits</th><th></th></tr></thead><tbody>
    ${d.list.map((x) => `<tr><td><strong>${esc(x.n)}</strong><div class="small muted">${esc(x.b)}</div></td>
      <td class="num ${x.c > d.cost ? "pos" : "neg"}">${money(x.c)}</td><td class="num listed">${x.v >= 10000 ? "10,000+" : x.v.toLocaleString("en-US")}</td>
      <td class="hits"><button type="button" class="settingsbtn" data-hit="-1" data-name="${esc(x.n)}" aria-label="One ${esc(x.n)} less"${n(x) ? "" : " disabled"}>−</button><span>${n(x)}</span><button type="button" class="settingsbtn" data-hit="1" data-name="${esc(x.n)}" aria-label="One more ${esc(x.n)}">+</button></td>
      <td><a href="${esc(link({ name: x.n, type: x.b }))}" target="_blank" rel="noopener">Trade ↗</a></td></tr>`).join("")}
    </tbody></table></div>
    <p>${tries ? `<strong>My tries: ${tries}</strong> · worth ${money(got / tries)} per try · total <span class="${profit >= 0 ? "pos" : "neg"}">${money(profit, true)}</span> at today's prices <button type="button" class="linkbtn" data-hit="0">Reset</button>` : '<span class="muted">Click + for each tablet you get: this shows your real average per try.</span>'}</p>`;
}

function render() {
  const chance = state.tab === "chance";
  $("chance").hidden = !chance;
  document.querySelector(".listbar").hidden = chance;
  for (const id of ["pagerTop", "pagerBottom"]) $(id).hidden = chance;
  if (chance) {
    for (const el of [$("tbl"), $("empty"), document.querySelector(".controls")]) el.hidden = true;
    renderChance();
    saveUi();
    return;
  }
  const sorted = sortRows(filterRows());
  const mods = groupRows(sorted);
  const all = grouped() ? slotGroups(mods) : mods;
  const size = pageSize();
  const pages = size ? Math.max(1, Math.ceil(all.length / size)) : 1;
  state.page = Math.min(Math.max(1, state.page), pages);
  const items = size ? all.slice((state.page - 1) * size, state.page * size) : all;
  $("rows").innerHTML = items.map((x) => (grouped() ? slotRowHtml(x) : modGroupHtml(x, 0))).join("");
  $("empty").hidden = all.length > 0;
  // no crafts at all (PoE 2 until they are added): say why, and show the live prices instead
  const none = !ROWS.length;
  $("tbl").hidden = none;
  document.querySelector(".controls").hidden = none;
  $("empty").innerHTML = none ? noCraftsHtml()
    : state.view === "saved" ? "Nothing saved yet – click the ☆ in front of a craft to find it here."
    : 'Nothing matches the filters. <button type="button" class="linkbtn" data-act="all">Show all</button>';
  $("pagerBottom").innerHTML = pagerHtml(all.length, pages, grouped() ? ` slots · ${mods.length} mods · ${sorted.length} bases` : "");
  $("pagerTop").innerHTML = pages > 1 ? $("pagerBottom").innerHTML : "";
  renderSummary(sorted.length);
  renderFilterChrome();
  document.querySelectorAll("th[data-sort]").forEach((th) => {
    if (th.dataset.sort === state.sort) th.setAttribute("aria-sort", state.asc ? "ascending" : "descending"); else th.removeAttribute("aria-sort");
    th.classList.toggle("sorted", th.dataset.sort === state.sort);
    th.classList.toggle("asc", th.dataset.sort === state.sort && state.asc);
  });
  saveUi();
}

const num = (x) => (x >= 100 ? Math.round(x).toLocaleString("en-US") : x >= 10 ? x.toFixed(1) : x >= 0.01 ? x.toFixed(2) : x.toPrecision(1));
function noCraftsHtml() {
  const p = DATA.prices;
  const cur = Object.entries(p.prices).filter(([, v]) => v.t === "Currency" && v.c > 0).sort((a, b) => b[1].c - a[1].c);
  const types = new Set(Object.values(p.prices).map((v) => v.t));
  return `<strong>No ${P2 ? "PoE 2 " : ""}crafts yet.</strong>
    ${P2 ? `They are added once PoE 2 1.0 (Conquerors of Wraeclast, 11 December) is out and its mod weights are published –
    usually 1–12 days after a patch. Until then this shows that the PoE 2 prices work: ${Object.keys(p.prices).length} prices
    from poe.ninja (${[...types].map(esc).join(", ")}) for <strong>${esc(p.league)}</strong>, refreshed with the PoE 1 prices.` : ""}
    <table class="pricelist"><thead><tr><th>Currency</th><th class="num">${P2 ? "Exalted" : "Chaos"}</th><th class="num">Divine</th><th class="num">Volume</th></tr></thead><tbody>
    ${cur.map(([n, v]) => `<tr><td>${esc(n)}</td><td class="num">${num(v.c)}</td><td class="num">${num(v.c / p.divine)}</td><td class="num">${v.v.toLocaleString("en-US")}</td></tr>`).join("")}
    </tbody></table>`;
}

function setTab(tab) {
  const was = minpKind();
  state.tab = tab;
  if (minpKind() !== was) loadMinp();
  state.page = 1;
  history.replaceState(null, "", (tab !== "crafts" ? `#${tab}` : location.pathname + location.search));
  MultiSelect.set($("category"), []);
  renderTabChrome();
  render();
}

function goTo(id) {
  const r = BY_ID[id];
  if (!r) return;
  const tab = tabOf(r.c);
  const before = state.before || { tab: state.tab, view: state.view, page: state.page, filters: allFilters() };
  state.before = before; // first: setTab renders, and that would save the cleared filters
  if (tab !== state.tab) setTab(tab);
  showAll();
  $("q").value = "";
  state.open.add(id);
  const inGroup = (g) => g.lead.c.id === id || g.mates.some((x) => x.c.id === id);
  if (grouped()) { state.openSlots.add(r.c.category); state.openGroups.add(groupKey(r.c)); }
  const size = pageSize();
  const mods = groupRows(sortRows(filterRows()));
  const idx = grouped() ? slotGroups(mods).findIndex((s) => s.mods.some(inGroup)) : mods.findIndex(inGroup);
  if (size && idx >= 0) state.page = Math.floor(idx / size) + 1;
  render();
  document.querySelector(`tr.craft[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "start" });
}
function goBack() {
  const b = state.before;
  state.before = null;
  if (b.tab !== state.tab) setTab(b.tab);
  setFilters(b.filters);
  state.view = b.view;
  state.page = b.page;
  render();
}
// a link to one craft: …/?game=poe2#craft=<id>
const craftLink = (id) => `${location.origin}${location.pathname}${P2 ? "?game=poe2" : ""}#craft=${encodeURIComponent(id)}`;

// ---------- start the price update (GitHub Action) from the page ----------

const REPO = "Jorzy/poe-craft-ev";
const WORKFLOW = "update.yml";
const TOKEN_KEY = "poe-craft-ev.github-token"; // kept apart from SETTINGS so "Reset to defaults" keeps it
const ghToken = () => localStorage.getItem(TOKEN_KEY) || "";
const workflowUrl = `https://github.com/${REPO}/actions/workflows/${WORKFLOW}`;
let runPoll = null, lastRunId = null, dispatchedAt = null, trackId = null;

function gh(pathname, opts = {}) {
  const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(opts.headers || {}) };
  if (ghToken()) headers.Authorization = `Bearer ${ghToken()}`;
  return fetch(`https://api.github.com/repos/${REPO}${pathname}`, { ...opts, headers });
}

function openTokenSettings() {
  renderSettings();
  loadAutoGames();
  $("settings").showModal();
  $("tokenHead").scrollIntoView({ block: "start" });
  $("setToken").focus();
}

async function refreshRunStatus() {
  clearTimeout(runPoll);
  let run;
  try {
    // After a click: wait for the run we dispatched to show up, then follow that run by id
    const url = trackId ? `/actions/runs/${trackId}`
      : dispatchedAt ? `/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=1`
      : `/actions/workflows/${WORKFLOW}/runs?per_page=1`;
    const r = await gh(url);
    if (!r.ok) throw new Error(r.status === 401 ? "GitHub token rejected" : `GitHub ${r.status}`);
    const j = await r.json();
    run = trackId ? j : j.workflow_runs?.[0];
  } catch (e) {
    $("runStatus").textContent = e.message;
    return;
  }
  if (dispatchedAt && !trackId) {
    if (!run || Date.parse(run.created_at) < dispatchedAt - 10_000) {
      if (Date.now() - dispatchedAt < 180_000) { $("runStatus").textContent = "Starting…"; runPoll = setTimeout(refreshRunStatus, 5000); return; }
      dispatchedAt = null; // gave up waiting – fall back to the latest run
    } else { trackId = run.id; lastRunId = run.id; }
  }
  if (!run) { $("runStatus").textContent = ""; return; }
  const active = run.status !== "completed";
  if (!active) { trackId = null; dispatchedAt = null; }
  const label = active ? (run.status === "queued" ? "queued" : "running") : run.conclusion === "success" ? "done" : run.conclusion;
  const cls = active ? "warn" : run.conclusion === "success" ? "pos" : "neg";
  $("runStatus").innerHTML = `Last update: <a href="${esc(run.html_url)}" target="_blank" rel="noopener" class="${cls}">${esc(label)}</a> · started ${ago(run.run_started_at || run.created_at)}`;
  setRunButtons(active);
  if (active) {
    lastRunId = run.id;
    // poll only with a token (60 unauthenticated API calls per hour is too few)
    if (ghToken()) runPoll = setTimeout(refreshRunStatus, 20_000);
    else $("runStatus").innerHTML += " – reload the page when it is done";
  } else if (lastRunId != null && run.conclusion === "success") {
    lastRunId = null;
    $("runStatus").innerHTML += ' · <span class="pos">new prices loaded</span>';
    try { await load(); applyTiers(); buildRows(); renderStatus(); renderTabChrome(); render(); } catch (e) { console.error(e); }
  } else {
    lastRunId = null;
  }
}

const GAME_LABEL = { poe1: "PoE 1", poe2: "PoE 2", both: "PoE 1 and PoE 2" };
const setRunButtons = (disabled) => document.querySelectorAll("button[data-run]").forEach((b) => (b.disabled = disabled));

async function startUpdate(games) {
  if (!ghToken()) {
    $("runStatus").innerHTML = `Needs a GitHub token – <a href="#" data-opentoken>add one in Settings</a> or <a href="${workflowUrl}" target="_blank" rel="noopener">run it on GitHub ↗</a>`;
    return;
  }
  setRunButtons(true);
  $("runStatus").textContent = `Starting ${GAME_LABEL[games]}…`;
  const r = await gh(`/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs: { games, trade_budget: String(SETTINGS.runBudget), scan_budget: String(Math.min(SETTINGS.runScan, SETTINGS.runBudget)) } }),
  }).catch((e) => ({ ok: false, status: e.message }));
  if (!r.ok) {
    setRunButtons(false);
    $("runStatus").innerHTML = r.status === 401 || r.status === 403 || r.status === 404
      ? `GitHub refused (${r.status}) – the token needs <em>Actions: Read and write</em> on ${REPO}. <a href="#" data-opentoken>Settings</a>`
      : `Could not start (${esc(String(r.status))}). <a href="${workflowUrl}" target="_blank" rel="noopener">Run it on GitHub ↗</a>`;
    return;
  }
  $("runStatus").textContent = `Started ${GAME_LABEL[games]} – about 15–20 min for ${SETTINGS.runBudget} trade searches${games === "both" ? " (shared by both games)" : ""}. New prices load here when it is done.`;
  dispatchedAt = Date.now(); trackId = null;
  runPoll = setTimeout(refreshRunStatus, 5000);
}

// Which game(s) the timed runs update: the AUTO_GAMES Actions variable on GitHub (read by update.yml).
// Needs a token with "Variables: Read and write"; without one the choice is shown but cannot be saved.
const AUTO_VAR = "AUTO_GAMES";
async function loadAutoGames() {
  const sel = $("setAutoGames");
  if (!ghToken()) { sel.disabled = true; $("autoState").innerHTML = '<span class="muted">needs a GitHub token (above)</span>'; return; }
  sel.disabled = false;
  try {
    const r = await gh(`/actions/variables/${AUTO_VAR}`);
    if (r.status === 404) { sel.value = "poe1"; $("autoState").innerHTML = '<span class="muted">default</span>'; return; }
    if (!r.ok) throw r;
    sel.value = (await r.json()).value || "poe1";
    $("autoState").textContent = "";
  } catch (r) {
    $("autoState").innerHTML = r?.status === 403 ? '<span class="neg">the token needs <em>Variables: Read and write</em></span>' : `<span class="neg">could not read it (${esc(String(r?.status ?? r))})</span>`;
  }
}
async function saveAutoGames(value) {
  $("autoState").textContent = "Saving…";
  const body = JSON.stringify({ name: AUTO_VAR, value });
  let r = await gh(`/actions/variables/${AUTO_VAR}`, { method: "PATCH", body }).catch((e) => ({ ok: false, status: e.message }));
  if (r.status === 404) r = await gh("/actions/variables", { method: "POST", body }).catch((e) => ({ ok: false, status: e.message }));
  $("autoState").innerHTML = r.ok ? `<span class="pos">saved – from the next timed run: ${esc(GAME_LABEL[value])}</span>`
    : r.status === 403 ? '<span class="neg">GitHub refused – the token needs <em>Variables: Read and write</em></span>'
    : `<span class="neg">could not save (${esc(String(r.status))})</span>`;
}

// ---------- settings dialog ----------

function leafItems() {
  const { recipes } = DATA.crafts;
  const items = new Set();
  const add = (it) => (recipes[it] ? recipes[it].forEach(([x]) => add(x)) : items.add(it));
  for (const c of DATA.crafts.crafts) for (const m of c.methods) for (const s of m.stages) for (const [it] of s.cost) add(it);
  return [...items].filter((n) => !n.startsWith("base:")).sort();
}

function renderSettings() {
  $("setFreeLife").checked = SETTINGS.freeLifeforce;
  $("setSellPct").value = SETTINGS.sellPct;
  $("setMaxAge").value = SETTINGS.maxAge;
  $("setUseSold").checked = SETTINGS.useSold;
  $("setRunBudget").value = SETTINGS.runBudget;
  $("setRunScan").value = SETTINGS.runScan;
  $("tokenState").innerHTML = ghToken() ? '<span class="pos">token saved</span>' : '<span class="muted">no token</span>';
  $("setToken").value = "";
  const q = $("setSearch").value.trim().toLowerCase();
  const live = DATA.prices.prices;
  $("setItems").innerHTML = leafItems().filter((n) => !q || n.toLowerCase().includes(q)).map((n) => {
    const ninja = live[n]?.c ?? DATA.crafts.fallbackPrices[n];
    const v = SETTINGS.overrides[n] ?? "";
    return `<tr><td>${esc(n)}</td><td class="num">${ninja == null ? "–" : `${ninja}${UNIT}`}</td>
      <td class="num"><input type="number" min="0" step="any" data-item="${esc(n)}" value="${esc(v)}" placeholder="—" aria-label="Your price for ${esc(n)}"></td></tr>`;
  }).join("");
}

function applySettings() {
  saveSettings();
  buildRows();
  renderStatus();
  render();
}

// PoE 1 / PoE 2 switch: each game is its own page load (own data, settings and unit)
function initGameSwitch() {
  document.querySelectorAll("#game button[data-game]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.game === GAME));
    b.addEventListener("click", () => {
      if (b.dataset.game === GAME) return;
      localStorage.setItem(GAME_KEY, b.dataset.game);
      const u = new URL(location.href);
      if (b.dataset.game === "poe2") u.searchParams.set("game", "poe2"); else u.searchParams.delete("game");
      u.hash = "";
      location.href = u.toString();
    });
  });
  // keep the address in step with what is shown, so a copied link opens the same game
  const u = new URL(location.href);
  if ((u.searchParams.get("game") || "poe1") !== GAME) {
    if (P2) u.searchParams.set("game", "poe2"); else u.searchParams.delete("game");
    history.replaceState(null, "", u.toString());
  }
  document.body.classList.toggle("poe2", P2);
  // PoE 2-only links, and the Scout opens on the same game
  document.getElementById("navTablets").hidden = !P2;
  document.getElementById("navScout").href = P2 ? "scout.html?game=poe2" : "scout.html";
  document.getElementById("navCrafts").href = P2 ? "./?game=poe2" : "./";
  const navAdvice = document.getElementById("navAdvice"); // missing in a cached older index.html
  if (navAdvice) navAdvice.href = P2 ? "advice.html?game=poe2" : "advice.html";
  document.title = P2 ? "PoE 2 Craft EV – what is worth crafting right now" : document.title;
  $("unit").querySelector('option[value="c"]').textContent = P2 ? "exalted" : "chaos";
  $("ownPricesHead").textContent = P2 ? "My own prices (exalted)" : "My own prices (chaos)";
  $("freeLifeWrap").hidden = P2;
}

function init() {
  SETTINGS.tiers ||= {};
  applyTiers();
  for (const id of MULTI) MultiSelect.enhance($(id));
  const linked = location.hash.match(/^#craft=(.+)$/)?.[1];
  restoreUi();
  buildRows();
  renderStatus();
  renderTabChrome();
  render();
  $("statusBox").open = !!SETTINGS.ui?.statusOpen;
  $("statusBox").addEventListener("toggle", () => { (SETTINGS.ui ||= {}).statusOpen = $("statusBox").open; saveSettings(); });
  // the table's header sticks just under the filter bar
  const bar = document.querySelector(".controls");
  const barHeight = () => document.documentElement.style.setProperty("--ctrl-h", `${bar.offsetHeight}px`);
  barHeight();
  new ResizeObserver(barHeight).observe(bar);
  if (linked) goTo(decodeURIComponent(linked));

  document.querySelectorAll(".tabs button[data-tab]").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  document.querySelectorAll(".controls input, .controls select").forEach((el) => { if (!el.closest(".ms-pop")) el.addEventListener("input", () => { state.page = 1; state.before = null; render(); }); });
  $("moreBtn").addEventListener("click", () => { (SETTINGS.ui ||= {}).more = !SETTINGS.ui.more; saveSettings(); renderFilterChrome(); });
  matchMedia("(max-width: 760px)").addEventListener("change", renderFilterChrome);
  $("views").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-view]");
    if (!b) return;
    state.view = state.view === b.dataset.view ? "" : b.dataset.view;
    state.page = 1; state.before = null;
    render();
    $("views").querySelector(`[data-view="${b.dataset.view}"]`)?.focus();
  });
  $("chance").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-hit]");
    if (!b) return;
    const by = Number(b.dataset.hit), name = b.dataset.name;
    if (!by) { if (!confirm("Remove all your hits?")) return; SETTINGS.chance = {}; }
    else SETTINGS.chance = { ...SETTINGS.chance, [name]: Math.max(0, (SETTINGS.chance?.[name] || 0) + by) };
    saveSettings();
    renderChance();
    if (by) $("chance").querySelector(`[data-hit="${b.dataset.hit}"][data-name="${CSS.escape(name)}"]`)?.focus();
  });
  document.querySelector("main").addEventListener("click", (ev) => {
    const act = ev.target.closest("button[data-act]")?.dataset.act;
    if (!act) return;
    if (act === "back") { goBack(); return; }
    if (act === "all") showAll(); else resetFilters();
    state.page = 1; state.before = null;
    render();
  });
  $("sortSel").addEventListener("change", (ev) => { state.sort = ev.target.value; state.asc = ["name", "cost", "loss"].includes(state.sort); state.page = 1; render(); });
  for (const id of ["pagerTop", "pagerBottom"]) {
    $(id).addEventListener("click", (ev) => {
      const b = ev.target.closest("button[data-page]");
      if (!b || b.disabled) return;
      state.page = Number(b.dataset.page);
      render();
      if (id === "pagerBottom") $("pagerTop").scrollIntoView({ block: "start" });
    });
    $(id).addEventListener("change", (ev) => {
      if (!ev.target.matches("select[data-pagesize]")) return;
      SETTINGS.ui.pageSize = Number(ev.target.value);
      state.page = 1;
      render();
    });
  }
  // a real button inside, so the sorting works from the keyboard
  document.querySelectorAll("th[data-sort]").forEach((th) => { const b = document.createElement("button"); b.type = "button"; b.className = "thsort"; b.append(...th.childNodes); th.append(b); });
  document.querySelectorAll("th[data-sort]").forEach((th) => th.addEventListener("click", () => {
    const k = th.dataset.sort;
    if (state.sort === k) state.asc = !state.asc;
    else { state.sort = k; state.asc = ["name", "cost", "budget", "loss"].includes(k); }
    state.page = 1;
    render();
  }));
  $("rows").addEventListener("click", (ev) => {
    const st = ev.target.closest("tr.slotrow");
    if (st && !ev.target.closest("a")) {
      const k = st.dataset.slot;
      if (state.openSlots.has(k)) state.openSlots.delete(k); else state.openSlots.add(k);
      render();
      return;
    }
    const star = ev.target.closest("button[data-star]");
    if (star) {
      const id = star.dataset.star, had = (SETTINGS.saved ||= []).includes(id);
      SETTINGS.saved = had ? SETTINGS.saved.filter((x) => x !== id) : [...SETTINGS.saved, id];
      saveSettings();
      render();
      return;
    }
    const cl = ev.target.closest("button[data-copylink]");
    if (cl) {
      const url = craftLink(cl.dataset.copylink);
      navigator.clipboard.writeText(url).then(() => { cl.textContent = "Copied ✓"; setTimeout(() => { cl.textContent = "Copy link"; }, 1500); }, () => prompt("Copy this link:", url));
      return;
    }
    const gt = ev.target.closest("button[data-group]");
    if (gt) {
      const k = gt.dataset.group;
      if (state.openGroups.has(k)) state.openGroups.delete(k); else state.openGroups.add(k);
      render();
      return;
    }
    const tb = ev.target.closest("button[data-tier]");
    if (tb) {
      if (tb.dataset.tier === "T2") SETTINGS.tiers[tb.dataset.tierkey] = "T2"; else delete SETTINGS.tiers[tb.dataset.tierkey];
      saveSettings();
      applyTiers();
      buildRows();
      render();
      return;
    }
    const go = ev.target.closest("a[data-goto]");
    if (go) { ev.preventDefault(); goTo(go.dataset.goto); return; }
    if (ev.target.closest("a")) return;
    const tr = ev.target.closest("tr.craft");
    if (!tr) return;
    const id = tr.dataset.id;
    state.open.has(id) ? state.open.delete(id) : state.open.add(id);
    render();
    $("rows").querySelector(`tr.craft[data-id="${CSS.escape(id)}"] .cbtn`)?.focus({ preventScroll: true });
  });

  $("openSettings").addEventListener("click", () => { renderSettings(); loadAutoGames(); $("settings").showModal(); });
  $("closeSettings").addEventListener("click", () => $("settings").close());
  $("setSearch").addEventListener("input", renderSettings);
  $("setFreeLife").addEventListener("change", (e) => { SETTINGS.freeLifeforce = e.target.checked; applySettings(); });
  $("setSellPct").addEventListener("change", (e) => { SETTINGS.sellPct = Math.max(1, Math.min(200, Number(e.target.value) || 100)); applySettings(); });
  $("setRunBudget").addEventListener("change", (e) => { SETTINGS.runBudget = Math.max(1, Math.min(60, Number(e.target.value) || 60)); saveSettings(); });
  $("setRunScan").addEventListener("change", (e) => { SETTINGS.runScan = Math.max(0, Math.min(60, Number(e.target.value) || 0)); saveSettings(); });
  $("setToken").addEventListener("change", (e) => {
    const t = e.target.value.trim();
    if (t) localStorage.setItem(TOKEN_KEY, t);
    renderSettings();
    loadAutoGames();
    refreshRunStatus();
  });
  $("clearToken").addEventListener("click", () => { localStorage.removeItem(TOKEN_KEY); renderSettings(); loadAutoGames(); refreshRunStatus(); });
  document.querySelectorAll("button[data-run]").forEach((b) => b.addEventListener("click", () => startUpdate(b.dataset.run)));
  $("setAutoGames").addEventListener("change", (e) => saveAutoGames(e.target.value));
  $("runStatus").addEventListener("click", (ev) => { if (ev.target.closest("[data-opentoken]")) { ev.preventDefault(); openTokenSettings(); } });
  refreshRunStatus();
  $("setUseSold").addEventListener("change", (e) => { SETTINGS.useSold = e.target.checked; applySettings(); });
  $("setMaxAge").addEventListener("change", (e) => { SETTINGS.maxAge = Math.max(0, Math.min(60, Number(e.target.value) || 0)); applySettings(); });
  $("setItems").addEventListener("change", (e) => {
    const n = e.target.dataset.item;
    if (!n) return;
    if (e.target.value === "") delete SETTINGS.overrides[n]; else SETTINGS.overrides[n] = Number(e.target.value);
    applySettings();
  });
  $("resetSettings").addEventListener("click", () => {
    SETTINGS = { ...DEFAULTS, overrides: {}, tiers: {}, saved: SETTINGS.saved || [], ui: SETTINGS.ui };
    applyTiers();
    renderSettings();
    applySettings();
  });
}

initGameSwitch();
load().then(init).catch((e) => {
  $("status").innerHTML = `<span class="bad">${esc(e.message)}</span>`;
  console.error(e);
});
