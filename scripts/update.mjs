// Fetches live prices from poe.ninja and sell prices from the official trade API,
// and writes site/data/prices.json + site/data/trade.json.
// Run by GitHub Actions every 30 minutes (Node 20+, no dependencies).
//
// Environment:
//   GAME            poe1 (default) or poe2. PoE 2 reads site/data/poe2/crafts.json and writes its files to
//                   site/data/poe2/; prices are in exalted orbs there (the small unit) instead of chaos.
//   LEAGUE          League name (e.g. "Covens"). Empty = current challenge league from poe.ninja.
//   TRADE_BUDGET    Max trade searches per run (default 48: 12 runs x 48 = 576, just under GGG's 600 per 6 h).
//   PREV_TRADE_URL  URL of the previous run's trade.json (to rotate which searches get refreshed).
//   PREV_HISTORY_URL URL of the previous run's history.json (daily snapshots for trend graphs).
//   TRADE_MAX_MINUTES  Stop trade searches after this many minutes (default 15).
//   FILL_BUDGET / FILL_MAX_MINUTES  Fill mode: while some searches have never run (new crafts, a new
//                   scan), one run does up to FILL_BUDGET searches (default 300) in FILL_MAX_MINUTES
//                   (default 65) – as fast as GGG's limits allow. FILL=0 turns it off.
//   SKIP_TRADE=1    Skip the trade API entirely (poe.ninja only).
//   FIRST_RUN=1     The site has never been published: a missing previous file (404) is fine. Otherwise a
//                   404 aborts the run like any other failure, so a glitch can't wipe the sales history.
//   KEEP_ONLY=1     This run skips this game: republish its previous prices/trade/history files unchanged
//                   (from PREV_PRICES_URL / PREV_TRADE_URL / PREV_HISTORY_URL). The Pages deploy replaces
//                   the whole site, so a game that is not updated must carry its files over.
//   SCAN_BUDGET     Of TRADE_BUDGET, at most this many go to fracture-scan searches (default 20).
//                   Which searches run first: scripts/priority.mjs
//                   (crafts that make a profit or nearly do are refreshed most often).
//   NIGHT=true      Night run: fetch all 20 cheapest listings per search while the fetch limit allows.
//   SHARED_CALLS    A file both games' runs share when they run side by side: GGG counts their calls together.
//   MAX_LISTING_AGE_DAYS  Listings older than this are ignored for prices when enough newer ones exist (default 5).

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { mkdirSync, rmdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buyPrice, roughProfits, heat, overdue, TARGET_HOURS, setTargetScale, targetScale } from "./priority.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GAME = process.env.GAME === "poe2" ? "poe2" : "poe1";
const P2 = GAME === "poe2";
const SITE_DATA = path.join(ROOT, "site", "data", ...(P2 ? ["poe2"] : []));
const UA = "poe-craft-ev/1.0 (static craft expected-value page; runs every 30 min)";
const NINJA = `https://poe.ninja/${GAME}/api`;
const TRADE = `https://www.pathofexile.com/api/${P2 ? "trade2" : "trade"}`;
const SEARCH = P2 ? "search/poe2" : "search"; // PoE 2: /api/trade2/search/poe2/{league}
// Every price is stored in the game's small unit: chaos in PoE 1, exalted orbs in PoE 2 (poe.ninja
// prices PoE 2 in divines, which is too coarse for currency).
const UNIT = P2 ? { name: "Exalted Orb", id: "exalted" } : { name: "Chaos Orb", id: "chaos" };
const TRADE_BUDGET = Number(process.env.TRADE_BUDGET || 48);
const TRADE_MAX_MINUTES = Number(process.env.TRADE_MAX_MINUTES || 15); // stop early so the page always gets published
// GGG: 5/10 s, 15/60 s, 30/300 s, 600/6 h per IP => one per 10 s, from search start. PoE 2's trade2 answers 429 after
// ~11 searches in 5 min although it advertises 30 (16–20 Dec 2026), so its runs space searches ~28 s apart
// (SEARCH_SPACING_MS from the workflow): under ~11 per 5 min they never trip it and a 25-minute run does ~50.
const SEARCH_SPACING_MS = Number(process.env.SEARCH_SPACING_MS || 10_500);
const FILL_BUDGET = Number(process.env.FILL_BUDGET || 300);
const FILL_MAX_MINUTES = Number(process.env.FILL_MAX_MINUTES || 65);
// Only instant-buyout listings count: "securable" on the trade API (the old "available" also matched
// in-person trades, which often never answer).
const TRADE_STATUS = "securable";
const FETCH_SPACING_MS = 6_200; // GGG fetch limit: 12/4 s, 16/12 s, 50/300 s, 1000/6 h per IP => one per 6 s
const ENOUGH_FRESH = 5; // fetch listings 11-20 only when fewer of the first 10 are recent
const FETCH_LISTINGS = 20; // cheapest listings fetched per search (2 fetch calls of 10)
const MAX_LISTING_AGE_DAYS = Number(process.env.MAX_LISTING_AGE_DAYS ?? 5);
const MIN_FRESH = 3; // need this many recent listings to price from recent ones only
const SCAN_BUDGET = Number(process.env.SCAN_BUDGET ?? 20);

const EXCHANGE_TYPES = P2
  ? ["Currency", "Essences", "Fragments", "Runes", "Ritual", "Abyss", "Breach", "Delirium", "SoulCores", "Idols", "Expedition", "Verisium", "UncutGems", "Forgemarks"] // Forgemarks: 1.0 league (Incurable Hide etc., owner 21 Dec 2026)
  : ["Currency", "Fragment", "Essence", "Fossil", "Resonator", "Omen", "DeliriumOrb", "Oil", "Scarab", "Tattoo", "Runegraft", "Artifact", "Ducat"];
const STASH_TYPES = P2 ? [] : ["Beast"];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const round = (x) => (x == null ? null : Math.round(x * 100) / 100);

// GET JSON. Network errors and 5xx answers are retried (a single dropped request should not fail
// the whole run); 4xx answers, including 429, are thrown at once so the caller can decide.
async function getJson(url, opts = {}, tries = 3) {
  for (let i = 1; ; i++) {
    let res;
    try {
      res = await fetch(url, { ...opts, headers: { "User-Agent": UA, Accept: "application/json", ...(opts.headers || {}) } });
      if (res.ok) return { json: await res.json(), headers: res.headers };
    } catch (e) {
      if (i >= tries) throw new Error(`${e.message} ${url}`);
      log(`  ${e.message} – retrying ${url}`);
      await sleep(5000 * i);
      continue;
    }
    if (res.status < 500 || i >= tries) {
      const err = new Error(`${res.status} ${url}`);
      err.status = res.status;
      err.retryAfter = Number(res.headers.get("retry-after") || 0);
      throw err;
    }
    log(`  ${res.status} – retrying ${url}`);
    await sleep(5000 * i);
  }
}

// ---------- poe.ninja ----------

async function resolveLeague() {
  const { json } = await getJson(`${NINJA}/data/index-state`);
  const leagues = json.economyLeagues || [];
  if (process.env.LEAGUE) {
    const l = leagues.find((x) => x.name.toLowerCase() === process.env.LEAGUE.toLowerCase());
    if (!l) throw new Error(`League ${process.env.LEAGUE} not found on poe.ninja`);
    return l;
  }
  // PoE 2 1.0 (11 Dec 2026) moves Early Access characters to their own "Early Access" leagues – never pick those
  const skip = /^(standard|hardcore)$|^hardcore |hc|early access/i;
  const l = leagues.find((x) => !skip.test(x.name) && !x.isPrivate);
  // PoE 2 between leagues (e.g. before 1.0 starts): price Standard so the page and the pipeline keep working
  if (!l && P2 && leagues.some((x) => x.name === "Standard")) {
    log("No PoE 2 challenge league on poe.ninja yet – using Standard until one starts");
    return leagues.find((x) => x.name === "Standard");
  }
  if (!l) throw new Error("No challenge league found on poe.ninja");
  return l;
}

async function ninjaPrices(league) {
  const prices = {}; // name -> { c: price in UNIT (chaos / exalted), v: volume/listings, t: type }
  let divine = null;
  for (const type of EXCHANGE_TYPES) {
    try {
      const { json } = await getJson(`${NINJA}/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${type}`);
      const names = Object.fromEntries((json.items || []).map((i) => [i.id, i.name]));
      // primaryValue is in core.primary (PoE 1: chaos, PoE 2: divine); rates = units per primary
      const core = json.core || {};
      const perPrimary = core.primary === UNIT.id ? 1 : core.rates?.[UNIT.id];
      if (!perPrimary) { if ((json.lines || []).length) log(`poe.ninja ${type}: no ${UNIT.id} rate – skipped`); continue; }
      for (const l of json.lines || []) {
        const name = names[l.id] || l.id;
        if (typeof l.primaryValue === "number") prices[name] = { c: round(l.primaryValue * perPrimary), v: Math.round(l.volumePrimaryValue || 0), t: type };
      }
      if (core.primary === "divine") divine = round(perPrimary);
      else if (core.rates?.divine) divine = round(perPrimary / core.rates.divine);
    } catch (e) {
      log(`poe.ninja ${type}: ${e.message}`);
      if (type === "Currency") throw new Error(`poe.ninja currency prices unavailable (${e.message}) – not publishing a half-priced page`);
    }
  }
  for (const type of STASH_TYPES) {
    try {
      const { json } = await getJson(`${NINJA}/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${type}`);
      for (const l of json.lines || []) {
        if (!prices[l.name] || (l.listingCount || 0) > (prices[l.name].v || 0)) prices[l.name] = { c: round(l.chaosValue), v: l.listingCount || l.count || 0, t: type };
      }
    } catch (e) {
      log(`poe.ninja ${type}: ${e.message}`);
    }
  }
  if (!divine && prices["Divine Orb"]) divine = prices["Divine Orb"].c;
  if (!divine) throw new Error("poe.ninja gave no divine rate – not publishing a page with chaos shown as divines");
  prices[UNIT.name] = { c: 1, v: prices[UNIT.name]?.v || 0, t: "Currency" };
  return { prices, divine };
}

// Base items (regular bases and cluster bases) – only those crafts.json uses.
async function ninjaBases(league, crafts) {
  const wantBases = new Map();
  const wantClusters = new Map();
  const wantUniques = new Map();
  for (const c of crafts) {
    for (const m of c.methods) {
      const b = m.base;
      if (b?.ninjaBase) wantBases.set(baseKey(b.ninjaBase), b.ninjaBase);
      if (b?.ninjaCluster) wantClusters.set(clusterKey(b.ninjaCluster), b.ninjaCluster);
      if (b?.ninjaUnique) wantUniques.set(uniqueKey(b.ninjaUnique), b.ninjaUnique);
      for (const st of m.stages) for (const [it] of st.cost) {
        if (!it.startsWith("base:")) continue;
        const [name, influence, range] = it.slice(5).split("|");
        wantBases.set(it, { name, influence, ilvl: range.split("-").map(Number) });
      }
    }
  }
  const bases = {};
  if (wantBases.size) {
    const { json } = await getJson(`${NINJA}/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=BaseType`);
    for (const [key, want] of wantBases) {
      const rows = json.lines.filter((l) => l.name === want.name && (l.variant || "") === (want.influence || "") &&
        l.levelRequired >= (want.ilvl?.[0] ?? 0) && l.levelRequired <= (want.ilvl?.[1] ?? 100));
      bases[key] = cheapestReliable(rows);
    }
  }
  if (wantClusters.size) {
    const { json } = await getJson(`${NINJA}/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=ClusterJewel`);
    for (const [key, want] of wantClusters) {
      const rows = json.lines.filter((l) => l.baseType === want.size + " Cluster Jewel" && l.name === want.enchant &&
        l.variant === `${want.passives} passives` && l.levelRequired >= want.ilvl[0] && l.levelRequired <= want.ilvl[1]);
      bases[key] = cheapestReliable(rows);
    }
  }
  // An uncorrupted unique (Vaal entries): poe.ninja's line for it – not Foulborn, not 5/6-linked
  if (wantUniques.size) {
    const lines = [];
    for (const type of ["UniqueArmour", "UniqueAccessory", "UniqueWeapon", "UniqueJewel"]) {
      try {
        lines.push(...(await getJson(`${NINJA}/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${type}`)).json.lines);
      } catch (e) { log(`poe.ninja ${type}: ${e.message}`); }
    }
    for (const [key, want] of wantUniques) {
      const l = lines.filter((x) => x.name === want.name && x.baseType === want.type && !x.mutatedModifiers?.length && !(x.links >= 5))
        .sort((a, b) => (a.links || 0) - (b.links || 0))[0];
      bases[key] = l ? { c: round(l.chaosValue), v: l.listingCount || l.count || 0 } : null;
    }
  }
  return bases;
}

