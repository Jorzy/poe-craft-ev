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
const calls = []; let over = 0, n = 0;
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
    return json({ id: "mock" + n, result: [], total: 0 }, { "x-rate-limit-ip": LIMITS, "x-rate-limit-ip-state": st.map(([c, , p]) => `${c}:${p}:0`).join(",") });
  }
  if (u.includes("/fetch/")) return json({ result: [] }, { "x-rate-limit-ip": "12:4:10,16:12:300", "x-rate-limit-ip-state": "1:4:0,1:12:0" });
  throw new Error("mock: unexpected " + u);
};
process.on("exit", () => console.error(`MOCK: ${n} searches, ${over} over the limit, virtual time ${Math.round(off / 1000)} s`));
