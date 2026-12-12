// Computes crafting odds from real mod weights (RePoE game data) and writes data/odds.json.
// Mod weights only change with game patches, so run this after a patch, not on every price update:
//   node scripts/compute-odds.mjs                  (downloads RePoE)
//   REPOE_DIR=path node scripts/compute-odds.mjs   (uses local mods.json, base_items.json, fossils.json, essences.json)
//   ONLY_MISSING=1 node scripts/compute-odds.mjs   (keeps data/odds.json entries, computes only new specs)
//
// Odds specs (attached to a stage as `odds` in data/*.src.mjs):
//   { kind: "alt", base, ilvl, target | anyOf: [targets], influences? } – Alt (+Aug when needed) hits the target (or any of anyOf)
//   { kind: "fossil", base, ilvl, fossils, targets, fracture? } – one fossil reroll hits every target;
//                                                                with fracture:true one target must also be the fractured mod
//   { kind: "reforge", base, ilvl, tag, targets, influences? }  – Harvest "reforge with a <tag> modifier" hits every target
//   { kind: "essence", base, ilvl, essence, targets, influences? } – essence reroll hits every target
//   { kind: "magic", base, ilvl, prefix: target, suffix: target } – magic item (e.g. a flask): alt spam,
//       and an Aug when an alt gives only one of the two. p per alt = a × b (a, b = each target's weight
//       share on its side); an alt gives one mod half the time, either side, so ¼ × (a + b) Augs per alt.
//   { kind: "regal", base, ilvl, target, exclude? } – a Regal on a magic item adds the target: its weight
//       share among the mods that can still roll (exclude: a mod-type prefix the item already has one of,
//       e.g. "AfflictionNotable" – a small cluster takes one notable).
//   Any kind also takes tags: [extra base tags], e.g. a cluster jewel's enchant tag
//       ("affliction_reservation_efficiency_small"), and rerolls take oneOf: "<mod-type prefix>" – at most
//       one mod of those types (one notable on a small cluster).
//   { kind: "annulAug", base, ilvl, target } – a magic item with the wanted prefix and a bad suffix:
//       annul (½ removes the prefix and the item is lost), Aug for the target suffix, repeat. Per item:
//       p = b / (1 + b), 2 / (1 + b) annuls and 1 / (1 + b) Augs.
// target = { stat: "<RePoE stat id>", min: <value>, type?: "<RePoE mod type>" }; `target` is shorthand for `targets: [target]`.
// type limits the hit to one mod group (e.g. the % defence + stun recovery hybrid, not the pure % mod).
// influences: ["shaper" | "elder" | "crusader" | "redeemer" | "hunter" | "warlord"] adds those influenced mods to the pool.
// Rerolls (fossil / reforge / essence) also take:
//   keep: { type: "<RePoE mod type>" } – a fractured mod already on the item: it stays, takes its prefix/suffix
//         slot and counts towards the item's 4–6 mods, and nothing of its group can roll
//   open: { prefix: n, suffix: n } – the roll only counts when at least that many prefixes/suffixes stay
//         free, e.g. for a following Harvest "Add" (needs a free prefix) or a bench metamod (needs a free suffix)
//   annul: true – a hit without the free slots is annulled (random non-fractured mod) until the slots are
//         free; an annul that removes a target mod loses the attempt. The average number of Orbs of
//         Annulment per attempt is returned as extraCost and added to the stage's cost.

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
const AFFIX_CAP = { item: 3, jewel: 2, abyss_jewel: 2, affliction_jewel: 2 };
const INFLUENCE_TAG = { shaper: "shaper", elder: "elder", crusader: "crusader", redeemer: "eyrie", hunter: "basilisk", warlord: "adjudicator" };
const SLOT_TAGS = ["shield", "helmet", "gloves", "boots", "body_armour", "amulet", "ring", "belt", "quiver", "bow", "wand", "sceptre", "rune_dagger", "dagger", "claw", "staff", "warstaff",
  "2h_sword", "2h_axe", "2h_mace", "sword", "axe", "mace"];