// PoE 2 unique tablets and plain white tablets (the page's Chance tab, the owner's idea 27 Dec 2026). Prices in UNIT.
async function ninjaTablets(league) {
  const get = async (type) => {
    const { json } = await getJson(`${NINJA}/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${type}`);
    const per = json.core?.primary === UNIT.id ? 1 : json.core?.rates?.[UNIT.id];
    if (!per) throw new Error(`no ${UNIT.id} rate`);
    return (json.lines || []).filter((l) => typeof l.primaryValue === "number").map((l) => ({ n: l.name, b: l.baseType, variant: l.variant, c: round(l.primaryValue * per), v: l.listingCount || 0 }));
  };
  const unique = (await get("UniqueTablets")).map(({ variant, ...l }) => l);
  const normal = (await get("PrecursorTablets")).filter((l) => l.variant === "Normal").map(({ b, c, v }) => ({ b, c, v }));
  return { unique, normal };
}

// One search spec per tablet mod (site/data/poe2/tablets.json): magic tablets with all 10 uses left, so the price is the mod's own.
// Scan searches: same tablet type = one group. The tablet guide (site/tablets.html) shows only the mods that beat a white tablet.
async function tabletSpecs() {
  try {
    const { tablets } = JSON.parse(await readFile(path.join(SITE_DATA, "tablets.json"), "utf8"));
    return tablets.flatMap((t) => t.mods.filter((m) => m.stat && !m.off).map((m) => ({
      id: `p2-tab-${t.name.split(" ")[0].toLowerCase()}-${m.id}`, scan: true, methods: [],
      sell: { type: t.name, rarity: "magic", mods: [{ id: m.stat }, { id: "pseudo.pseudo_number_of_uses_remaining", min: 10 }] },
    })));
  } catch (e) { log(`tablets.json: ${e.message}`); return []; }
}

// PoE 1: fractured abyssal sockets on any base of a slot – shows which base types are listed (seenBases), so the right ones
// get rows of their own (1 Jan 2027, the owner: "more on fractures, especially abyssal socket"). Not shown on the page.
const abyssClasses = () => [["helmet", "armour.helmet"], ["gloves", "armour.gloves"], ["boots", "armour.boots"], ["body", "armour.chest"]].map(([k, category]) => ({
  id: `x-class-${k}-abyss`, scan: true, methods: [], sell: { category, mods: [{ kind: "fractured", text: "Has # Abyssal Sockets", min: 1 }] },
}));

// PoE 1: the highest quality to be had on each armour base to fracture, for at most 20, 50 and 100 chaos (the owner, 1 Jan 2027:
// "the base with the highest quality before it starts to cost too much" – 23% on one base, 28% on another for the same 20c).
// One search per price step, base and day, sorted by quality (100c alone would only show the 30% ones); all mods on a base share them. Stored in trade.json as "quality", outside the
// entries: no sales, no history. Abyssal bases first, gloves before the rest (they sell best). The page builds the same search as a link (ninjaBaseUrl in site/app.js).
const QUALITY_STEPS = [20, 50, 100], QUALITY_TOP = 30, QUALITY_HOURS = 22, QUALITY_PER_RUN = 6; // 30% is the highest a base drops with; bases per run
const ARMOUR = new Set(["Body Armour", "Helmet", "Gloves", "Boots", "Shield"]);
function qualityBases(crafts) {
  const out = new Map();
  for (const c of crafts) {
    const b = c.group === "Fractured" && ARMOUR.has(c.category) && c.methods.find((m) => m.base?.ninjaBase)?.base.ninjaBase;
    if (!b) continue;
    const key = `${b.name}|${b.ilvl[0]}`, x = out.get(key) || { key, name: b.name, ilvl: b.ilvl[0], abyss: false, gloves: c.category === "Gloves" };
    x.abyss ||= /abyss/.test(c.id);
    out.set(key, x);
  }
  return [...out.values()];
}
export function qualityBody({ name, ilvl }, maxC) {
  const body = buildQuery({ type: name, ilvl: [ilvl], quality: 21, priceMax: maxC, fractured: false, mirrored: false, noInfluence: true });
  return { ...body, sort: { quality: "desc" } };
}
// "+28%" on a listing's Quality property → 28
const itemQuality = (item) => Number((String((item?.properties || []).find((p) => /^Quality\b/.test(p.name || ""))?.values?.[0]?.[0] ?? "").match(/\d+/) || [0])[0]);
async function searchQuality(league, b, maxC, curMap) {
  const s = await tradeSearchRaw(league, qualityBody(b, maxC));
  const list = [], plain = (l) => l?.item && !Object.values(l.item.influences || {}).some(Boolean);
  for (let i = 0; i < Math.min(20, s.result?.length || 0) && list.length < 5; i += 10) list.push(...(await fetchIds(s.result.slice(i, i + 10), s.id, true)).filter(plain));
  // [quality, chaos], in the order GGG gave them
  const rows = list.map((l) => [itemQuality(l?.item), l?.listing?.price?.amount * curMap[l?.listing?.price?.currency]]).filter(([q, c]) => q > 0 && c > 0).map(([q, c]) => [q, round(c)]);
  return { max: maxC, total: s.total ?? rows.length, rows };
}

function cheapestReliable(rows) {
  if (!rows.length) return null;
  const ok = rows.filter((r) => (r.listingCount || r.count || 0) >= 5);
  const pool = ok.length ? ok : rows;
  const best = pool.reduce((a, b) => (a.chaosValue <= b.chaosValue ? a : b));
  return { c: round(best.chaosValue), v: best.listingCount || best.count || 0, ilvl: best.levelRequired };
}

export const baseKey = (b) => `base:${b.name}|${b.influence || ""}|${(b.ilvl || [0, 100]).join("-")}`;
export const clusterKey = (b) => `cluster:${b.size}|${b.enchant}|${b.passives}|${b.ilvl.join("-")}`;
export const uniqueKey = (b) => `unique:${b.name}|${b.type}`;

// ---------- trade ----------

let STATS = null;
let STATS_SOURCE = null; // "live" or "saved"
const USED_STATS = {}; // every "kind::text" → id a spec looked up (build-crafts --check saves them)
// Local weapon stats whose trade text is the same as the global stat's (trade marks only some as "(Local)"):
// a spec asks for them with " (Local)" added. PoE 2 weapon crit chance is stat_2375316951 – the first stat with
// that text is the global one, so the fracture scan searched the wrong mod until 20 Dec 2026 (PoE 1's trade
// calls them "Global Critical Strike Chance" and "Critical Strike Chance").
const LOCAL_ALIASES = new Set(["stat_2375316951"]);
export function setStats(json) {
  STATS = {};
  for (const g of json.result) {
    for (const e of g.entries) {
      const k = `${g.id}::${e.text}`;
      if (!STATS[k]) STATS[k] = e.id;
      if (LOCAL_ALIASES.has(e.id.split(".").pop()) && !/\(Local\)$/.test(e.text)) STATS[`${k} (Local)`] = e.id;
    }
  }
}
export const usedStats = () => Object.fromEntries(Object.entries(USED_STATS).sort(([a], [b]) => a.localeCompare(b)));
// The stat ids the specs use, saved by `build-crafts --check <stats.json>`: used when trade's stat list
// can't be fetched (12 Dec 2026: the PoE 2 run got no stat list, so no PoE 2 search could be built).
const SAVED_STATS = path.join(ROOT, "data", ...(P2 ? ["poe2"] : []), "trade-stat-ids.json");
async function loadStats() {
  if (STATS) return;
  try {
    const json = (await getJson(`${TRADE}/data/stats`)).json;
    setStats(json);
    STATS_SOURCE = "live";
    // publish the whole list (site/data/[poe2/]trade-stats.json) so the stat texts can be checked offline with
    // `build-crafts --check` – never fetch trade's API from the owner's machine (it shares his rate limit)
    try { await writeFile(path.join(SITE_DATA, "trade-stats.json"), JSON.stringify(json)); } catch (err) { log(`trade-stats.json not written: ${err.message}`); }
  } catch (e) {
    let saved = null;
    try { saved = JSON.parse(await readFile(SAVED_STATS, "utf8")); } catch { /* none */ }
    if (!saved) throw e;
    log(`Trade stat list unavailable (${e.message}) – using the ${Object.keys(saved).length} saved stat ids`);
    STATS = saved;
    STATS_SOURCE = "saved";
  }
}

function statId(kind, text) {
  const id = STATS[`${kind}::${text}`];
  if (!id) throw new Error(`Unknown ${kind} mod: "${text}"`);
  USED_STATS[`${kind}::${text}`] = id;
  return id;
}

function clusterEnchantId(enchant) {
  // poe.ninja writes two-line enchants as "A, B"; trade as "Added ...: A\nAdded ...: B"
  const want = "Added Small Passive Skills grant: " + enchant.split(", ").join("\nAdded Small Passive Skills grant: ");
  const id = STATS[`enchant::${want}`];
  if (!id) throw new Error(`Unknown cluster enchant: "${enchant}"`);
  USED_STATS[`enchant::${want}`] = id;
  return id;
}

