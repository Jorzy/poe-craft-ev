// Computes crafting odds from real mod weights (RePoE game data) and writes data/odds.json.
// Mod weights only change with game patches, so run this after a patch, not on every price update:
//   node scripts/compute-odds.mjs            (downloads RePoE)
//   REPOE_DIR=path node scripts/compute-odds.mjs   (uses local mods.json, base_items.json, fossils.json)
//
// Supported odds specs (attached to a stage as `odds` in data/*.src.mjs):
//   { kind: "alt", base, ilvl, target }                  – Alt (+Aug when needed) hits the target mod
//   { kind: "fossil", base, ilvl, fossils, target, fracture } – one fossil reroll; with fracture:true the
//                                                           target must also be the mod that gets fractured
// target = { stat: "<RePoE stat id>", min: <value> } – the roll must be at least `min`.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crafts } from "../data/crafts.src.mjs";
import { oddsKey } from "./odds-key.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPOE = "https://repoe-fork.github.io";
const SIMS = Number(process.env.SIMS || 80000);

// Rare mod-count distribution (community-measured): items 4/5/6 mods, jewels 3/4.
const RARE_COUNTS = { item: [[4, 8 / 12], [5, 3 / 12], [6, 1 / 12]], jewel: [[3, 0.5], [4, 0.5]] };
const AFFIX_CAP = { item: 3, jewel: 2, abyss_jewel: 2 };

async function load(name) {
  if (process.env.REPOE_DIR) return JSON.parse(await readFile(path.join(process.env.REPOE_DIR, `${name}.json`), "utf8"));
  const r = await fetch(`${REPOE}/${name}.min.json`);
  if (!r.ok) throw new Error(`RePoE ${name}: ${r.status}`);
  return r.json();
}


function rollFraction(mod, target) {
  // Chance that the mod rolls target.stat >= target.min (0 if the mod does not have the stat)
  const s = mod.stats.find((x) => x.id === target.stat);
  if (!s) return 0;
  const min = target.min ?? -Infinity;
  if (s.max < min) return 0;
  if (s.min >= min) return 1;
  return (s.max - min + 1) / (s.max - s.min + 1);
}

function main(data) {
  const { mods, bases, fossils } = data;
  const fossilByName = Object.fromEntries(Object.values(fossils).map((f) => [f.name, f]));
  const baseByName = {};
  for (const b of Object.values(bases)) if (!baseByName[b.name] && b.release_state !== "unreleased") baseByName[b.name] = b;

  const poolCache = {};
  function pool(baseName, ilvl) {
    const key = `${baseName}|${ilvl}`;
    if (poolCache[key]) return poolCache[key];
    const b = baseByName[baseName];
    if (!b) throw new Error(`Unknown base ${baseName}`);
    const tags = new Set(b.tags);
    const out = [];
    for (const m of Object.values(mods)) {
      if (m.domain !== b.domain || !["prefix", "suffix"].includes(m.generation_type)) continue;
      if (m.required_level > ilvl || m.is_essence_only) continue;
      const sw = m.spawn_weights.find((x) => tags.has(x.tag));
      if (!sw || sw.weight <= 0) continue;
      out.push({ m, w: sw.weight });
    }
    return (poolCache[key] = { base: b, mods: out });
  }

  function alt(o) {
    const p = pool(o.base, o.ilvl);
    let best = 0, side = null;
    for (const s of ["prefix", "suffix"]) {
      const W = p.mods.filter((x) => x.m.generation_type === s).reduce((a, x) => a + x.w, 0);
      const hit = p.mods.filter((x) => x.m.generation_type === s).reduce((a, x) => a + x.w * rollFraction(x.m, o.target), 0);
      if (W && hit / W > best) { best = hit / W; side = s; }
    }
    return { p: best, note: `alt+aug: weight share among ${side}es` };
  }

  function fossil(o) {
    const p = pool(o.base, o.ilvl);
    const mults = (o.fossils || []).map((n) => {
      const f = fossilByName[n];
      if (!f) throw new Error(`Unknown fossil ${n}`);
      return [...(f.positive_mod_weights || []), ...(f.negative_mod_weights || [])];
    });
    const cand = p.mods.map(({ m, w }) => {
      let ww = w;
      for (const list of mults) for (const { tag, weight } of list) if ((m.implicit_tags || []).includes(tag)) ww *= weight / 100;
      return { m, w: ww, groups: new Set(m.groups), hit: rollFraction(m, o.target) };
    }).filter((x) => x.w > 0);
    const kind = p.base.domain === "item" ? "item" : "jewel";
    const counts = RARE_COUNTS[kind];
    const cap = AFFIX_CAP[p.base.domain] ?? 3;
    let rngState = 12345;
    const rnd = () => ((rngState = (rngState * 1103515245 + 12345) >>> 0) / 4294967296);
    let success = 0;
    for (let i = 0; i < SIMS; i++) {
      let r = rnd(), n = counts[counts.length - 1][0];
      for (const [c, pc] of counts) { if (r < pc) { n = c; break; } r -= pc; }
      const used = new Set(); let pre = 0, suf = 0, hit = false, picked = 0;
      for (let k = 0; k < n; k++) {
        const ok = cand.filter((x) => (x.m.generation_type === "prefix" ? pre < cap : suf < cap) && ![...x.groups].some((g) => used.has(g)));
        const W = ok.reduce((a, x) => a + x.w, 0);
        if (!W) break;
        let t = rnd() * W, chosen = ok[ok.length - 1];
        for (const x of ok) { if (t < x.w) { chosen = x; break; } t -= x.w; }
        chosen.groups.forEach((g) => used.add(g));
        chosen.m.generation_type === "prefix" ? pre++ : suf++;
        picked++;
        if (!hit && rnd() < chosen.hit) hit = true;
      }
      if (hit && (!o.fracture || rnd() < 1 / picked)) success++;
    }
    return { p: success / SIMS, note: `${SIMS.toLocaleString("en-US")} simulated rerolls` };
  }

  const specs = new Map();
  for (const c of crafts) for (const m of c.methods) for (const s of m.stages) if (s.odds) specs.set(oddsKey(s.odds), s.odds);
  const out = {};
  for (const [key, o] of specs) {
    try {
      const r = o.kind === "alt" ? alt(o) : o.kind === "fossil" ? fossil(o) : null;
      if (!r) throw new Error(`unknown kind ${o.kind}`);
      out[key] = { ...r, p: Number(r.p.toPrecision(4)) };
      console.log(`${(r.p ? `1/${(1 / r.p).toFixed(1)}` : "0").padEnd(10)} ${o.kind} ${o.base} ${o.target.stat}>=${o.target.min ?? "any"} ${(o.fossils || []).join("+")}`);
    } catch (e) {
      console.log(`ERROR ${key}: ${e.message}`);
    }
  }
  return out;
}

const [mods, bases, fossils, version] = await Promise.all([
  load("mods"), load("base_items"), load("fossils"),
  process.env.REPOE_DIR ? Promise.resolve(process.env.REPOE_VERSION || "local") : fetch(`${REPOE}/version.txt`).then((r) => r.text()),
]);
const odds = main({ mods, bases, fossils });
await writeFile(path.join(ROOT, "data", "odds.json"), JSON.stringify({ source: `RePoE ${version.trim()}`, generatedAt: new Date().toISOString(), odds }, null, 1));
console.log(`data/odds.json: ${Object.keys(odds).length} odds`);