async function load(name) {
  if (process.env.REPOE_DIR) return JSON.parse(await readFile(path.join(process.env.REPOE_DIR, `${name}.json`), "utf8"));
  const r = await fetch(`${REPOE}/${name}.min.json`);
  if (!r.ok) throw new Error(`RePoE ${name}: ${r.status}`);
  return r.json();
}

function rollFraction(mod, target) {
  // Chance that the mod rolls target.stat >= target.min (0 if the mod does not have the stat)
  if (target.type && mod.type !== target.type) return 0;
  const s = mod.stats.find((x) => x.id === target.stat);
  if (!s) return 0;
  const min = target.min ?? -Infinity;
  if (s.max < min) return 0;
  if (s.min >= min) return 1;
  return (s.max - min + 1) / (s.max - s.min + 1);
}

function main(data, keep = {}) {
  const { mods, bases, fossils, essences } = data;
  const fossilByName = Object.fromEntries(Object.values(fossils).map((f) => [f.name, f]));
  const essenceByName = Object.fromEntries(Object.values(essences).map((e) => [e.name, e]));
  const baseByName = {};
  for (const b of Object.values(bases)) if (!baseByName[b.name] && b.release_state !== "unreleased") baseByName[b.name] = b;

  const poolCache = {};
  function pool(baseName, ilvl, influences = [], extraTags = []) {
    const key = `${baseName}|${ilvl}|${influences.join(",")}|${extraTags.join(",")}`;
    if (poolCache[key]) return poolCache[key];
    const b = baseByName[baseName];
    if (!b) throw new Error(`Unknown base ${baseName}`);
    const tags = new Set([...b.tags, ...extraTags]);
    const slot = SLOT_TAGS.find((t) => b.tags.includes(t));
    for (const inf of influences) {
      if (!INFLUENCE_TAG[inf] || !slot) throw new Error(`Can't add ${inf} influence to ${baseName}`);
      tags.add(`${slot}_${INFLUENCE_TAG[inf]}`);
    }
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

  const targetsOf = (o) => o.targets || [o.target];

  function alt(o) {
    const p = pool(o.base, o.ilvl, o.influences, o.tags);
    let best = 0, side = null;
    for (const s of ["prefix", "suffix"]) {
      const W = p.mods.filter((x) => x.m.generation_type === s).reduce((a, x) => a + x.w, 0);
      const hit = p.mods.filter((x) => x.m.generation_type === s).reduce((a, x) => a + x.w * Math.max(...(o.anyOf || [o.target]).map((t) => rollFraction(x.m, t))), 0);
      if (W && hit / W > best) { best = hit / W; side = s; }
    }
    return { p: best, note: `alt+aug: weight share among ${side}es` };
  }

  // Weight share of the mods on one side that roll the target
  function share(o, side, t) {
    const p = pool(o.base, o.ilvl, o.influences, o.tags);
    const list = p.mods.filter((x) => x.m.generation_type === side);
    const W = list.reduce((a, x) => a + x.w, 0);
    if (!W) throw new Error(`no ${side}es on ${o.base}`);
    return list.reduce((a, x) => a + x.w * rollFraction(x.m, t), 0) / W;
  }

  function magic(o) {
    const a = share(o, "prefix", o.prefix), b = share(o, "suffix", o.suffix);
    return { p: a * b, note: `alt+aug: prefix 1/${(1 / a).toFixed(1)} × suffix 1/${(1 / b).toFixed(1)} per alt`, extraCost: [["Orb of Augmentation", Number((0.25 * (a + b)).toFixed(4))]] };
  }

  function regal(o) {
    const p = pool(o.base, o.ilvl, o.influences, o.tags);
    const can = p.mods.filter((x) => !(o.exclude && x.m.type.startsWith(o.exclude)));
    const W = can.reduce((a, x) => a + x.w, 0);
    const hit = can.reduce((a, x) => a + x.w * rollFraction(x.m, o.target), 0);
    return { p: hit / W, note: `regal: weight share among the ${can.length} mods that can roll` };
  }

  function annulAug(o) {
    const b = share(o, "suffix", o.target);
    return { p: b / (1 + b), note: `annul + aug: suffix 1/${(1 / b).toFixed(1)}, half the annuls remove the prefix`, extraCost: [["Orb of Annulment", Number((2 / (1 + b)).toFixed(4))], ["Orb of Augmentation", Number((1 / (1 + b)).toFixed(4))]] };
  }

  // Monte Carlo rare reroll. `first` optionally forces/limits the first mod (essence or Harvest tag).
  function rare(o, { mult = [], first = null } = {}) {
    const p = pool(o.base, o.ilvl, o.influences, o.tags);
    const targets = targetsOf(o);
    const cand = p.mods.map(({ m, w }) => {
      let ww = w;
      for (const list of mult) for (const { tag, weight } of list) if ((m.implicit_tags || []).includes(tag)) ww *= weight / 100;
      const groups = new Set(m.groups);
      if (o.oneOf && m.type.startsWith(o.oneOf)) groups.add(`oneOf:${o.oneOf}`);
      return { m, w: ww, groups, hit: targets.map((t) => rollFraction(m, t)) };
    }).filter((x) => x.w > 0);
    const kind = p.base.domain === "item" ? "item" : "jewel";
    const counts = RARE_COUNTS[kind];
    const cap = AFFIX_CAP[p.base.domain] ?? 3;
    let kept = null;
    if (o.keep) {
      const km = p.mods.find((x) => x.m.type === o.keep.type)?.m;
      if (!km) throw new Error(`keep: no ${o.keep.type} mod on ${o.base}`);
      kept = { side: km.generation_type, groups: new Set(km.groups) };
    }
    // mulberry32 – a proper 32-bit PRNG (plain LCG math overflows double precision)
    const rnd = (() => { let a = 12345 >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
    const pick = (list) => {
      const W = list.reduce((a, x) => a + x.w, 0);
      if (!W) return null;
      let t = rnd() * W;
      for (const x of list) { if (t < x.w) return x; t -= x.w; }
      return list[list.length - 1];
    };
    let success = 0, annuls = 0;
    for (let i = 0; i < SIMS; i++) {
      let r = rnd(), n = counts[counts.length - 1][0];
      for (const [c, pc] of counts) { if (r < pc) { n = c; break; } r -= pc; }
      const used = new Set(); let pre = 0, suf = 0, picked = 0;
      const got = targets.map(() => false); const hitIdx = [];
      const rolled = []; // non-fractured mods on the item: { side, targets: number of targets it gave }
      if (kept) { kept.groups.forEach((g) => used.add(g)); kept.side === "prefix" ? pre++ : suf++; picked++; }
      for (let k = kept ? 1 : 0; k < n; k++) {
        let chosen;
        if (k === (kept ? 1 : 0) && first) chosen = first.fixed ? { m: first.fixed, groups: new Set(first.fixed.groups), hit: targets.map((t) => rollFraction(first.fixed, t)) } : pick(cand.filter(first.filter));
        else chosen = pick(cand.filter((x) => (x.m.generation_type === "prefix" ? pre < cap : suf < cap) && ![...x.groups].some((g) => used.has(g))));
        if (!chosen) break;
        chosen.groups.forEach((g) => used.add(g));
        chosen.m.generation_type === "prefix" ? pre++ : suf++;
        picked++;
        const entry = { side: chosen.m.generation_type, targets: 0 };
        chosen.hit.forEach((h, ti) => { if (!got[ti] && h && rnd() < h) { got[ti] = true; hitIdx.push(picked); entry.targets++; } });
        rolled.push(entry);
      }
      const isOpen = () => !o.open || (cap - pre >= (o.open.prefix || 0) && cap - suf >= (o.open.suffix || 0));
      let ok = got.every(Boolean);
      if (ok && !isOpen()) {
        if (!o.annul) ok = false;
        while (ok && !isOpen()) {
          const r = rolled.splice(Math.floor(rnd() * rolled.length), 1)[0];
          annuls++;
          r.side === "prefix" ? pre-- : suf--;
          if (r.targets) ok = false;
        }
      }
      if (ok && (!o.fracture || rnd() < 1 / picked)) success++;
    }
    const res = success / SIMS;
    if (o.annul) return { p: res, annulsPerAttempt: annuls / SIMS };
    return res;
  }

  // rare() returns a number, or { p, annulsPerAttempt } with annul:true – turn either into an odds result
  const result = (r, note) => typeof r === "number"
    ? { p: r, note }
    : { p: r.p, note: `${note}; annul to free slots (${r.annulsPerAttempt.toFixed(2)} annuls per attempt)`, extraCost: [["Orb of Annulment", Number(r.annulsPerAttempt.toFixed(3))]] };

  function fossil(o) {
    const mult = (o.fossils || []).map((n) => {
      const f = fossilByName[n];
      if (!f) throw new Error(`Unknown fossil ${n}`);
      return [...(f.positive_mod_weights || []), ...(f.negative_mod_weights || [])];
    });
    return result(rare(o, { mult }), `${SIMS.toLocaleString("en-US")} simulated ${mult.length ? "fossil" : "Chaos Orb"} rerolls`);
  }

  function reforge(o) {
    // Harvest "Reforge ... including a <tag> modifier": the first mod is drawn from mods with that tag
    const filter = (x) => (x.m.implicit_tags || []).includes(o.tag);
    return result(rare(o, { first: { filter } }), `${SIMS.toLocaleString("en-US")} simulated Harvest ${o.tag} reforges`);
  }

  function essence(o) {
    const e = essenceByName[o.essence];
    if (!e) throw new Error(`Unknown essence ${o.essence}`);
    const cls = baseByName[o.base].item_class;
    const modId = e.mods[cls];
    if (!modId || !mods[modId]) throw new Error(`${o.essence} has no mod for ${cls}`);
    return result(rare(o, { first: { fixed: mods[modId] } }), `${SIMS.toLocaleString("en-US")} simulated ${o.essence} rerolls (forces: ${mods[modId].text?.split("\n")[0]})`);
  }

  const specs = new Map();
  for (const c of crafts) for (const m of c.methods) for (const s of m.stages) if (s.odds) specs.set(oddsKey(s.odds), s.odds);
  const out = {};
  for (const [key, o] of specs) {
    if (keep[key]) { out[key] = keep[key]; continue; }
    try {
      const fn = { alt, fossil, reforge, essence, magic, annulAug, regal }[o.kind];
      if (!fn) throw new Error(`unknown kind ${o.kind}`);
      const r = fn(o);
      out[key] = { ...r, p: Number(r.p.toPrecision(4)) };
      const tg = (o.anyOf || (o.kind === "magic" ? [o.prefix, o.suffix] : targetsOf(o))).map((t) => `${t.stat}>=${t.min ?? "any"}`).join(o.anyOf ? " | " : " & ");
      console.log(`${(r.p ? `1/${(1 / r.p).toFixed(1)}` : "0").padEnd(10)} ${o.kind} ${o.base} ${(o.influences || []).join("+")} ${tg} ${(o.fossils || []).join("+")}${o.tag || ""}${o.essence || ""}`);
    } catch (e) {
      console.log(`ERROR ${key}: ${e.message}`);
    }
  }
  return out;
}

const [mods, bases, fossils, essences, version] = await Promise.all([
  load("mods"), load("base_items"), load("fossils"), load("essences"),
  process.env.REPOE_DIR ? Promise.resolve(process.env.REPOE_VERSION || "local") : fetch(`${REPOE}/version.txt`).then((r) => r.text()),
]);
const keep = process.env.ONLY_MISSING ? JSON.parse(await readFile(path.join(ROOT, "data", "odds.json"), "utf8")).odds : {};
const odds = main({ mods, bases, fossils, essences }, keep);
await writeFile(path.join(ROOT, "data", "odds.json"), JSON.stringify({ source: `RePoE ${version.trim()}`, generatedAt: new Date().toISOString(), odds }, null, 1));
console.log(`data/odds.json: ${Object.keys(odds).length} odds`);