// Builds a trade query from a short spec in crafts.json.
const NO_INFLUENCE = { type: "and", filters: [{ id: "pseudo.pseudo_has_influence_count", value: { max: 0 } }] };
// The same search as it was written before 2 Jan 2027, so its entry (price, listings) is found again under its old key
const SIX_NOTS = { type: "not", filters: ["shaper", "elder", "crusader", "redeemer", "hunter", "warlord"].map((x) => ({ id: `pseudo.pseudo_has_${x}_influence` })) };
const beforeInfluenceCount = (body) => ({ ...body, query: { ...body.query, stats: body.query.stats.map((g) => (g === NO_INFLUENCE ? SIX_NOTS : g)) } });
export function buildQuery(spec) {
  const and = [];
  const stats = [{ type: "and", filters: and }];
  for (const m of spec.mods || []) {
    const id = m.id || statId(m.kind || "explicit", m.text);
    const value = {};
    if (m.min != null) value.min = m.min;
    if (m.max != null) value.max = m.max;
    and.push(Object.keys(value).length ? { id, value } : { id });
  }
  // at most this many explicit mods (prefixes + suffixes, fractured included) – fractured bases, not finished items
  if (spec.maxMods != null) and.push({ id: "pseudo.pseudo_number_of_affix_mods", value: { max: spec.maxMods } });
  if (spec.anyOf?.length) {
    const filters = spec.anyOf.map((m) => {
      const id = m.id || statId(m.kind || "explicit", m.text);
      return m.min != null ? { id, value: { min: m.min } } : { id };
    });
    stats.push({ type: "count", value: { min: spec.anyOfMin || 1 }, filters });
  }
  for (const m of spec.anyKind || []) {
    const value = {};
    if (m.min != null) value.min = m.min;
    if (m.max != null) value.max = m.max;
    const v = Object.keys(value).length ? { value } : {};
    stats.push({ type: "count", value: { min: 1 }, filters: [{ id: statId("explicit", m.text), ...v }, { id: statId("fractured", m.text), ...v }] });
  }
  // counts: [{ min, mods: [{ text, min, kinds? }] }] – at least `min` of the mods, each as any of its kinds
  // (default explicit, fractured or desecrated: a finished item's mods can be any of the three)
  for (const g of spec.counts || []) {
    const filters = g.mods.flatMap((m) => {
      const kinds = m.kinds || ["explicit", "fractured", "desecrated"];
      const v = m.min != null || m.max != null ? { value: { ...(m.min != null ? { min: m.min } : {}), ...(m.max != null ? { max: m.max } : {}) } } : {};
      const found = kinds.filter((k) => STATS[`${k}::${m.text}`]);
      if (!found.length) statId(kinds[0], m.text); // throws "Unknown … mod"
      return found.map((k) => ({ id: statId(k, m.text), ...v }));
    });
    stats.push({ type: "count", value: { min: g.min ?? 1 }, filters });
  }
  if (spec.notMods?.length) stats.push({ type: "not", filters: spec.notMods.map((id) => ({ id })) });
  for (const n of spec.notables || []) and.push({ id: statId("explicit", `1 Added Passive Skill is ${n}`) });
  if (spec.enchant) and.push({ id: clusterEnchantId(spec.enchant) });
  if (spec.passives) and.push({ id: statId("enchant", "Adds # Passive Skills"), value: { min: spec.passives[0], max: spec.passives[1] } });

  const misc = { corrupted: { option: String(!!spec.corrupted) } };
  if (spec.ilvl) misc.ilvl = { min: spec.ilvl[0], ...(spec.ilvl[1] ? { max: spec.ilvl[1] } : {}) };
  if (spec.quality) misc.quality = { min: spec.quality };
  // Skill gems: [min, max] gem level and support sockets (PoE 2 trade2 misc filters gem_level / gem_sockets)
  if (spec.gemLevel) misc.gem_level = { min: spec.gemLevel[0], ...(spec.gemLevel[1] ? { max: spec.gemLevel[1] } : {}) };
  if (spec.gemSockets) misc.gem_sockets = { min: spec.gemSockets[0], ...(spec.gemSockets[1] ? { max: spec.gemSockets[1] } : {}) };
  // Influence is a pseudo stat on the trade API ("Has Shaper Influence"); there is no misc filter for it
  for (const inf of spec.influences || []) and.push({ id: `pseudo.pseudo_has_${inf}_influence` });
  if (spec.fractured === true) misc.fractured_item = { option: "true" };
  if (spec.fractured === false) misc.fractured_item = { option: "false" };
  if (spec.mirrored === false) misc.mirrored = { option: "false" };
  if (spec.mutated != null) misc.mutated = { option: String(!!spec.mutated) }; // Foulborn uniques
  // noInfluence: none of the influences except those the spec asks for. None at all is one filter, "Has # Influences" at most 0
  // (the owner's tip, 2 Jan 2027): the six "not" filters used before were over GGG's filter limit and cut from every search.
  if (spec.noInfluence && !spec.influences?.length) stats.push(NO_INFLUENCE);
  else if (spec.noInfluence) {
    const others = ["shaper", "elder", "crusader", "redeemer", "hunter", "warlord"].filter((x) => !(spec.influences || []).includes(x));
    stats.push({ type: "not", filters: others.map((x) => ({ id: `pseudo.pseudo_has_${x}_influence` })) });
  }

  const query = { status: { option: TRADE_STATUS }, stats, filters: { misc_filters: { filters: misc } } };
  // PoE 2 has one "equipment_filters" group where PoE 1 has weapon and armour filters
  if (spec.pdps) query.filters[P2 ? "equipment_filters" : "weapon_filters"] = { filters: { pdps: { min: spec.pdps } } };
  // total defences of the item (base, local mods, maximum quality)
  const def = Object.fromEntries(["ar", "ev", "es"].filter((k) => spec[k]).map((k) => [k, { min: spec[k] }]));
  if (Object.keys(def).length) { const g = P2 ? "equipment_filters" : "armour_filters"; query.filters[g] = { filters: { ...query.filters[g]?.filters, ...def } }; }
  // PoE 2: at least this many augment sockets (exceptional bases have one more than usual), filled or not
  if (spec.runeSockets) query.filters.equipment_filters = { filters: { ...query.filters.equipment_filters?.filters, rune_sockets: { min: spec.runeSockets } } };
  if (spec.maxLinks != null) query.filters.socket_filters = { filters: { links: { max: spec.maxLinks } } };
  if (spec.priceMin != null || spec.priceMax != null) { // chaos equivalent
    query.filters.trade_filters = { filters: { price: { ...(spec.priceMin != null ? { min: spec.priceMin } : {}), ...(spec.priceMax != null ? { max: spec.priceMax } : {}) } } };
  }
  if (spec.type) query.type = spec.type;
  if (spec.name) query.name = spec.name; // a unique's name (with its base type in `type`)
  // rarity "any": no rarity filter (skill gems have none)
  const typeFilters = spec.rarity === "any" ? {} : { rarity: { option: spec.rarity || "nonunique" } };
  if (spec.category) typeFilters.category = { option: spec.category };
  query.filters.type_filters = { filters: typeFilters };
  return { query, sort: { price: "asc" } };
}

export const queryKey = (q) => createHash("sha1").update(JSON.stringify(q)).digest("hex").slice(0, 12);

async function tradeCurrencyMap(chaosOf) {
  const { json } = await getJson(`${TRADE}/data/static`);
  const map = { [UNIT.id]: 1 };
  for (const g of json.result) {
    for (const e of g.entries) {
      const v = chaosOf(e.text);
      if (v != null) map[e.id] = v;
    }
  }
  return map;
}

// Price from listings sorted cheapest first. Old listings (indexed more than maxAgeDays ago) have
// usually not sold at that price, so when at least MIN_FRESH recent listings exist only those count.
// Sell price: what a seller can expect, so a low listed price rather than the median. With few
// listings the median is set by a couple of hopeful asks (7 listed from 3 to 300 div gave a "sell price"
// of 220 div). 8+ listings: the lower quartile; fewer: the 2nd cheapest (the cheapest is often a fixer).
// "low": 2nd cheapest – the search also matches finished items on that base. Bases to buy ignore the age: buyPrice in priority.mjs.
// The page repeats this logic (site/app.js, listingStats) so the age limit can be changed there.
export const sellFrom = (v) => (v.length >= 8 ? v[Math.floor(v.length / 4)] : v.length >= 3 ? v[1] : v[0]);
export function listingStats(vals, indexed, maxAgeDays = MAX_LISTING_AGE_DAYS, now = Date.now()) {
  if (!vals.length) return { chaos: null, low: null, fresh: 0, usedFresh: false };
  const hasAge = maxAgeDays > 0 && indexed?.length === vals.length;
  const fresh = hasAge ? vals.filter((_, i) => indexed[i] && (now - Date.parse(indexed[i])) / 864e5 <= maxAgeDays) : vals;
  // PoE 1 (1 Jan 2027, few players left): an old listing with instant buyout is what a new item has to undercut, so all count
  const usedFresh = P2 && hasAge && fresh.length >= MIN_FRESH;
  const v = usedFresh ? fresh : vals;
  return { chaos: round(sellFrom(v)), low: round(v.length >= 3 ? v[1] : v[0]), fresh: fresh.length, usedFresh };
}

function priceFromListings(listings, curMap) {
  const rows = listings
    .map((l) => ({ p: l?.listing?.price, t: l?.listing?.indexed || null, b: l?.item?.baseType || l?.item?.typeLine || "?", n: ["explicit", "fractured", "crafted", "desecrated"].reduce((a, k) => a + (l?.item?.[`${k}Mods`]?.length || 0), 0), id: (l?.item?.id || l?.id || "").slice(0, 16), q: itemQuality(l?.item) }))
    .filter(({ p }) => p && p.amount > 0 && curMap[p.currency] != null)
    .map(({ p, t, b, n, id, q }) => ({ c: p.amount * curMap[p.currency], t, b, n, id, q, amount: p.amount, cur: p.currency }))
    .sort((a, b) => a.c - b.c);
  const vals = rows.map((r) => round(r.c));
  const indexed = rows.map((r) => r.t);
  const st = listingStats(vals, indexed);
  // items: the listed items we saw (short item id, price, and in PoE 1 the quality – does a fractured base with extra quality sell for more?) – the next run compares them to spot sales
  return { chaos: st.chaos, low: st.low, vals, indexed, fresh: st.fresh, usedFresh: st.usedFresh, items: rows.map((r) => [r.id, round(r.c), r.amount, r.cur, ...(P2 ? [] : [r.q])]), types: rows.map((r) => r.b), lines: rows.map((r) => r.n) }; // lines: mod lines per listing (a hybrid mod has two)
}

// Sales are not public, so they are estimated: an item that was among the cheapest listings last time
// and is gone now – while it would still be inside the window we fetched (strictly cheaper than the
// dearest listing we got, or we saw every listing) – was most likely bought. A reprice keeps the item id, so it
// does not count. Delisted items do count, so this is an upper bound on sales.
// PoE 1 is slow late in its league (1 Jan 2027: the 20 cheapest listings were 17 days old at the median): two weeks there.
const SALES_DAYS = P2 ? 7 : 14;
// Longer than this since the last look (PoE 1 stood still 21 Dec – 1 Jan): what vanished can't be dated, so the watching starts over.
const SALES_GAP_H = 72;
// Items carry their listed amount and currency, so the previous window is re-valued at today's rates
// before comparing (an item listed in divines must not look "inside the window" just because the
// divine rate moved).
export const detectSales = (...a) => soldItems(...a).map(([c]) => c);
// [chaos, quality] of each item sold; no quality when it wasn't stored
function soldItems(prevItems, curItems, total, curMap = null) {
  if (!prevItems?.length || !curItems) return [];
  const now = new Set(curItems.map(([id]) => id));
  const sawAll = total != null && total <= curItems.length;
  const maxC = curItems.length ? curItems[curItems.length - 1][1] : 0;
  const value = ([, c, amount, cur]) => (curMap && amount != null && curMap[cur] != null ? amount * curMap[cur] : c);
  prevItems = prevItems.map((x) => [x[0], value(x), x[4]]);
  // strictly cheaper: an item at the window's edge may just have been pushed out by a new, cheaper listing
  return prevItems.filter(([id, c]) => id && !now.has(id) && (sawAll || c < maxC)).map(([, c, q]) => (q == null ? [c] : [c, q]));
}

