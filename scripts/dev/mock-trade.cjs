// Usage (Node 17: add --experimental-fetch): MOCK_STATS=<saved trade stats.json> [MOCK_LIMITS=5:10:60,...] [MOCK_429=<n>: the nth search gets a 429] GAME=poe2 PREV_TRADE_URL=… \
//   node -r ./scripts/dev/mock-trade.cjs scripts/update.mjs   – in a copy of the repo
// Dry-run preload: answers every pathofexile.com call locally (never touches GGG) and makes sleeps instant
// on a virtual clock, so the trade queue and rate waits run end to end in seconds.
const fs = require("fs");
const realNow = Date.now.bind(Date); let off = 0;
Date.now = () => realNow() + off;
const realST = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms = 0, ...a) => { if (ms > 50 && /update\.mjs/.test(new Error().stack)) { off += ms; return realST(fn, 0, ...a); } return realST(fn, ms, ...a); };
const LIMITS = process.env.MOCK_LIMITS || "5:10:60,15:60:300,30:300:1800";
const lim = LIMITS.split(",").map((x) => x.split(":").map(Number));
const calls = []; let over = 0, n = 0, refused = 0, biggest = 0;
// MOCK_MAX_FILTERS=<n>: more stat filters than this get GGG's "too complex" answer. MOCK_LISTINGS=1: every mod asked for has 8
// listings at a price of its own, so the dear mods hide behind the cheap ones. MOCK_CRAFTED=<n>: the n cheapest of each have a crafted mod.
const MAXF = Number(process.env.MOCK_MAX_FILTERS || 0), LISTED = new Map();
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
function listingsFor(q) {
  const any = (q.stats || []).find((g) => g.type === "count") || (q.stats || [])[0];
  const out = [];
  for (const f of any?.filters || []) for (let i = 0; i < 8; i++) {
    const id = `${hash(f.id + JSON.stringify(q.type || q.filters.type_filters))}x${i}`, v = f.value?.min ?? 1;
    const [kind] = f.id.split("."), line = { description: `${v} mod`, hash: `stat.${f.id}`, mods: [{ tier: "P1", magnitudes: [{ min: String(v), max: String(v) }] }] };
    LISTED.set(id, { id, listing: { indexed: new Date(realNow()).toISOString(), price: { amount: 1 + (hash(f.id) % 200) + i, currency: "divine" } }, item: { id, baseType: q.type || "Mock Base", ilvl: 82, [`${kind}Mods`]: [line], ...(process.env.MOCK_CRAFTED && i < Number(process.env.MOCK_CRAFTED) ? { craftedMods: [{ description: "crafted", hash: "stat.crafted.stat_1" }] } : {}) } });
    out.push(id);
  }
  return out.sort((a, b) => LISTED.get(a).listing.price.amount - LISTED.get(b).listing.price.amount);
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (!u.includes("pathofexile.com")) return realFetch(url, opts);
  const json = (o, h = {}) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json", ...h } });
  if (u.includes("/data/stats")) return json(JSON.parse(fs.readFileSync(process.env.MOCK_STATS, "utf8")));
  if (u.includes("/data/static")) return json({ result: [{ id: "Currency", entries: [{ id: "chaos", text: "Chaos Orb" }, { id: "exalted", text: "Exalted Orb" }, { id: "divine", text: "Divine Orb" }] }] });
  if (u.includes("/search")) {
    const t = Date.now(); calls.push(t); n++;
    const st = lim.map(([m, p]) => [calls.filter((c) => t - c < p * 1000).length, m, p]);
    if (n === Number(process.env.MOCK_429)) { console.error(`MOCK 429 on purpose at search ${n}`); return new Response("{}", { status: 429, headers: { "retry-after": "600", "x-rate-limit-ip": LIMITS } }); }
    if (st.some(([c, m]) => c > m)) { over++; console.error(`MOCK 429 at search ${n}`); return new Response("{}", { status: 429, headers: { "retry-after": "60", "x-rate-limit-ip": LIMITS, "x-rate-limit-ip-state": st.map(([c, , p]) => `${c}:${p}:60`).join(",") } }); }
    const q = JSON.parse(opts.body).query, nf = (q.stats || []).reduce((a, g) => a + g.filters.length, 0);
    if (MAXF && nf > MAXF) { refused++; return new Response(JSON.stringify({ error: { code: 2, message: "Query is too complex. Please reduce the amount of filters used." } }), { status: 400, headers: { "x-rate-limit-ip": LIMITS } }); }
    biggest = Math.max(biggest, nf);
    // sorted by quality (PoE 1 bases to fracture): ten listings from 28% down, 11–20 chaos
    const byQuality = JSON.parse(opts.body).sort?.quality ? Array.from({ length: 10 }, (_, i) => { const id = `q${hash(q.type)}x${i}`; LISTED.set(id, { id, listing: { indexed: new Date(realNow()).toISOString(), price: { amount: 20 - i, currency: "chaos" } }, item: { id, baseType: q.type, ilvl: 86, properties: [{ name: "Quality", values: [[`+${28 - (i >> 1)}%`, 1]] }] } }); return id; }) : null;
    const ids = byQuality || (process.env.MOCK_LISTINGS ? listingsFor(q) : []);
    return json({ id: "mock" + n, result: ids.slice(0, 100), total: ids.length }, { "x-rate-limit-ip": LIMITS, "x-rate-limit-ip-state": st.map(([c, , p]) => `${c}:${p}:0`).join(",") });
  }
  if (u.includes("/fetch/")) return json({ result: u.split("/fetch/")[1].split("?")[0].split(",").map((id) => LISTED.get(id)).filter(Boolean) }, { "x-rate-limit-ip": "12:4:10,16:12:300", "x-rate-limit-ip-state": "1:4:0,1:12:0" });
  throw new Error("mock: unexpected " + u);
};
process.on("exit", () => console.error(`MOCK: ${n} searches, ${over} over the limit, ${refused} too complex, biggest sent ${biggest}, virtual time ${Math.round(off / 1000)} s`));
