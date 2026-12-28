// Turns data/crafts.src.mjs into site/data/crafts.json – or, with GAME=poe2, data/poe2/crafts.src.mjs
// into site/data/poe2/crafts.json.
// With --check <stats.json> it also verifies that every trade spec can be translated
// (PoE 2: stats from https://www.pathofexile.com/api/trade2/data/stats).
import { writeFile, readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildQuery, setStats, usedStats } from "./update.mjs";
import { oddsKey } from "./odds-key.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SUB = process.env.GAME === "poe2" ? ["poe2"] : [];
const { crafts, recipes, fallbackPrices } = await import(new URL(`../data/${SUB.map((x) => x + "/").join("")}crafts.src.mjs`, import.meta.url));

const ids = new Set();
for (const c of crafts) {
  if (ids.has(c.id)) throw new Error(`Duplicate id: ${c.id}`);
  ids.add(c.id);
  c.methods.forEach((m, i) => (m.id ||= `m${i}`));
}
for (const c of crafts) for (const u of c.usedBy || []) if (!ids.has(u)) throw new Error(`${c.id}: usedBy unknown craft ${u}`);

// Guide crafts that start from a hand-picked fractured base follow that base's tier: T1 by default,
// and a "<id>@T2" variant (base search and finished-item search at T2+) for the page's tier switch.
{
  const byId = Object.fromEntries(crafts.map((c) => [c.id, c]));
  const variants = [];
  for (const f of crafts.filter((c) => c.group === "Fractured" && !c.scan && !c.variantOf)) {
    const fm = f.sell.mods[0];
    const v = byId[`${f.id}@T2`];
    for (const gid of f.usedBy || []) {
      const link = (craft, min) => {
        let n = 0;
        for (const m of craft.methods) for (const x of m.base?.trade?.mods || []) {
          if (x.kind === "fractured" && x.text === fm.text) { x.min = min; m.base.fracturedFrom = f.id; n++; }
        }
        return n;
      };
      const g = byId[gid];
      if (!link(g, fm.min)) continue;
      g.tierFrom = f.id;
      if (v) {
        const gv = structuredClone(g);
        gv.id = `${g.id}@T2`;
        gv.variantOf = g.id;
        gv.name = `${g.name} (T2+ base)`;
        link(gv, v.sell.mods[0].min);
        variants.push(gv);
      }
    }
  }
  crafts.push(...variants);
}

// Fractured bases (both games) are made by filling an item to 4 mods and fracturing it, so a base for
// sale has 4 mods; a finished item has 5–6 (an open affix is a selling point). Without this cap the
// cheapest listing could be a 40+ div finished item when no cheap bases were up (owner, 21 Dec 2026:
// max 4, not 5). Bases bought for guide crafts get the same cap, so the two stay one search.
for (const c of crafts) {
  if (c.group === "Fractured" && c.sell) c.sell.maxMods = 4;
  for (const m of c.methods) if (m.base?.fracturedFrom && m.base.trade) m.base.trade.maxMods = 4;
}

// A gear craft that starts from a fractured base keeps that mod, so the finished-item search
// requires it too – as a normal or fractured mod (either counts).
for (const c of crafts) {
  if (c.group !== "Gear" || !c.sell) continue;
  c.sell.anyKind ||= [];
  for (const x of (c.sell.mods || []).filter((x) => x.kind === "fractured")) c.sell.anyKind.push({ text: x.text, min: x.min, max: x.max });
  if (c.sell.mods) c.sell.mods = c.sell.mods.filter((x) => x.kind !== "fractured");
  for (const m of c.methods) for (const mod of m.base?.trade?.mods || []) {
    if (mod.kind !== "fractured") continue;
    c.sell.anyKind ||= [];
    // the base's mod is at least as good on the finished item, so keep the stricter (base) minimum
    const dup = c.sell.anyKind.find((x) => x.text === mod.text);
    if (dup) { if (mod.min != null) dup.min = Math.max(dup.min ?? mod.min, mod.min); }
    else c.sell.anyKind.push({ text: mod.text, min: mod.min, max: mod.max });
  }
}

// Replace estimated chances with odds computed from game data (data/odds.json, see compute-odds.mjs)
let oddsFile = { odds: {} };
try { oddsFile = JSON.parse(await readFile(path.join(ROOT, "data", ...SUB, "odds.json"), "utf8")); } catch {}
let applied = 0;
for (const c of crafts) for (const m of c.methods) for (const s of m.stages) {
  const o = s.odds && oddsFile.odds[oddsKey(s.odds)];
  if (o && o.p > 0) {
    s.chance = o.p; s.est = false; s.computed = `${oddsFile.source}: ${o.note}`; applied++;
    // e.g. the Orbs of Annulment an attempt uses on average to free affix slots
    for (const [item, n] of o.extraCost || []) s.cost = [...s.cost.filter(([x]) => x !== item), [item, n]];
  }
  delete s.odds;
}
console.log(`odds applied: ${applied}`);

const out = { generatedAt: new Date().toISOString(), recipes, fallbackPrices, crafts };
await mkdir(path.join(ROOT, "site", "data", ...SUB), { recursive: true });
await writeFile(path.join(ROOT, "site", "data", ...SUB, "crafts.json"), JSON.stringify(out, null, 1));
console.log(`${SUB.length ? "poe2/" : ""}crafts.json: ${crafts.length} entries`);

const checkIdx = process.argv.indexOf("--check");
if (checkIdx > 0) {
  setStats(JSON.parse(await readFile(process.argv[checkIdx + 1], "utf8")));
  let bad = 0;
  for (const c of crafts) {
    const specs = [...(c.sell ? [["sell", c.sell]] : []), ...(c.mid ? [["mid", c.mid]] : []), ...(c.floor ? [["floor", c.floor]] : []), ...c.methods.filter((m) => m.base?.trade).map((m) => [`base:${m.id}`, m.base.trade])];
    for (const [role, spec] of specs) {
      try {
        buildQuery(spec);
      } catch (e) {
        bad++;
        console.log(`ERROR ${c.id} ${role}: ${e.message}`);
      }
    }
  }
  // Every cost item must be a recipe, a poe.ninja name or a fallback price
  const known = new Set(Object.keys(recipes).concat(Object.keys(fallbackPrices)));
  const items = new Set();
  for (const c of crafts) for (const m of c.methods) for (const s of m.stages) for (const [it] of s.cost) if (!known.has(it)) items.add(it);
  for (const r of Object.values(recipes)) for (const [it] of r) items.add(it);
  console.log(`Specs with errors: ${bad}`);
  // The ids the specs use – update.mjs falls back to them when trade's stat list can't be fetched
  const statFile = path.join(ROOT, "data", ...SUB, "trade-stat-ids.json");
  await writeFile(statFile, JSON.stringify(usedStats(), null, 1) + "\n");
  console.log(`${path.relative(ROOT, statFile)}: ${Object.keys(usedStats()).length} stat ids`);
  await writeFile(path.join(ROOT, ".items-used.json"), JSON.stringify([...items].sort(), null, 1));
}