// Latest rate-limit headers per endpoint ("search", "fetch"): "max:period:penalty,..." and "used:period:penalty,..."
const RATE = { search: { limits: "", state: "" }, fetch: { limits: "", state: "" } };
function noteRate(kind, headers) {
  RATE[kind].limits = headers.get("x-rate-limit-ip") || RATE[kind].limits;
  RATE[kind].state = headers.get("x-rate-limit-ip-state") || RATE[kind].state;
  RATE[kind].rules = headers.get("x-rate-limit-rules") || RATE[kind].rules;
}
// When this run made each call, per endpoint: tells exactly when a window frees a slot
const CALLS = { search: [], fetch: [] };
// ms to wait before the next call so no window overflows; Infinity = the long (6 h) window is nearly used up.
// A window with one slot left waits until our oldest call in it drops out (15 Dec 2026: the old guess of
// period/max seconds was shorter than our own spacing, so it never waited, and every PoE 2 run hit a 429
// after ~11 searches). GGG's count can be higher than ours (other users of the runner's IP): then it waits
// a full slot's time instead.
function rateWait(kind) {
  const lim = RATE[kind].limits.split(",").filter(Boolean).map((x) => x.split(":").map(Number));
  const st = RATE[kind].state.split(",").filter(Boolean).map((x) => x.split(":").map(Number));
  const now = Date.now();
  let wait = 0;
  for (const [max, period] of lim) {
    const mine = CALLS[kind].filter((t) => t <= now && now - t < period * 1000);
    const used = Math.max(st.find(([, p]) => p === period)?.[0] ?? 0, mine.length);
    if (used < max - 1) continue;
    if (period >= 3600) return Infinity;
    // the call that must leave the window before the next one fits
    const k = used - (max - 2) - 1;
    const t = k >= 0 && k < mine.length && mine.length === used ? mine[k] + period * 1000 - now : (period / max) * 1000;
    wait = Math.max(wait, Math.ceil(t) + 1500);
  }
  return wait;
}
// One call per window share: no faster than the strictest window allows on average (30/300 s = 10 s)
function rateSpacing(kind, floor) {
  const lim = RATE[kind].limits.split(",").filter(Boolean).map((x) => x.split(":").map(Number));
  return Math.max(floor, ...lim.filter(([, p]) => p < 3600).map(([max, p]) => Math.ceil((p / max) * 1000) + 300));
}

// GGG counts both games' calls together per IP (1 Jan 2027: 16 PoE 1 + 15 PoE 2 searches at the same time, both answered 429 with
// state 31:300 and a 30-minute block). Runs side by side share one list of call times (SHARED_CALLS, a file): each call books the
// next free slot, so together they stay inside the limit. trade2 has a stricter limit of its own on top (~12 searches).
const SHARED = process.env.SHARED_CALLS || null;
const last = { search: 0, fetch: 0 };
async function takeSlot(kind, spacing) {
  if (!SHARED) {
    await sleep(Math.max(0, last[kind] + spacing - Date.now()));
    last[kind] = Date.now();
    CALLS[kind].push(last[kind]);
    return;
  }
  const at = await withShared((s) => {
    const now = Date.now();
    if (s.blockedUntil > now) { const e = new Error("429 rate limited (the other game's run)"); e.status = 429; e.retryAfter = Math.ceil((s.blockedUntil - now) / 1000); throw e; }
    const t = Math.max(now, (s[kind].at(-1) ?? 0) + spacing);
    s[kind].push(t);
    return t;
  });
  await sleep(Math.max(0, at - Date.now()));
}
// Reads, changes and writes the shared file under a lock (a folder: creating one is atomic)
async function withShared(fn) {
  const lock = `${SHARED}.lock`;
  for (let i = 0; i < 500; i++) { try { mkdirSync(lock); break; } catch { await sleep(20); } } // ~10 s: the other run died holding it
  try {
    let s = { search: [], fetch: [], blockedUntil: 0 };
    try { s = JSON.parse(readFileSync(SHARED, "utf8")); } catch {}
    const r = fn(s);
    writeFileSync(SHARED, JSON.stringify(s));
    CALLS.search = s.search; CALLS.fetch = s.fetch;
    return r;
  } finally { try { rmdirSync(lock); } catch {} }
}

