// Vaal scan: finds uniques worth Vaal Orbing for a corrupted implicit and writes data/vaal-scan.json.
// data/vaal.src.mjs turns the pairs it finds into Vaal entries, priced by update.mjs like any craft.
//
// A Vaal Orb gives a corrupted implicit 1/4 of the time, so the chance of one implicit is
// 1/4 × its weight / the slot's corrupted pool (RePoE). Most unique + implicit pairs lose money (the
// implicit is cheap on most uniques); the few that pay are specific pairs (e.g. Aurseize + Despair on Hit).
// Checking every pair would take ~750 trade searches per refresh, so this screens instead:
//
//   1. Candidates: uniques from poe.ninja that are cheap to buy uncorrupted (≤ MAX_BASE chaos) and
//      liquid (≥ MIN_LISTINGS listed). Uniques with variants (Impresence, Tombfist…) are skipped – the
//      searches can't pin a variant.
//   2. One screening search per unique: corrupted copies priced at least MARGIN × the break-even of its
//      most likely implicit (nothing cheaper can pay off). The implicit is read from the listings – a
//      stats filter over the whole pool is "too complex" for the trade API.
//   3. The cheapest 10 of those show which implicits sell high. A pair is kept when at least two copies
//      with that implicit are listed at MARGIN × that pair's own break-even or more.
//
// The kept pairs then get a proper (unfiltered) sell search in update.mjs, so the page shows the real
// cheapest price – the screening only nominates.
//
// It rotates: each run screens the uniques screened longest ago (most listed first) – at most VAAL_MAX
// of them, and it stops starting new ones once VAAL_SEARCHES trade searches are used.
//
//   node scripts/gen-vaal.mjs                 (downloads RePoE + poe.ninja, searches trade)
//   REPOE_DIR=path VAAL_MAX=10 node scripts/gen-vaal.mjs
//
// Environment: LEAGUE, VAAL_MAX (default 120), VAAL_MAX_MINUTES (default 40), VAAL_SEARCHES (default 60), REPOE_DIR,
//   VAAL_ONLY=name,name (screen just these – for testing).

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildQuery } from "./update.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILE = path.join(ROOT, "data", "vaal-scan.json");
const REPOE = "https://repoe-fork.github.io";
const NINJA = "https://poe.ninja/poe1/api";
const TRADE = "https://www.pathofexile.com/api/trade";
const UA = "poe-craft-ev/1.0 (static craft expected-value page; weekly Vaal scan)";

const VAAL_MAX = Number(process.env.VAAL_MAX || 120);
const MAX_MINUTES = Number(process.env.VAAL_MAX_MINUTES || 40);
const MAX_SEARCHES = Number(process.env.VAAL_SEARCHES || 60); // shares GGG's 600 per 6 h with the price updates
const MAX_BASE = 60; // chaos: a unique bought ~100 times per hit has to be cheap
const MIN_LISTINGS = 100; // enough uncorrupted copies to buy in bulk
const MARGIN = 1.5; // a pair must sell at 1.5 × its break-even to be worth a look
const ILVL = 84; // pools at a typical map-drop ilvl; implicits that need more get an ilvl-gated base search
const ROUNDS = 3; // screening rounds per unique (see step 1)
const SEARCH_SPACING_MS = 10_500;
const FETCH_SPACING_MS = 6_200;
const NINJA_TYPES = ["UniqueArmour", "UniqueAccessory", "UniqueWeapon", "UniqueJewel"];
// Item types the Vaal Orb can't give a normal corrupted implicit to, or that turn into another unique
const SKIP_TYPES = new Set(["Cluster Jewel", "Flask", undefined]);
const SKIP_NAMES = new Set(["Tear of Purity", "Voll's Vision", "Ventor's Gamble", "The Pariah"]);
const NO_SOCKETS = new Set(["Ring", "Amulet", "Belt", "Jewel", "Quiver"]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const round = (x) => Math.round(x * 100) / 100;

async function getJson(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { "User-Agent": UA, Accept: "application/json", ...(opts.headers || {}) } });
  if (!r.ok) { const e = new Error(`${r.status} ${url}`); e.status = r.status; e.headers = r.headers; throw e; }
  return { json: await r.json(), headers: r.headers };
}
async function repoe(name) {
  if (process.env.REPOE_DIR) return JSON.parse(await readFile(path.join(process.env.REPOE_DIR, `${name}.min.json`), "utf8"));
  return (await getJson(`${REPOE}/${name}.min.json`)).json;
}