// One trade search (spaced SEARCH_SPACING_MS from the last one). Returns the raw answer.
async function tradeSearchRaw(league, body) {
  const w = rateWait("search");
  if (w === Infinity) { const e = new Error("search limit for 6 h nearly used up"); e.status = 429; throw e; }
  if (w > 0) { log(`Search window nearly full (${RATE.search.limits} / ${RATE.search.state}) – waiting ${Math.round(w / 1000)} s`); await sleep(w); }
  await takeSlot("search", rateSpacing("search", SEARCH_SPACING_MS));
  const res = await fetch(`${TRADE}/${SEARCH}/${encodeURIComponent(league)}`, {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  noteRate("search", res.headers);
  if (res.status === 429) {
    log(`429 from GGG – limits ${RATE.search.limits}, state ${RATE.search.state}`);
    const e = new Error("429 rate limited");
    e.status = 429;
    e.retryAfter = Number(res.headers.get("retry-after") || 60);
    // a window marked with a penalty is the limit both games share: the other run must stop too
    if (SHARED && RATE.search.state.split(",").some((x) => Number(x.split(":")[2]) > 0)) await withShared((s) => { s.blockedUntil = Date.now() + e.retryAfter * 1000; });
    throw e;
  }
  if (!res.ok) {
    const e = new Error(`search ${res.status}: ${(await res.text()).slice(0, 200)}`);
    e.status = res.status;
    throw e;
  }
  return res.json();
}

// Listings for result ids, 10 per fetch call. Unless `all`, the next 10 are only fetched when too few
// of the cheapest are recent (saves fetch calls).
async function fetchIds(ids, queryId, all = false) {
  const listings = [];
  for (let i = 0; i < ids.length; i += 10) {
    if (!all && i && listings.filter((l) => l?.listing?.indexed && (Date.now() - Date.parse(l.listing.indexed)) / 864e5 <= MAX_LISTING_AGE_DAYS).length >= ENOUGH_FRESH) break;
    const w = rateWait("fetch");
    if (w === Infinity) { const e = new Error("fetch limit for 6 h nearly used up"); e.status = 429; throw e; }
    await sleep(w);
    await takeSlot("fetch", FETCH_SPACING_MS);
    const { json, headers } = await getJson(`${TRADE}/fetch/${ids.slice(i, i + 10).join(",")}?query=${queryId}`);
    noteRate("fetch", headers);
    listings.push(...(json.result || []));
  }
  return listings;
}

// Night runs (NIGHT=true, 23–10 Stockholm) have spare fetch calls (GGG: 1000 per 6 h): they fetch all
// 20 cheapest listings instead of stopping at 10 when enough are recent – better prices and sales
// estimates – as long as less than 70% of the 6-hour fetch window is used.
const NIGHT = process.env.NIGHT === "true";
function fetchHeadroom() {
  const lim = RATE.fetch.limits.split(",").filter(Boolean).map((x) => x.split(":").map(Number));
  const st = RATE.fetch.state.split(",").filter(Boolean).map((x) => x.split(":").map(Number));
  const long = lim.sort((a, b) => b[1] - a[1])[0];
  if (!long) return true;
  const used = st.find(([, p]) => p === long[1])?.[0] ?? 0;
  return used < 0.7 * long[0];
}

// ---------- GGG's limit on filters ----------
// 30 Dec 2026 ~05:50 UTC: "Query is too complex. Please reduce the amount of filters used. Logging in will increase this
// limit." 7+ stat filters were refused all morning, 6 mostly passed (11 did the day before): 207 searches stood still. So a
// query is cut to QUERY_MAX_FILTERS before it is sent, and a refusal lowers the cap for the rest of the run. The entry
// keeps its full query (its key, its history and the page's trade links don't change).
const QUERY_MAX_FILTERS = Number(process.env.QUERY_MAX_FILTERS || 5);
let filterCap = QUERY_MAX_FILTERS;
export const countFilters = (stats) => (stats || []).reduce((a, g) => a + (g.filters?.length || 0), 0);
const tooComplex = (err) => /too complex/i.test(err?.message || "");
// What goes first: "not" filters, one at a time from the last (checked on the fetched listings instead, hasUnwanted), the
// pseudo ones ("no crafted mod") after the plain ones: until 30 Dec 2026 all went at once and the listing check missed
// crafted mods, so a 125 div greatsword base showed as 25 (the owner saw it). Then the rarer kinds of a mod in the
// biggest "any of these" group – that finds fewer listings, never wrong ones. "and" filters stay: without them the price
// would be another item's.
const RARE_FIRST = ["desecrated", "crafted", "fractured"];
export function fitStats(stats, cap) {
  let out = (stats || []).map((g) => ({ ...g, filters: [...(g.filters || [])] }));
  const nots = out.filter((g) => g.type === "not").flatMap((g) => g.filters.map((x) => [g, x]));
  const plainFirst = [...nots.filter(([, x]) => !x.id.startsWith("pseudo.")).reverse(), ...nots.filter(([, x]) => x.id.startsWith("pseudo.")).reverse()];
  for (const [g, x] of plainFirst) { if (countFilters(out) <= cap) break; g.filters.splice(g.filters.indexOf(x), 1); }
  out = out.filter((g) => g.type !== "not" || g.filters.length);
  while (countFilters(out) > cap) {
    const big = out.filter((g) => g.type === "count" && g.filters.length > Math.max(1, g.value?.min || 1)).reduce((a, g) => (!a || g.filters.length >= a.filters.length ? g : a), null);
    if (!big) break;
    const stat = (x) => x.id.split(".").slice(1).join(".");
    const alone = (x) => big.filters.filter((y) => stat(y) === stat(x)).length === 1;
    let k = -1;
    for (const kind of RARE_FIRST) { k = big.filters.findLastIndex ? big.filters.findLastIndex((x) => x.id.startsWith(kind + ".") && !alone(x)) : big.filters.map((x) => x.id.startsWith(kind + ".") && !alone(x)).lastIndexOf(true); if (k >= 0) break; }
    big.filters.splice(k >= 0 ? k : big.filters.length - 1, 1);
  }
  return out;
}
const notStatsOf = (stats) => new Set((stats || []).filter((g) => g.type === "not").flatMap((g) => g.filters.map((f) => f.id.split(".").slice(1).join("."))));

const sampleOf = (listings) => listings.slice(0, 10).map((l) => l?.listing?.price).filter(Boolean).map((p) => `${p.amount} ${p.currency}`);

export async function runTradeSearch(league, body, curMap) {
  const full = body.query.stats || [], notStats = notStatsOf(full);
  let s = null, checkNots = false, left = 0;
  for (let sent = Infinity; !s; ) {
    const stats = fitStats(full, filterCap), n = countFilters(stats);
    left = countFilters(full) - n;
    checkNots = countFilters(full.filter((g) => g.type === "not")) > countFilters(stats.filter((g) => g.type === "not"));
    try { s = await tradeSearchRaw(league, { ...body, query: { ...body.query, stats } }); } catch (err) {
      if (!tooComplex(err) || n <= 1 || n >= sent) throw err;
      sent = n; filterCap = Math.min(filterCap, n - 1);
      log(`GGG refused ${n} filters – at most ${filterCap} for the rest of this run`);
    }
  }
  const out = { total: s.total ?? s.result?.length ?? 0, chaos: null, low: null, vals: [], indexed: [], sample: [], items: [], fresh: 0, usedFresh: false, cut: left };
  if (s.result?.length) {
    let listings = [];
    if (checkNots) {
      // the "not" filters were cut: read on past listings with an unwanted mod until 10 fit, at most 50 (30 Dec 2026: the 20
      // cheapest greatswords all had flat phys or attack speed, and the row lost its price)
      for (let i = 0; i < Math.min(50, s.result.length) && listings.length < 10; i += 10)
        listings.push(...(await fetchIds(s.result.slice(i, i + 10), s.id, true)).filter((l) => l?.item && !hasUnwanted(l.item, notStats)));
      if (!listings.length) throw new Error("no listing without the unwanted mods among the cheapest – old price kept");
    } else listings = await fetchIds(s.result.slice(0, FETCH_LISTINGS), s.id, NIGHT && fetchHeadroom());
    Object.assign(out, priceFromListings(listings, curMap));
    out.sample = sampleOf(listings);
  }
  return out;
}

// ---------- fracture scan: grouped searches ----------
// The scan's searches on one base (and role – the fractured item to sell, or the item with the mod to
// buy) differ only in their single mod filter. One search "any of these mods" sorted by price returns
// every listing of every mod up to the 20th price, so each mod's cheapest listings are exact; a mod with
// fewer than GROUP_MIN_SEEN of them goes to another round that leaves out the mods already priced.
// The cost: a mod's price comes from its few cheapest listings – enough for the 2nd cheapest the scan
// uses – and its total listing count is only known when the search saw all listings, otherwise the last
// known count stays. A mod still unseen after GROUP_ROUNDS keeps its old price and stays due.
const GROUP_ROUNDS = Number(process.env.GROUP_ROUNDS ?? 4);
// The scan's prices are the 2nd cheapest (fractured bases and bases to buy alike), so 3 listings do
const GROUP_MIN_SEEN = 3;
// At most this many mods in one search: 11 (wands) works, more may get GGG's "Query is too complex" (belts have 21)
const GROUP_MAX_MODS = 11;

// Searches group when they differ only in the first filter of their "and" group (the fracture scan's
// single mod).
const fixedStats = (st) => [...(st[0].filters.length > 1 ? [{ ...st[0], filters: st[0].filters.slice(1) }] : []), ...st.slice(1)];
export function groupKey(body) {
  const st = body?.query?.stats;
  if (!st?.length || st[0].type !== "and" || !st[0].filters?.length) return null;
  return JSON.stringify({ ...body, query: { ...body.query, stats: fixedStats(st) } });
}

function scanBudgetFor(fill, neverScan) {
  return SCAN_BUDGET + (fill ? neverScan : 0);
}

// The first number in a mod line: "+175 to maximum Life" → 175, "Has 1 Abyssal Socket" → 1
const lineValue = (line) => Number((String(line ?? "").match(/-?\d+(?:\.\d+)?/) || [NaN])[0]);

// [trade stat id, value] for each explicit/fractured mod line of a fetched item. The fetch answer has
// mod objects ({ description, hash: "stat.fractured.stat_…" }); older answers had plain strings with
// the ids in item.extended.hashes.
function modValues(item) {
  const out = [];
  for (const kind of ["explicit", "fractured"]) {
    const lines = item?.[`${kind}Mods`] || [];
    lines.forEach((m, li) => {
      if (m && typeof m === "object") out.push([String(m.hash || "").replace(/^stat\./, ""), lineValue(m.description), m.mods]);
      else {
        const h = item?.extended?.hashes?.[kind]?.[li]?.[0];
        if (h) out.push([String(h).startsWith(`${kind}.`) ? String(h) : `${kind}.${String(h).replace(/^[a-z_]+\./, "")}`, lineValue(m)]);
      }
    });
  }
  return out;
}

// All mods of a fetched item except runes: [stat number, text, kind]
function itemMods(item) {
  return Object.entries(item || {}).filter(([k, v]) => /Mods$/.test(k) && k !== "runeMods" && Array.isArray(v)).flatMap(([k, v]) => v.map((m) => {
    const hash = String(m?.hash || "");
    return [hash.replace(/^stat\./, "").split(".").slice(1).join("."), typeof m === "object" ? m?.description : m, k.replace(/Mods$/, ""), m];
  }));
}
const modLines = (l) => [`${l.item?.baseType || l.item?.typeLine || "?"}, ilvl ${l.item?.ilvl ?? "?"}`, ...itemMods(l.item).map(([, t, k, m]) => `${k}: ${t}${m?.mods?.some((p) => p.tier) ? ` [${m.mods.map((p) => `${p.tier || "?"} ${p.name || ""}`.trim()).join(" + ")}]` : ""}`)];
// A search that leaves mods out (spec.notMods, e.g. accuracy on % phys bases) is checked on the listings too: the owner
// still saw accuracy hybrids on 23 Dec 2026. Any kind of the stat counts, and accuracy also by its text.
export function hasUnwanted(item, notStats) {
  if (!notStats.size) return false;
  // where trade2 puts a crafted mod isn't known (item.craftedMods alone missed them, 30 Dec 2026): its own list, the id's kind or a flag
  const has = (kind) => item?.[`${kind}Mods`]?.length || itemMods(item).some(([, , , m]) => String(m?.hash || "").includes(`${kind}.`) || m?.[kind] || m?.flags?.[kind]);
  if (notStats.has("pseudo_number_of_desecrated_mods") && has("desecrated")) return true;
  if (notStats.has("pseudo_number_of_crafted_mods") && has("crafted")) return true;
  return itemMods(item).some(([stat, text]) => notStats.has(stat) || (notStats.has("stat_691932474") && /to Accuracy Rating/i.test(String(text))));
}

// Is the line's number one real mod of the wanted tier? Trade adds up all mods with the same stat (T2 % phys + a % phys /
// accuracy hybrid = "174%"), but the fetch answer lists the parts: mods: [{ name: "Merciless", tier: "P1", level: 82,
// magnitudes: [{ min: "170", max: "179" }] }] (seen 23 Dec 2026). One part must start at the tier's own minimum.
// No parts in the answer: can't tell, so it counts.
export const genuineTier = (parts, min) => !Array.isArray(parts) || !parts.length || parts.some((p) => Number(p?.magnitudes?.[0]?.min) >= min);

export async function runGroupSearch(league, list, curMap, take) {
  const base = list[0][1].body;
  // a search without any mod filter (the white bases of the Transmute rows) can't be grouped: one plain search
  // (19–23 Dec 2026: these 12 crashed here on every try and kept 4-day-old prices)
  if (!base.query.stats?.[0]?.filters?.length) {
    const label = `${base.query.type || base.query.filters?.type_filters?.filters?.category?.option || "?"} (no mod)`;
    if (!(await take())) return { label, searches: 0, results: [null], tried: [false] };
    return { label, searches: 1, results: [await runTradeSearch(league, base, curMap)], tried: [true] };
  }
  const filt = list.map(([, e]) => e.body.query.stats[0].filters[0]);
  const rest = fixedStats(base.query.stats);
  const want = filt.map((f) => { const [kind, ...r] = f.id.split("."); return { kind, stat: r.join("."), min: f.value?.min ?? null, max: f.value?.max ?? null }; });
  const label = `${base.query.type || base.query.filters?.type_filters?.filters?.category?.option || "?"} ${want[0].kind} (${list.length} mods)`;
  const rows = list.map(() => null);
  const notStats = notStatsOf(rest);
  // mods with an exact range (a max) can be faked by a hybrid: checked per listing, and more listings are read when
  // the fakes leave too few (at most CHECK_LISTINGS)
  const CHECK_LISTINGS = 50;
  let dropped = 0;
  const rejected = [];
  const sawAll = list.map(() => false), cuts = list.map(() => 0);
  const open = new Set(list.map((_, i) => i));
  let searches = 0, failed = null;
  // An error in a later round (mostly the 429) keeps what the earlier rounds found: until 26 Dec 2026 it was all thrown
  // away, so big groups were searched again and again and their rare mods (+levels) never got a price.
  const safe = async (f) => { try { return await f(); } catch (err) { if (!rows.some((r) => r?.length)) throw err; failed = err; return null; } };
  // As many mods per search as GGG's filter limit leaves room for beside the fixed filters. A mod not seen often enough goes
  // to the back of the queue, so it ends up in a search with only the other hidden ones, at most GROUP_ROUNDS times.
  const queue = list.map((_, i) => i), tries = list.map(() => 0);
  const fixedN = countFilters(rest.filter((g) => g.type !== "not"));
  let refused = 0;
  while (queue.length && !failed) {
    if (!(await take())) break;
    const idx = queue.splice(0, Math.max(1, Math.min(GROUP_MAX_MODS, filterCap - fixedN)));
    const fit = fitStats(rest, Math.max(0, filterCap - idx.length));
    const stats = [{ type: "count", value: { min: 1 }, filters: idx.map((i) => filt[i]) }, ...fit];
    const s = await safe(async () => {
      try { return await tradeSearchRaw(league, { ...base, query: { ...base.query, stats } }); } catch (err) {
        const n = countFilters(stats);
        if (!tooComplex(err) || n <= 1 || ++refused > 4) throw err;
        filterCap = Math.min(filterCap, n - 1);
        // nothing left to cut: the same query would be refused again
        if (idx.length === 1 && 1 + countFilters(fitStats(rest, Math.max(0, filterCap - 1))) >= n) throw err;
        log(`GGG refused ${n} filters – at most ${filterCap} for the rest of this run`);
        return "smaller";
      }
    });
    searches++;
    if (s === "smaller") { queue.unshift(...idx); continue; }
    if (!s) break;
    const ids = (s.result || []).slice(0, FETCH_LISTINGS);
    let listings = ids.length ? await safe(() => fetchIds(ids, s.id, true)) : [];
    if (!listings) break;
    let read = ids.length;
    const per = new Map(idx.map((i) => [i, new Map()]));
    const drop = (l) => { dropped++; if (rejected.length < 3) rejected.push(l); };
    const sort = (batch) => {
      for (const l of batch) {
        if (hasUnwanted(l?.item, notStats)) { drop(l); continue; }
        for (const [id, v, parts] of modValues(l?.item)) {
          for (const i of idx) {
            if (filt[i].id !== id || (want[i].min != null && v < want[i].min) || (want[i].max != null && v > want[i].max)) continue;
            if (want[i].max != null && !genuineTier(parts, want[i].min)) { drop(l); continue; }
            per.get(i).set(l?.id || l?.item?.id, l);
          }
        }
      }
    };
    sort(listings);
    while (dropped && read < Math.min(CHECK_LISTINGS, (s.result || []).length) && idx.some((i) => want[i].max != null && per.get(i).size < GROUP_MIN_SEEN)) {
      listings = await fetchIds(s.result.slice(read, read + 10), s.id, true);
      read += 10;
      sort(listings);
    }
    const all = (s.total ?? read) <= read;
    for (const i of idx) {
      rows[i] = [...per.get(i).values()];
      cuts[i] = countFilters(rest) - countFilters(fit);
      if (all || rows[i].length >= GROUP_MIN_SEEN) { open.delete(i); sawAll[i] = all; }
      else if (++tries[i] < GROUP_ROUNDS) queue.push(i);
    }
  }
  const results = list.map((_, i) => {
    if (rows[i] == null || (open.has(i) && !rows[i].length)) return null; // not searched, or still unseen: keep the old price
    const r = priceFromListings(rows[i], curMap);
    // not all seen: at least this many are listed (shown as "≥N" instead of nothing)
    // base type per price, for the fractured bases searched on a whole class (mainBase in priority.mjs)
    if (!P2 || base.query.type || !/^weapon|^armour|^accessory/.test(base.query.filters?.type_filters?.filters?.category?.option || "")) delete r.types;
    return { ...r, sample: sampleOf(rows[i]), total: sawAll[i] ? rows[i].length : null, totalMin: sawAll[i] ? null : rows[i].length, grouped: true, cut: cuts[i],
      // base types of the cheapest listings: a class search takes every base, and a weak one is worth far less
      ...(want[i].max != null || (!P2 && !base.query.type) ? { seenBases: rows[i].slice(0, 20).map((l) => l.item?.baseType || l.item?.typeLine || "?") } : {}),
      // what the cheapest ones really are and how many the check above threw out – to see from outside that it works
      ...(want[i].max != null ? { dropped, seenMods: rows[i].slice(0, 3).map(modLines), rejectedMods: rejected.map(modLines) } : {}) };
  });
  return { label, searches, results, tried: list.map((_, i) => rows[i] != null), failed, open };
}

// ---------- health check ----------
// Every run checks whether the trade prices keep up with their targets (scripts/priority.mjs), so a
// scheduling problem shows on the page within a run or two instead of after a day: 11–14 Dec 2026 three
// such problems (a wiped history, fill mode stuck, the scan starved by the Vaal scan) went unnoticed for
// hours. trade.json gets `health` (level ok / warn / bad, messages, numbers) and `healthLog` (last 48 runs).
export function checkHealth({ entries, profits, tradeUp, tradeError, run, prevLog, now = Date.now() }) {
  const es = Object.values(entries);
  const q = (a, f) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * f))] : 0);
  const stat = (list) => {
    const ages = list.map((e) => (now - Date.parse(e.updatedAt || e.attemptedAt || 0)) / 36e5).filter((x) => x < 1e5).sort((a, b) => a - b);
    const over = profits ? list.map((e) => overdue(e, heat(e, profits), now)).filter(Number.isFinite).sort((a, b) => a - b) : [];
    return { n: list.length, ageP50: +q(ages, 0.5).toFixed(1), ageMax: +(ages[ages.length - 1] || 0).toFixed(1), overdueP50: +q(over, 0.5).toFixed(2), overdueP90: +q(over, 0.9).toFixed(2) };
  };
  const guide = stat(es.filter((e) => !e.scan)), scan = stat(es.filter((e) => e.scan));
  const never = es.filter((e) => !e.updatedAt && !e.attemptedAt).length;
  // a 429 only means the run hit GGG's limit before that search – it is retried, not broken
  // nor is a 5xx (GGG's servers had 502s on 19–20 Dec 2026, 503s and "405 Not Allowed" pages together on 23 Dec):
  // all are retried on the next run
  const errors = es.filter((e) => e.error && !/^429|limit for 6 h|^(search )?(5\d\d|405)/.test(e.error)).length;
  const log = [...(prevLog || []), { at: new Date(now).toISOString(), mode: run.mode, budget: run.budget, done: run.done, stoppedBy: run.stoppedBy, ...(run.rate ? { rate: run.rate } : {}), ...(run.waits ? { waits: run.waits, rateLog: run.rateLog } : {}) }].slice(-48);
  const recent = log.slice(-8);
  // a run that used (nearly) its whole budget before the 429 is sized right – PoE 2's budget is set at the limit,
  // so it ends on a 429 most runs; only stops well short of the budget mean more is asked than the limit allows
  // a run that waited out a 429 (WAIT_ON_429) and then stopped at the next one used its time as planned: not a stop
  const stopped = recent.filter((r) => (r.stoppedBy === "6h limit" || r.stoppedBy === "429") && !r.waits && (r.done ?? 0) < 0.7 * (r.budget || Infinity)).length;
  const messages = [];
  let level = "ok";
  const raise = (l, m) => { messages.push(m); if (l === "bad" || level === "ok") level = l; };
  if (!tradeUp) raise("bad", `trade unavailable${tradeError ? ` (${tradeError})` : ""} – prices are not being refreshed`);
  // overdue = age / target age: 1 = right on time
  if (guide.n && guide.overdueP50 > 3) raise("bad", `craft prices are far behind: half are over ${guide.overdueP50}× their target age (median age ${guide.ageP50} h)`);
  else if (guide.n && guide.overdueP50 > 1.5) raise("warn", `craft prices are behind: half are over ${guide.overdueP50}× their target age (median age ${guide.ageP50} h)`);
  if (scan.n && scan.overdueP90 > 3) raise("warn", `scan prices are behind: 10% are over ${scan.overdueP90}× their target age (oldest ${scan.ageMax} h)`);
  if (never > Math.max(5, es.length * 0.1) && !run.fill) raise("warn", `${never} searches have never run`);
  else if (never > Math.max(5, es.length * 0.1) && recent.filter((r) => r.done > 0).length >= 4) raise("warn", `${never} new searches still waiting after several runs`);
  if (errors > Math.max(3, es.length * 0.05)) raise("warn", `${errors} searches failed on their last try`);
  if (stopped >= 6) raise("warn", `${stopped} of the last ${recent.length} runs stopped at GGG's search limit – more is asked than the limit allows`);
  return { summary: { level, messages, at: new Date(now).toISOString(), guide, scan, never, errors, stoppedRecently: stopped, targetScale: targetScale(), run }, log };
}

// Stores a search result on its entry, with the sales estimated since the last look.
function applyResult(e, r, curMap, label) {
  const nowIso = new Date().toISOString();
  // estimated sales since the last look (see detectSales), kept for SALES_DAYS
  // not when the search was cut differently from last time (GGG's filter limit): then listings vanish without being sold
  const gap = e.updatedAt && Date.now() - Date.parse(e.updatedAt) > SALES_GAP_H * 36e5;
  if (gap) { e.sales = []; e.observedSince = null; }
  const sold = !gap && (e.cut || 0) === (r.cut || 0) ? soldItems(e.items, r.items, r.total, curMap).map(([c, ...q]) => [round(c), ...q]) : [];
  const keepAfter = Date.now() - SALES_DAYS * 864e5;
  e.sales = [...(e.sales || []).filter(([, at]) => Date.parse(at) >= keepAfter), ...sold.map(([c, ...q]) => [c, nowIso, ...q])];
  if (!e.observedSince && r.items?.length) e.observedSince = nowIso;
  else if (e.observedSince && Date.parse(e.observedSince) < keepAfter) e.observedSince = new Date(keepAfter).toISOString();
  Object.assign(e, r, { total: r.total ?? e.total ?? null, totalMin: r.total != null ? null : r.totalMin ?? null, updatedAt: nowIso, error: null });
  if (sold.length) log(`    ${sold.length} sold since last look (${sold.map(([c, q]) => `${c}c${q ? ` ${q}%` : ""}`).join(", ")})`);
  log(`  ${label}: ${r.total ?? "?"} listed, ${r.chaos ?? "-"} ${UNIT.id} (${r.fresh ?? 0}/${r.vals.length} cheapest listed within ${MAX_LISTING_AGE_DAYS} d)`);
}

// ---------- history ----------

const HISTORY_DAYS = 60;