// "+(1-2)% to maximum Fire Resistance" / "+1% to maximum Fire Resistance" / "+#% to ..." -> "#% to maximum fire resistance"
const norm = (t) => String(t).split("\n")[0].replace(/[+-]?\(?-?\d+(\.\d+)?(\s*-\s*-?\d+(\.\d+)?)?\)?/g, "#").replace(/^[+-]#/, "#").replace(/\s+/g, " ").trim().toLowerCase();

// rate limits: same rule as update.mjs – wait when a window is nearly full, stop near the 6-hour cap
const RATE = { search: { l: "", s: "" }, fetch: { l: "", s: "" } };
function note(kind, h) { RATE[kind].l = h.get("x-rate-limit-ip") || RATE[kind].l; RATE[kind].s = h.get("x-rate-limit-ip-state") || RATE[kind].s; }
function rateWait(kind) {
  const lim = RATE[kind].l.split(",").filter(Boolean).map((x) => x.split(":").map(Number));
  const st = RATE[kind].s.split(",").filter(Boolean).map((x) => x.split(":").map(Number));
  let wait = 0;
  for (const [max, period] of lim) {
    const used = st.find(([, p]) => p === period)?.[0] ?? 0;
    if (used < max - 1) continue;
    if (period >= 3600) return Infinity;
    wait = Math.max(wait, Math.ceil((period / max) * 1000) + 1000);
  }
  return wait;
}

async function main() {
  // league
  const { json: idx } = await getJson(`${NINJA}/data/index-state`);
  const leagues = idx.economyLeagues || [];
  const league = process.env.LEAGUE
    ? leagues.find((x) => x.name.toLowerCase() === process.env.LEAGUE.toLowerCase())?.name
    : leagues.find((x) => !/^(standard|hardcore)$|^hardcore |hc/i.test(x.name) && !x.isPrivate)?.name;
  if (!league) throw new Error("No league");
  log(`League ${league}`);

  const [mods, bases, version] = await Promise.all([
    repoe("mods"), repoe("base_items"),
    process.env.REPOE_DIR ? Promise.resolve(process.env.REPOE_VERSION || "local") : fetch(`${REPOE}/version.txt`).then((r) => r.text()),
  ]);
  const corrupted = Object.entries(mods).filter(([, m]) => m.generation_type === "corrupted" && m.required_level <= 100);

  // trade: implicit stat ids by normalised text, currency values
  const { json: stats } = await getJson(`${TRADE}/data/stats`);
  const implicitIds = {};
  for (const g of stats.result) for (const e of g.entries) if (e.type === "implicit" && !implicitIds[norm(e.text)]) implicitIds[norm(e.text)] = { id: e.id, text: e.text };
  const { json: cur } = await getJson(`${NINJA}/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=Currency`);
  const ninjaChaos = Object.fromEntries((cur.items || []).map((i) => [i.name, (cur.lines || []).find((l) => l.id === i.id)?.primaryValue]));
  const divine = round(1 / cur.core.rates.divine);
  const vaalC = ninjaChaos["Vaal Orb"] ?? 1;
  const { json: stat } = await getJson(`${TRADE}/data/static`);
  const curMap = { chaos: 1, divine };
  for (const g of stat.result) for (const e of g.entries) if (ninjaChaos[e.text] != null && !curMap[e.id]) curMap[e.id] = ninjaChaos[e.text];

  // the previous scan: rotation, and the pairs found so far
  let prev = { screened: {}, pairs: [] };
  try { prev = JSON.parse(await readFile(FILE, "utf8")); } catch { /* first run */ }
  if (prev.league && prev.league !== league) prev = { screened: {}, pairs: [] };
  // A unique with a pair stays a candidate even once its price passes MAX_BASE (the cap only keeps
  // the screening cheap; the page prices the craft with the real base price).
  const hasPair = new Set(prev.pairs.map((p) => p.name));

  // candidates
  const lines = [];
  for (const t of NINJA_TYPES) {
    const { json } = await getJson(`${NINJA}/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${t}`);
    lines.push(...json.lines);
  }
  const byName = {};
  for (const l of lines) if (!l.mutatedModifiers?.length && !(l.links >= 5)) (byName[l.name] ||= []).push(l);
  let variants = 0, noPool = 0;
  const cands = [];
  for (const [name, ls] of Object.entries(byName)) {
    if (ls.length > 1) { variants++; continue; }
    const l = ls[0];
    if (SKIP_NAMES.has(name) || SKIP_TYPES.has(l.itemType) || (l.chaosValue > MAX_BASE && !hasPair.has(name)) || (l.listingCount || 0) < MIN_LISTINGS) continue;
    const b = Object.values(bases).find((x) => x.name === l.baseType && x.release_state !== "unreleased");
    if (!b) { noPool++; continue; }
    const tags = new Set(b.tags);
    // a corrupted copy the Vaal left alone keeps its own implicit – don't mistake it for a corrupted one
    const own = new Set((l.implicitModifiers || []).map((m) => norm(m.text)));
    const pool = [];
    for (const [id, m] of corrupted) {
      if (m.domain !== b.domain || m.required_level > ILVL || own.has(norm(m.text))) continue;
      const sw = m.spawn_weights.find((x) => tags.has(x.tag)); // RePoE: the first matching tag decides
      if (!sw || sw.weight <= 0) continue;
      const trade = implicitIds[norm(m.text)];
      pool.push({ mod: id, type: m.type, text: m.text, weight: sw.weight, level: m.required_level, tradeId: trade?.id, tradeText: trade?.text });
    }
    const W = pool.reduce((s, x) => s + x.weight, 0);
    const tradable = pool.filter((x) => x.tradeId);
    if (!W || !tradable.length) { noPool++; continue; }
    cands.push({ name, type: l.baseType, slot: l.itemType, basePrice: l.chaosValue, baseListings: l.listingCount, sockets: !NO_SOCKETS.has(l.itemType), W, pool: tradable });
  }
  log(`${cands.length} candidate uniques (≤${MAX_BASE}c, ≥${MIN_LISTINGS} listed); ${variants} with variants and ${noPool} without a pool skipped`);

  // rotation
  const only = process.env.VAAL_ONLY ? new Set(process.env.VAAL_ONLY.split(",")) : null; // testing: these uniques only
  const queue = cands.filter((c) => !only || only.has(c.name)).sort((a, b) => (prev.screened[a.name]?.at || "").localeCompare(prev.screened[b.name]?.at || "") || b.baseListings - a.baseListings).slice(0, VAAL_MAX);

  const screened = { ...prev.screened };
  // A pair is replaced only when its unique is screened again in full – a run that stops early (search
  // budget, time, an error) keeps the pairs of the uniques it didn't reach.
  const pairs = prev.pairs.filter((p) => cands.some((c) => c.name === p.name));
  const deadline = Date.now() + MAX_MINUTES * 60_000;
  let done = 0, searches = 0, lastSearch = 0, lastFetch = 0;
  // one trade search, spaced and rate-limited like update.mjs; a 429 or a full 6-hour window stops the run
  async function search(body) {
    const w = rateWait("search");
    if (w === Infinity) throw Object.assign(new Error("6-hour search limit nearly used up"), { stop: true });
    await sleep(Math.max(w, SEARCH_SPACING_MS - (Date.now() - lastSearch)));
    lastSearch = Date.now();
    searches++;
    const r = await fetch(`${TRADE}/search/${encodeURIComponent(league)}`, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    note("search", r.headers);
    if (r.status === 429) throw Object.assign(new Error(`429 (retry-after ${r.headers.get("retry-after")} s)`), { stop: true });
    if (!r.ok) throw new Error(`search ${r.status}: ${(await r.text()).slice(0, 150)}`);
    return r.json();
  }
  async function fetchListings(s, n) {
    const out = [];
    for (let i = 0; i < Math.min(n, s.result.length); i += 10) {
      const fw = rateWait("fetch");
      if (fw === Infinity) throw Object.assign(new Error("fetch limit nearly used up"), { stop: true });
      await sleep(Math.max(fw, FETCH_SPACING_MS - (Date.now() - lastFetch)));
      lastFetch = Date.now();
      const { json: f, headers } = await getJson(`${TRADE}/fetch/${s.result.slice(i, i + 10).join(",")}?query=${s.id}`);
      note("fetch", headers);
      out.push(...(f.result || []));
    }
    return out;
  }

  for (const c of queue) {
    if (Date.now() > deadline) { log(`Time limit reached after ${done} uniques`); break; }
    if (searches >= MAX_SEARCHES) { log(`Search budget of ${MAX_SEARCHES} used after ${done} uniques`); break; }
    const cost = c.basePrice + vaalC;
    const best = Math.max(...c.pool.map((x) => x.weight));
    const priceMin = Math.ceil(MARGIN * cost / (0.25 * best / c.W));
    const common = { name: c.name, type: c.type, rarity: "unique", corrupted: true, mutated: false, maxLinks: c.sockets ? 4 : undefined };
    try {
      // 1. screening: corrupted copies above the lowest break-even (no implicit filter: a stats group
      //    with the whole pool is "too complex" for trade – the listings show their implicits). Hopeful asks
      //    for cheap implicits can fill the first 20, so up to ROUNDS rounds each leave out the implicits
      //    already seen (e.g. Aurseize: Punishment/Weakness asks at 24 div hide Despair at 30 div).
      const seen = {};
      const seenIds = new Set(); // every implicit stat id in the listings – the next round leaves them out
      let s = null, total = 0;
      for (let round = 0; round < ROUNDS; round++) {
        s = await search(buildQuery({ ...common, priceMin, notMods: [...seenIds].slice(0, 15) }));
        if (!round) { total = s.total ?? 0; done++; }
        if (!s.result?.length) break;
        const listings = await fetchListings(s, 20);
        let fresh = 0;
        for (const l of listings) {
          const pr = l?.listing?.price;
          if (!pr || curMap[pr.currency] == null) continue;
          const chaos = pr.amount * curMap[pr.currency];
          if (process.env.VAAL_DEBUG) log(`    ${Math.round(chaos)}c`, JSON.stringify(l.item?.implicitMods), l.item?.ilvl);
          // implicitMods: { description, hash: "stat.implicit.stat_…" } (older answers: plain strings)
          for (const m of l.item?.implicitMods || []) {
            const id = typeof m === "object" ? String(m.hash || "").replace(/^stat\./, "") : "";
            const text = typeof m === "string" ? m : m.description || m.text || "";
            if (id && !seenIds.has(id)) { seenIds.add(id); fresh++; }
            const x = c.pool.find((y) => (id && y.tradeId === id) || norm(y.text) === norm(text));
            if (!x) continue;
            if (id) x.tradeId = id; // the listing's own id wins (some texts have several stat ids)
            (seen[x.mod] ||= []).push(chaos);
          }
        }
        if ((s.total ?? 0) <= listings.length || !fresh) break; // saw them all, or nothing new to leave out
      }
      // 2. nominees: implicits seen at least twice at MARGIN × their own break-even (most seen first, max 4)
      const nominees = Object.entries(seen).map(([mod, prices]) => {
        const x = c.pool.find((y) => y.mod === mod);
        const p = 0.25 * x.weight / c.W;
        return { x, p, breakEven: cost / p, prices: prices.sort((a, b) => a - b) };
      }).filter((n) => n.prices.length >= 2 && n.prices[1] >= MARGIN * n.breakEven)
        .sort((a, b) => b.prices.length - a.prices.length).slice(0, 4);
      // 3. check: the screening only saw copies above a price floor. Count the copies with this implicit
      //    below MARGIN × break-even – two or more there (e.g. Aegis Aurora + max res from 1 div while some
      //    ask 60 div) means it doesn't pay. A count needs no fetch.
      const hits = [], misses = [], found = [];
      for (const n of nominees) {
        const v = await search(buildQuery({ ...common, mods: [{ id: n.x.tradeId }], priceMax: Math.floor(MARGIN * n.breakEven) }));
        if ((v.total ?? 0) >= 2) { misses.push(`${n.x.type} (${v.total} cheaper)`); continue; }
        hits.push(n.x.type);
        found.push({
          name: c.name, type: c.type, slot: c.slot, sockets: c.sockets, basePrice: c.basePrice, baseListings: c.baseListings,
          mod: n.x.mod, modType: n.x.type, text: n.x.tradeText, tradeId: n.x.tradeId, weight: n.x.weight, pool: c.W, level: n.x.level, p: round(n.p * 1e6) / 1e6,
          breakEven: round(n.breakEven), seen: n.prices.slice(0, 5).map(round), cheaper: v.total ?? 0, at: new Date().toISOString(),
        });
      }
      for (let i = pairs.length - 1; i >= 0; i--) if (pairs[i].name === c.name) pairs.splice(i, 1);
      pairs.push(...found);
      screened[c.name] = { at: new Date().toISOString(), total, min: priceMin, hits };
      log(`  ${c.name} (${c.slot}, ${c.basePrice}c): ${total} corrupted ≥ ${priceMin}c${hits.length ? ` → ${hits.join(", ")}` : ""}${misses.length ? ` · not: ${misses.join(", ")}` : ""}`);
    } catch (e) {
      log(`  ${c.name}: ${e.message}`);
      if (e.stop) break;
    }
  }

  pairs.sort((a, b) => b.seen[1] / b.breakEven - a.seen[1] / a.breakEven);
  const covered = cands.filter((c) => screened[c.name]).length;
  await writeFile(FILE, JSON.stringify({ source: `RePoE ${version.trim()}`, league, generatedAt: new Date().toISOString(), candidates: cands.length, covered, screened, pairs }, null, 1));
  log(`vaal-scan.json: ${pairs.length} pairs; ${covered}/${cands.length} uniques screened so far (${done} this run, ${searches} searches)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