// The previous run's file (trade.json / history.json) from the live site. It carries history, sales and
// refresh times, so a failed fetch must not silently fall back to the stale copy in the repo – that would
// wipe them and publish the wipe. Any failure aborts the run – a 404 too (on 11 Dec 2026 one 404 made a
// run start from the stale repo copy and lose most of the sales history). FIRST_RUN=1: a 404 means the
// site has never been published, so start from the repo copy.
async function loadJson(url, file) {
  if (url) {
    let lastErr = "";
    for (let i = 1; i <= 4; i++) {
      try {
        const r = await fetch(`${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`, { headers: { "User-Agent": UA } });
        if (r.ok) return await r.json();
        if (r.status === 404 && process.env.FIRST_RUN === "1") { log(`Previous ${path.basename(file)}: 404 – first run, starting from the repo copy`); break; }
        lastErr = String(r.status);
      } catch (e) {
        lastErr = e.message;
      }
      log(`Previous ${path.basename(file)}: ${lastErr} – retry ${i}`);
      await sleep(5000 * i);
    }
    if (lastErr) throw new Error(`Previous ${path.basename(file)} unavailable (${lastErr}) – aborting so its history isn't lost`);
  }
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

// One snapshot per day (the day's latest run wins): just the prices the page needs to recompute
// every craft's cost and profit for that day.
async function writeHistory({ league, now, divine, prices, bases, entries, crafts, prev }) {
  const file = path.join(SITE_DATA, "history.json");
  const days = prev && prev.league === league ? prev.days || [] : [];
  const { recipes } = JSON.parse(await readFile(path.join(SITE_DATA, "crafts.json"), "utf8"));
  const items = new Set();
  const addItem = (it) => (recipes[it] ? recipes[it].forEach(([x]) => addItem(x)) : items.add(it));
  for (const c of crafts) for (const m of c.methods) for (const st of m.stages) for (const [it] of st.cost) addItem(it);
  const snap = {
    date: now.slice(0, 10),
    divine,
    prices: Object.fromEntries([...items].filter((n) => prices[n]).map((n) => [n, prices[n].c])),
    bases: Object.fromEntries(Object.entries(bases).filter(([, v]) => v).map(([k, v]) => [k, v.c])),
    trade: Object.fromEntries(Object.entries(entries).filter(([, e]) => e.chaos != null || e.low != null).map(([k, e]) => [k, buyPrice(e) === e.low ? [e.chaos, e.low] : [e.chaos, e.low, buyPrice(e)]])),
  };
  const kept = days.filter((d) => d.date !== snap.date).concat(snap).slice(-HISTORY_DAYS);
  await writeFile(file, JSON.stringify({ league, days: kept }));
  log(`history.json: ${kept.length} days`);
}

// ---------- main ----------

const loadPrevTrade = () => loadJson(process.env.PREV_TRADE_URL, path.join(SITE_DATA, "trade.json"));

async function keepPrevious() {
  await mkdir(SITE_DATA, { recursive: true });
  for (const [file, url] of [["prices.json", process.env.PREV_PRICES_URL], ["trade.json", process.env.PREV_TRADE_URL], ["history.json", process.env.PREV_HISTORY_URL]]) {
    const json = await loadJson(url, path.join(SITE_DATA, file)); // a failed fetch (not 404) aborts: never publish a wipe
    if (json) { await writeFile(path.join(SITE_DATA, file), JSON.stringify(json)); log(`${GAME}: kept the previous ${file}`); }
    else log(`${GAME}: no previous ${file}`);
  }
}

async function main() {
  if (process.env.KEEP_ONLY === "1") return keepPrevious();
  const craftsJson = JSON.parse(await readFile(path.join(SITE_DATA, "crafts.json"), "utf8"));
  const crafts = craftsJson.crafts;
  const leagueObj = await resolveLeague();
  const league = leagueObj.name;
  log(`${GAME === "poe2" ? "PoE 2" : "PoE 1"} league: ${league}`);

  const { prices, divine } = await ninjaPrices(league);
  log(`poe.ninja: ${Object.keys(prices).length} prices, 1 div = ${divine} ${UNIT.id}`);
  const bases = await ninjaBases(league, crafts);
  log(`poe.ninja: ${Object.keys(bases).length} bases`);
  let tablets;
  if (P2) {
    try { tablets = await ninjaTablets(league); log(`poe.ninja: ${tablets.unique.length} unique tablets, ${tablets.normal.length} white`); }
    catch (e) { log(`poe.ninja tablets: ${e.message}`); } // only the Chance tab needs them
  }

  const now = new Date().toISOString();
  await mkdir(SITE_DATA, { recursive: true });
  await writeFile(
    path.join(SITE_DATA, "prices.json"),
    JSON.stringify({ game: GAME, unit: UNIT.id, league, leagueSlug: leagueObj.url, updatedAt: now, divine, prices, bases, ...(tablets ? { tablets } : {}) }),
  );

  // Trade searches. Identical searches (e.g. a fractured base and the craft that starts from it)
  // share one entry; `uses` lists every craft/role that reads it.
  const prev = await loadPrevTrade();
  const prevHistory = await loadJson(process.env.PREV_HISTORY_URL, path.join(SITE_DATA, "history.json")); // early: abort before any work
  const prevEntries = prev && prev.league === league ? prev.entries || {} : {};
  // If the trade API is unreachable (e.g. it refuses this runner), keep the previous trade prices and
  // still publish the fresh poe.ninja prices instead of failing the whole run.
  let tradeUp = process.env.SKIP_TRADE !== "1";
  let tradeError = null; // published in trade.json, so a failing run can be diagnosed without its log
  try {
    await loadStats();
  } catch (e) {
    log(`Trade API unavailable (${e.message}) – keeping the previous trade prices this run`);
    tradeError = `stats: ${e.message}`.slice(0, 300);
    tradeUp = false;
  }
  const entries = STATS ? {} : { ...prevEntries };
  const quality = { steps: QUALITY_STEPS, bases: (prev?.league === league && String(prev.quality?.steps) === String(QUALITY_STEPS) && prev.quality.bases) || {} };
  const errors = [];
  const failed = new Set(); // craft|role whose search couldn't be built this run
  for (const c of STATS ? [...crafts, ...(P2 ? await tabletSpecs() : abyssClasses())] : []) {
    const specs = [];
    if (c.sell) specs.push(["sell", c.sell]);
    if (c.mid) specs.push(["mid", c.mid]); // a decent result, between the good one and the floor (midChance)
    if (c.floor) specs.push(["floor", c.floor]); // what a miss sells for (see goodChance in crafts.src.mjs)
    for (const m of c.methods) if (m.base?.trade) specs.push([`base:${m.id}`, m.base.trade]);
    for (const [role, spec] of specs) {
      try {
        const body = buildQuery(spec);
        const key = queryKey(body);
        if (!entries[key]) {
          // A search whose status filter changed keeps its last prices until it has run again
          // (updatedAt stays empty, so fill mode picks it up first).
          const legacy = !prevEntries[key] && prevEntries[queryKey({ ...body, query: { ...body.query, status: { option: "available" } } })];
          const old = prevEntries[key] || legacy || prevEntries[queryKey(beforeInfluenceCount(body))];
          entries[key] = {
            body, uses: [],
            chaos: old?.chaos ?? null, low: old?.low ?? null, vals: old?.vals ?? [], indexed: old?.indexed ?? [], fresh: old?.fresh ?? null, usedFresh: old?.usedFresh ?? null,
            total: old?.total ?? null, totalMin: old?.totalMin ?? null, sample: old?.sample ?? [],
            updatedAt: legacy ? null : old?.updatedAt ?? null, error: old?.error ?? null, attemptedAt: legacy ? null : old?.attemptedAt ?? null,
            items: legacy ? [] : old?.items ?? [], sales: legacy ? [] : old?.sales ?? [], observedSince: legacy ? null : old?.observedSince ?? null,
            // what the cheapest listings were (runGroupSearch) – without this the next run threw it away (24–25 Dec 2026)
            ...(old?.types ? { types: old.types } : {}),
            ...(old?.cut ? { cut: old.cut } : {}),
            ...(old?.seenBases ? { seenBases: old.seenBases, seenMods: old.seenMods, rejectedMods: old.rejectedMods, dropped: old.dropped } : {}),
          };
        }
        entries[key].uses.push({ craft: c.id, role });
        entries[key].scan = entries[key].uses.length === 1 ? !!c.scan : entries[key].scan && !!c.scan;
      } catch (e) {
        errors.push(`${c.id} (${role}): ${e.message}`);
        failed.add(`${c.id}|${role}`);
      }
    }
  }
  if (errors.length) log(`Spec errors:\n  ${errors.join("\n  ")}`);
  // A search that can't be built this run keeps its previous entry (query, prices, sales history).
  // On 11 Dec 2026, during GGG maintenance, trade's stat list came back incomplete: ~620 searches
  // couldn't be built, were left out of trade.json and lost their sales history.
  let carried = 0;
  for (const [key, old] of Object.entries(prevEntries)) {
    if (entries[key] || !old.body) continue;
    const uses = (old.uses || []).filter((u) => failed.has(`${u.craft}|${u.role}`));
    if (!uses.length) continue;
    entries[key] = { ...old, uses };
    carried++;
  }
  if (carried) log(`Kept ${carried} previous searches that couldn't be built this run`);

  let curMap = null;
  let profitsAll = null;
  let guideScale = 1; // craft-target stretch for the health check (set with the queue)
  const runInfo = { mode: process.env.RUN_MODE || null, budget: 0, done: 0, stoppedBy: null, fill: false };
  if (tradeUp) {
    try {
      curMap = await tradeCurrencyMap((name) => prices[name]?.c ?? null);
    } catch (e) {
      log(`Trade API unavailable (${e.message}) – keeping the previous trade prices this run`);
      tradeError = `currency list: ${e.message}`.slice(0, 300);
    }
  }
  if (curMap) {
    // Priority (scripts/priority.mjs): a rough profit per craft from the latest prices makes each search
    // hot, cold or unknown; the most overdue for its target age go first. Fracture scan: its own quota,
    // and only once due.
    const roleKeys = {};
    for (const [key, e] of Object.entries(entries)) for (const u of e.uses) roleKeys[`${u.craft}|${u.role}`] = key;
    const ninjaKeyOf = (b) => (b.ninjaBase ? baseKey(b.ninjaBase) : b.ninjaCluster ? clusterKey(b.ninjaCluster) : b.ninjaUnique ? uniqueKey(b.ninjaUnique) : null);
    const profits = profitsAll = roughProfits({ skipLone: true, crafts, recipes: craftsJson.recipes, fallbackPrices: craftsJson.fallbackPrices, prices, bases, entries, roleKey: (id, role) => roleKeys[`${id}|${role}`], ninjaKeyOf });
    const tNow = Date.now();
    const kind = new Map(Object.values(entries).map((e) => [e, heat(e, profits)]));
    // What a run really gets through before GGG's 429: the median of the recent runs. The budget (50) is only a ceiling –
    // on 27–28 Dec 2026 runs stopped after ~24, the craft searches' half of 50 used all of it and the scan got nothing all night.
    const past = (prev?.healthLog || []).filter((h) => h.done > 0 && h.budget === (TRADE_BUDGET || h.budget)).map((h) => h.done).slice(-24).sort((a, b) => a - b);
    const perRun = past.length >= 5 ? past[Math.floor(past.length / 2)] : TRADE_BUDGET * 0.85;
    // Stretch the target ages to what GGG's limit allows (see priority.mjs): searches a day the targets ask for
    // – craft searches one each, scan groups ~1.5 each (one search prices a group, sometimes a round more) –
    // against the run budget × runs a day, half for each side (the queue splits a run about that way).
    {
      const runsPerDay = Number(process.env.RUNS_PER_DAY || 48);
      const half = (perRun * runsPerDay) / 2;
      const tgt = (e) => TARGET_HOURS[e.scan ? "scan" : "guide"][kind.get(e)];
      const guideDemand = Object.values(entries).filter((e) => !e.scan).reduce((a, e) => a + 24 / tgt(e), 0);
      const scanGroups = new Map();
      for (const [k, e] of Object.entries(entries)) if (e.scan) { const g = groupKey(e.body) ?? `single:${k}`, x = scanGroups.get(g) || { t: Infinity, n: 0 }; scanGroups.set(g, { t: Math.min(x.t, tgt(e)), n: x.n + 1 }); }
      const scanDemand = [...scanGroups.values()].reduce((a, { t, n }) => a + (1.3 * Math.ceil(n / Math.max(1, filterCap - 1)) * 24) / t, 0);
      // The scan's stretch applies to the queue too; the craft searches keep their own targets in the queue (they go
      // first – fresh craft prices matter most) and only the health check judges them by the stretched ones.
      guideScale = +Math.max(1, guideDemand / half).toFixed(2);
      setTargetScale({ guide: 1, scan: +Math.max(1, scanDemand / half).toFixed(2) });
      log(`Targets: craft searches ask ${Math.round(guideDemand)}/day, scan ${Math.round(scanDemand)}/day, GGG's limit gives ~${Math.round(half * 2)} – scan targets × ${targetScale().scan}, craft targets × ${guideScale} for the health check`);
    }
    // A search that has never been priced because GGG answered 429 counts as due (overdue ≥ 1.5), but no more: on
    // 18 Dec 2026 it was put first (overdue 100) so 90 new fracture searches wouldn't wait 16 h – then the same two
    // fracture groups hit the 429 again every run and took the whole scan quota for two days (5 scan prices a day,
    // scan median 63 h). Only 429s, so a broken query can't loop.
    // 26 Dec 2026: 5xx too, and 5 instead of 1.5 once 6 h have passed since the last try – at 1.5 they stood behind most
    // of the scan (p90 overdue 3) and 11 searches had no price after two days. At most 4 tries a day each.
    const starved = (e) => !e.updatedAt && e.attemptedAt && /^(429|(search )?5\d\d)/.test(e.error || "");
    const starvedDue = (e) => (tNow - Date.parse(e.attemptedAt) > 6 * 36e5 ? 5 : 1.5);
    // FOCUS_CRAFTS (a craft id prefix, e.g. "p2-frac-"): those crafts' searches count 10× as overdue, so they come
    // first in the scan and are refreshed more often (the owner, 20 Dec 2026: "100% focus on the fracture data")
    // several prefixes with commas, e.g. "fr-,fs-" (PoE 1's fractured bases)
    const focusPrefixes = (process.env.FOCUS_CRAFTS || "").split(",").map((s) => s.trim()).filter(Boolean);
    const boost = (e) => (focusPrefixes.length && e.uses.some((u) => focusPrefixes.some((p) => u.craft.startsWith(p))) ? Number(process.env.FOCUS_BOOST || 10) : 1);
    // FOCUS_HOURS: sell searches of crafts whose id holds this text are due after this many hours, and are searched on their own –
    // in a group a dear mod is never among the cheapest listings, so it got no price ("-abyss=1": fractured abyssal sockets)
    const focusHours = (process.env.FOCUS_HOURS || "").split(",").map((s) => s.split("=")).filter(([t, h]) => t && Number(h) > 0);
    const focusH = (e) => Math.min(...focusHours.filter(([t]) => e.uses.some((u) => u.role === "sell" && u.craft.includes(t))).map(([, h]) => Number(h)), Infinity);
    const focusDue = (e) => { const at = Math.max(Date.parse(e.updatedAt || 0) || 0, Date.parse(e.attemptedAt || 0) || 0); return (tNow - at) / 36e5 / focusH(e); };
    // % phys fractures without their base types yet are put early once (the owner is waiting for them, 25 Dec 2026);
    // at most every 2 h per search, so one that finds nothing can't take the scan over
    const noBases = (e) => e.scan && !e.seenBases && e.updatedAt && e.body?.query?.stats?.[0]?.filters?.[0]?.value?.max != null && e.uses.some((u) => /-pct-phys$/.test(u.craft)) && !(e.attemptedAt && tNow - Date.parse(e.attemptedAt) < 2 * 36e5);
    // A mod that its group's last search didn't see (all its listings cost more than the group's cheapest) is searched
    // apart from the mods that hide it: the extra map modifier on Breach, Abyss and Overseer tablets had no price at all
    // (28 Dec 2026). Never priced: again after 6 h, not after its normal target age.
    const unseen = (e) => e.scan && e.attemptedAt && (!e.updatedAt || e.attemptedAt > e.updatedAt);
    const hidden = (e) => unseen(e) && !e.updatedAt && !e.error && tNow - Date.parse(e.attemptedAt) > 6 * 36e5;
    const late = (e) => Math.max(starved(e) ? starvedDue(e) : 0, hidden(e) ? 5 : 0, noBases(e) ? 5 : 0, overdue(e, kind.get(e), tNow));
    const due = new Map(Object.values(entries).map((e) => [e, focusDue(e) >= 1 ? 1e6 * Math.min(focusDue(e), 1e3) : Math.min(boost(e) * late(e), 1e5)])); // focus searches before everything else once due
    const byDue = ([, a], [, b]) => due.get(b) - due.get(a);
    const all = Object.entries(entries);
    const count = (scan, k) => all.filter(([, e]) => !!e.scan === scan && kind.get(e) === k).length;
    const counts = (scan) => ["hot", "warm", "unknown", "cold"].map((k) => `${count(scan, k)} ${k}`).join(" / ");
    log(`Priority: guide ${counts(false)}, scan ${counts(true)}`);
    // Fill mode: searches that never ran get done in one long run instead of ~10 per run.
    const never = all.filter(([, e]) => !e.updatedAt && !e.attemptedAt); // a search that errors is not "never run"
    const fill = never.length > 0 && process.env.FILL !== "0";
    const budget = fill ? Math.max(TRADE_BUDGET, Math.min(FILL_BUDGET, TRADE_BUDGET + never.length)) : TRADE_BUDGET;
    const maxMinutes = fill ? Math.max(TRADE_MAX_MINUTES, FILL_MAX_MINUTES) : TRADE_MAX_MINUTES;
    // Searches that never ran go first: a push run has budget for exactly those, and due searches must
    // not take their places (12 Dec 2026: new flask searches never ran). The fracture scan is priced per
    // group (see runGroupSearch): all searches on one base differ in a single mod, so one search (and a
    // round or two) prices the whole group – new scan searches simply make their group due.
    const neverQ = never.filter(([, e]) => !e.scan).slice(0, budget);
    const isNew = new Set(neverQ.map(([k]) => k));
    const qAge = (b) => { const x = quality.bases[b.key]; return Math.min(x?.at ? (tNow - Date.parse(x.at)) / 36e5 : Infinity, x?.triedAt ? 20 + (tNow - Date.parse(x.triedAt)) / 36e5 : Infinity); }; // a failed one again after 2 h
    const qualityQ = P2 || !STATS ? [] : qualityBases(crafts).filter((b) => qAge(b) >= QUALITY_HOURS).sort((a, b) => b.abyss - a.abyss || b.gloves - a.gloves || qAge(b) - qAge(a) || 0).slice(0, QUALITY_PER_RUN);
    const left = Math.max(0, budget - neverQ.length - qualityQ.length * QUALITY_STEPS.length);
    const plan = fill ? left : Math.min(left, Math.round(perRun)); // the part of it GGG will let through
    const groups = new Map();
    for (const [k, e] of all) {
      if (!e.scan) continue;
      let g = groupKey(e.body) ?? `single:${k}`;
      if (focusH(e) < Infinity) g += `|${k}`;
      else if (unseen(e)) g += "|unseen";
      while (groups.get(g)?.length >= GROUP_MAX_MODS) g += "+"; // the rest of a big group is its own search
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push([k, e]);
    }
    const groupDue = (list) => Math.max(...list.map(([, e]) => due.get(e)));
    const dueGroups = [...groups.values()].filter((list) => groupDue(list) >= 1).sort((a, b) => groupDue(b) - groupDue(a));
    const neverScan = never.filter(([, e]) => e.scan).length;
    // searches kept for the scan: ~2 per due group, at most the scan quota (more in fill mode)
    // In fill mode (new scan searches) the scan may take up to half the run, never more: on 12–13 Dec a new
    // scan kept fill mode on all night and the guide crafts got ~3 searches a run.
    // Otherwise at most half the run is kept for the scan, so due craft searches always get the other half
    // (13–15 Dec 2026: PoE 1 had 8 searches a run and a scan quota of 20, so its crafts got none for two days);
    // what the crafts leave still goes to the scan below.
    // with FOCUS_CRAFTS the scan may take its whole SCAN_BUDGET (3/4 of a PoE 2 run), not just half
    const scanCap = fill && neverScan ? Math.max(SCAN_BUDGET, Math.floor(left / 2)) : Math.min(SCAN_BUDGET, focusPrefixes.length ? plan : Math.ceil(plan / 2));
    const scanReserve = Math.max(0, Math.min(left, 2 * dueGroups.length, scanCap));
    // Guide searches that are due (age ≥ target) go before the scan; ones not yet due only fill what the
    // scan leaves (15 Dec 2026: PoE 2's 28 guide searches were refreshed every run at a quarter of their
    // target age while the essence scan, last in line, got nothing for a day)
    const guideAll = all.filter(([k, e]) => !e.scan && !isNew.has(k)).sort(byDue);
    const mainQ = guideAll.filter(([, e]) => due.get(e) >= 1).slice(0, Math.max(0, plan - scanReserve));
    const queue = [...neverQ, ...mainQ];
    const inMain = new Set(mainQ);
    const extraQ = guideAll.filter((x) => !inMain.has(x) && due.get(x[1]) >= 0.5);
    if (fill) log(`Fill mode: ${never.length} searches have never run – up to ${budget} searches in ${maxMinutes} min`);
    log(`Trade: ${neverQ.length} new searches, refreshing ${mainQ.length} of ${all.filter(([, e]) => !e.scan).length} guide searches; scan: ${dueGroups.length} of ${groups.size} groups due (${all.filter(([, e]) => e.scan).length} searches), up to ${scanReserve} searches`);
    const deadline = Date.now() + maxMinutes * 60_000;
    let done = 0, stop = false;
    runInfo.budget = budget; runInfo.fill = fill;
    // WAIT_ON_429=1 (PoE 2): a 429 doesn't end the run – it waits GGG's retry-after and goes on while the run's time
    // allows (20 Dec 2026: trade2 stops each runner after ~12 searches whatever the spacing – 28 s apart still got the
    // 429 after 12 in 6 min). At most 3 waits, and a 429 within 3 searches of a wait ends the run: the window is longer.
    let resumeAt = 0, waits = 0, doneAtWait = -Infinity;
    const canSearch = async () => {
      if (stop) return false;
      if (resumeAt) {
        const ms = resumeAt - Date.now();
        if (ms > 0) { log(`Waiting ${Math.round(ms / 1000)} s for GGG's retry-after, then going on (${done} searches so far)`); await sleep(ms); }
        resumeAt = 0;
      }
      if (Date.now() > deadline) { log(`Time limit of ${maxMinutes} min reached after ${done} searches – the rest is refreshed next run`); stop = true; runInfo.stoppedBy = "time"; return false; }
      const w = rateWait("search");
      if (w === Infinity) { log(`GGG's 6-hour search limit is nearly used up (${RATE.search.state}) – stopping after ${done} searches`); stop = true; runInfo.stoppedBy = "6h limit"; return false; }
      if (w) { log(`Search rate-limit window nearly full (${RATE.search.state}) – waiting ${Math.round(w / 1000)} s`); await sleep(w); }
      return true;
    };
    const onError = (e, err) => {
      e.error = err.message;
      e.attemptedAt = new Date().toISOString();
      const waitMs = ((err.retryAfter || 60) + 5) * 1000;
      // one 429 on a grouped search reaches here once per entry of the group: a wait already set covers them all
      if (err.status === 429 && resumeAt) return;
      if (err.status === 429 && process.env.WAIT_ON_429 === "1" && waits < 3 && done - doneAtWait > 3 && deadline - Date.now() > waitMs + 90_000) {
        waits++; doneAtWait = done; resumeAt = Date.now() + waitMs; runInfo.waits = waits;
        log(`Rate limited after ${done} searches – waiting out the retry-after (${err.retryAfter}s), wait ${waits} of 3`);
        (runInfo.rateLog ||= []).push({ after: done, retryAfter: err.retryAfter, state: RATE.search.state });
      } else if (err.status === 429) { log(`Rate limited – stopping trade for this run (retry-after ${err.retryAfter}s)`); stop = true; runInfo.stoppedBy = "429";
        // GGG's headers on the 429, kept in the health log: the Actions logs need a sign-in to read (16 Dec 2026:
        // PoE 2 runs still stop after ~11 searches although our waits keep inside the advertised windows)
        runInfo.rate = { after: done, retryAfter: err.retryAfter, rules: RATE.search.rules || null, limits: RATE.search.limits, state: RATE.search.state }; }
    };
    const runGuide = async (list = queue, limit = Infinity) => {
      for (const [, e] of list) {
        if (done >= limit) break;
        if (!(await canSearch())) break;
        done++;
        const label = e.uses.map((u) => `${u.craft}/${u.role}`).join(", ");
        try {
          const r = await runTradeSearch(league, e.body, curMap);
          applyResult(e, r, curMap, label);
        } catch (err) {
          log(`  ${label}: ${err.message}`);
          onError(e, err);
          if (stop) break;
        }
      }
    };
    // fracture scan, most overdue group first, with the reserve plus whatever is left over
    let scanDone = 0, groupsDone = 0;
    const doneGroups = new Set();
    const runScan = async (limit) => {
      for (const list of dueGroups) {
        if (stop || scanDone >= limit) break;
        if (doneGroups.has(list)) continue;
        doneGroups.add(list);
        // A 429 that is waited out: the group's missing mods get a second go. Until 26 Dec 2026 the run went on with the
        // next group, so the first group after the limit lost its rare mods run after run (10 fractures without a price).
        let todo = list;
        for (let go = 0; go < 2; go++) {
          let failed = null, missing = todo;
          try {
            const g = await runGroupSearch(league, todo, curMap, async () => {
              if (scanDone >= limit || !(await canSearch())) return false;
              scanDone++; done++;
              return true;
            });
            groupsDone++;
            if (g.failed) { failed = g.failed; missing = todo.filter((_, j) => g.open.has(j)); }
            todo.forEach(([, e], j) => {
              const label = e.uses.map((u) => `${u.craft}/${u.role}`).join(", ");
              if (g.results[j]) applyResult(e, g.results[j], curMap, label);
              // searched, but no listing of this mod among the cheapest: not "never run" any more (that kept
              // fill mode on), its old price stays and it is due again by its age
              else if (g.tried[j]) e.attemptedAt = new Date().toISOString();
              if (g.failed && g.open.has(j)) onError(e, g.failed);
            });
            log(`    group ${g.label}: ${g.searches} searches, ${g.results.filter(Boolean).length}/${todo.length} priced`);
          } catch (err) {
            log(`  scan group ${list[0][1].uses[0].craft}…: ${err.message}`);
            failed = err;
            for (const [, e] of todo) onError(e, err);
          }
          if (failed?.status !== 429 || stop || !resumeAt || !missing.length) break;
          todo = missing;
        }
      }
    };
    for (const b of qualityQ) {
      const steps = [];
      let whole = true;
      try {
        for (const maxC of QUALITY_STEPS) {
          if (!(await canSearch())) { whole = false; break; }
          done++;
          const x = await searchQuality(league, b, maxC, curMap);
          steps.push(x);
          log(`  quality ${b.name} up to ${maxC}c: ${x.total} listed, ${x.rows.slice(0, 5).map(([q, c]) => `${q}% ${c}c`).join(", ") || "none"}`);
          if (x.rows.filter(([q]) => q >= QUALITY_TOP).length >= 5) break; // paying more gives nothing better
        }
        if (whole) quality.bases[b.key] = { at: new Date().toISOString(), steps };
      } catch (err) {
        log(`  quality ${b.name}: ${err.message}`);
        const x = quality.bases[b.key] = { ...quality.bases[b.key] };
        onError(x, err);
        x.triedAt = x.attemptedAt;
        delete x.attemptedAt;
      }
    }
    // New scan searches go first: when GGG's limit runs out mid-run the guide searches – refreshed every
    // run – lose least (13–14 Dec: the PoE 2 essence scan never ran because each run stopped earlier)
    // …but craft searches that never ran get the first 12: on 23 Dec 2026 new rows waited run after run behind a new scan.
    if (fill && neverScan) { const first = neverQ.slice(0, 12); await runGuide(first); await runScan(scanReserve); await runGuide(queue.filter((x) => !first.includes(x))); await runScan(scanDone + Math.max(0, budget - done)); }
    else { await runGuide(); await runScan(Math.max(scanReserve, budget - done)); }
    // what's left: guide searches past half their target age
    if (!stop && done < budget) await runGuide(extraQ, budget);
    log(`Scan: ${groupsDone} groups, ${scanDone} searches`);
    runInfo.done = done;
  }
  setTargetScale({ guide: guideScale });
  const health = checkHealth({ entries, profits: profitsAll, tradeUp: tradeUp && !!curMap, tradeError, run: runInfo, prevLog: prev?.healthLog || [] });
  log(`Health: ${health.summary.level}${health.summary.messages.length ? ` – ${health.summary.messages.join("; ")}` : ""}`);

  await writeFile(
    path.join(SITE_DATA, "trade.json"),
    JSON.stringify({ league, updatedAt: now, statsSource: STATS_SOURCE, tradeError, health: health.summary, healthLog: health.log, specErrors: errors, ...(P2 ? {} : { quality }), entries }),
  );
  await writeHistory({ league, now, divine, prices, bases, entries, crafts, prev: prevHistory });
  log("Done");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
