// Generates site/data/poe2/tablets.json for the tablet guide (site/tablets.html): per tablet type the mods
// worth keeping that can actually roll on it (RePoE: prefix/suffix mods whose first matching spawn tag on the
// base has weight > 0 – mods that only exist on unique tablets are left out), their trade stat ids (for the
// price links) and stash-search regexes built from the mod texts.
//
// Regex: for every wanted mod the shortest piece of its text (letters and spaces, no numbers) that is in no
// other mod the tablet can roll, nor in its implicit, name or "uses remaining" line. Joined with | in quotes:
// "best" = the top mods only (short), "all" = every mod in the list.
//
// Mods only change with patches:
//   STATS=<trade2 /api/trade2/data/stats JSON> node scripts/gen-tablets2.mjs            (downloads RePoE PoE 2)
//   REPOE_DIR=<dir> STATS=<file> node scripts/gen-tablets2.mjs   (local mods.min.json + base_items.min.json)
// STATS is a saved copy of the trade stat list: never fetched here (no trade requests from this script).

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPOE = "https://repoe-fork.github.io/poe2";

// Wanted on every tablet: [RePoE mod id, note, best?]
const GENERIC = [
  ["TowerMapAdditionalModifier", "the money mod on any tablet – mappers pay for the extra map mod", true],
  ["TowerDroppedItemRarityIncrease1", "more loot from every map", true],
  ["TowerRarePackIncrease1", "more rares, more drops", true],
  ["TowerMonsterRarityIncrease1", "more magic/rare monsters", false],
  ["TowerPackSizeIncrease1", "more monsters", false],
  ["TowerMapDroppedMapsIncrease", "waystone sustain", false],
  ["TowerAdditionalExile1", "rogue exiles drop well", false],
  ["TowerExperienceGainIncrease1", "some sell to levellers", false],
];

// [tablet, line, best combo, [[mod id, note, best?]]]
const TABLETS = [
  ["Expedition Tablet", "the most valuable type (0.5.5 guides; Expedition is a top farm in 1.0)",
    "Verisium Remnant + Duplicate Runic Monsters (both suffixes, so the tablet must be rare), with Item Rarity or Rare Monsters as prefix. 0.5.5 guides: Remnant + extra map mod + rarity/rares sold for 150–300 div. Magic: Remnant + Item Rarity or Rare Monsters.", [
    ["TowerExpeditionChanceForVerisiumRemnant", "the jackpot suffix", true],
    ["TowerExpeditionChanceForTwinnedElites", "more runic monsters, more logbooks", true],
    ["TowerExpeditionLogbookIncrease", "logbooks are the Expedition income", true],
    ["TowerExpeditionAdditionalSentinels", "", false],
    ["TowerExpeditionFrozenBosses", "", false],
    ["TowerExpeditionExplosionRadius", "", false],
    ["TowerExpeditionRunicMonsters", "", false],
    ["TowerExpeditionIncreasedMonsterRarity", "", false],
  ]],
  ["Ritual Tablet", "second best in the 0.5.5 guides",
    "Additional rerolls + Omen chance (both suffixes, so rare): 50+ div in 0.5.5, rerolls alone ~25 div. Magic: rerolls or Omens + Item Rarity.", [
    ["TowerRitualAdditionalReroll", "more rerolls, more chances at omens", true],
    ["TowerRitualOmenChance", "omens are the Ritual jackpot", true],
    ["TowerRitualChanceForNoCost", "", false],
    ["TowerRitualTributeIncrease", "", false],
  ]],
  ["Breach Tablet", "",
    "Wombgift quantity + Wombgifts one level higher (both suffixes, so rare). Magic: Wombgift quantity + Item Rarity or Rare Monsters. Not priced by any guide yet – check trade.", [
    ["TowerBreachWombgiftQuantity", "wombgifts are the Breach income in 1.0", true],
    ["TowerBreachWombgiftLevelChance", "higher-level wombgifts", true],
    ["TowerBreachHivebloodQuantity", "", false],
    ["TowerBreachBossChance", "", false],
    ["TowerBreachMonsterQuantity", "", false],
    ["TowerBreachAdditionalRares", "", false],
  ]],
  ["Abyss Tablet", "",
    "Four additional Abysses + Desecrated Currency (both suffixes, so rare). Magic: four Abysses + Item Rarity or Rare Monsters. Not priced by any guide yet – check trade.", [
    ["TowerAbyss4AdditionalChance", "", true],
    ["TowerAbyssExtraTickets", "desecrated currency and omens are pricey", true],
    ["TowerAbyssIncreasedRewards", "", true],
    ["TowerAbyssAdditionalChance", "", false],
    ["TowerAbyssDepthsChance", "", false],
    ["TowerAbyssRareMonsterIncrease", "", false],
  ]],
  ["Delirium Tablet", "",
    "Simulacrum Splinter stack size + Unique Bosses (both suffixes, so rare). Magic: splinters + Item Rarity. Not priced by any guide yet – check trade.", [
    ["TowerDeliriumMonsterSplinterIncrease", "splinters ~5–6 ex each", true],
    ["TowerDeliriumBossChance", "", true],
    ["TowerDeliriumPackSizeIncrease", "", false],
    ["TowerDeliriumAdditionalShardsChance", "", false],
    ["TowerDeliriumDoodadsIncrease", "", false],
    ["TowerDeliriumFogDissipationDelayNew", "", false],
  ]],
  ["Overseer Tablet", "map boss tablets",
    "Boss Item Quantity + Boss Item Rarity (both suffixes, so rare). Magic: boss Quantity + Item Rarity. Not priced by any guide yet – check trade.", [
    ["TowerMapBossQuantity", "", true],
    ["TowerMapBossRarity", "", true],
    ["TowerMapBossWaystoneChance", "", false],
  ]],
  ["Temple Tablet", "Vaal Beacons (Atziri's Temple)",
    "Additional Crystal + Vaal Beacon Unique Monster (both suffixes, so rare). Magic: Crystal + Item Rarity. Not priced by any guide yet – check trade.", [
    ["TowerIncursionTokenChance", "", true],
    ["TowerIncursionBossChance", "", true],
    ["TowerIncursionRareChestChance", "", false],
    ["TowerIncursionSecondaryEncounters", "", false],
  ]],
  ["Irradiated Tablet", "only the general mods – the extra map mod is what sells",
    "Extra random map mod (suffix) + Item Rarity or Rare Monsters (prefix) – works on magic. Rogue Exile is a decent prefix too.", []],
];

const clean = (t) => String(t || "").replace(/\[([^|\]]*\|)?([^\]]*)\]/g, "$2").replace(/\n/g, " / ");
const norm = (t) => clean(t).replace(/\+?\(-?[\d.]+-[\d.]+\)/g, "#").replace(/\+?-?\d+(\.\d+)?/g, "#").replace(/\s+/g, " ").trim();

async function load(name) {
  if (process.env.REPOE_DIR) return JSON.parse(await readFile(path.join(process.env.REPOE_DIR, name), "utf8"));
  const r = await fetch(`${REPOE}/${name}`);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r.json();
}

const mods = await load("mods.min.json"), bases = await load("base_items.min.json");
if (!process.env.STATS) throw new Error("STATS=<saved trade2 stats JSON> is needed for the price links");
const stats = JSON.parse(await readFile(process.env.STATS, "utf8"));
const explicit = (stats.result || stats).find((g) => /explicit/i.test(g.id || g.label)).entries;
// trade texts write 1 for "1 additional", singular or plural: compare numbers as #, words without plural endings
const tradeKey = (t) => t.toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").replace(/\+?\d+/g, "#").replace(/\ban additional\b/g, "# additional")
  .replace(/\ba ([a-z])/g, "$1").replace(/\+#/g, "#").replace(/ies\b/g, "y").replace(/(?<!s)s\b/g, "").replace(/\s+/g, " ").trim();
const tradeByKey = new Map();
for (const e of explicit) if (!tradeByKey.has(tradeKey(e.text))) tradeByKey.set(tradeKey(e.text), e.id);

// trade words these differently (reduced = a negative "increased", singular for 1); without a value the filter finds both
const ALIAS = {
  "The first # unearthed Runic Monsters will be Rare Monsters in Map": "explicit.stat_3963944561",
  "Expeditions contain # buried Strongboxes in Map": "explicit.stat_181823691",
  "Rerolling Favours at Ritual Altars in Map costs #% reduced Tribute": "explicit.stat_2282052746",
  "Deferring Favours at Ritual Altars in Map costs #% reduced Tribute": "explicit.stat_1345835998",
  "Delirium Fog in Map dissipates #% slower": "explicit.stat_3350944114",
};

// a regex piece that works on the shown text whatever the roll: letters, spaces and ' only
const pieces = (t) => norm(t).toLowerCase().split(/[^a-z' ]+/).map((s) => s.trim()).filter((s) => s.length >= 3);
// 5+ letters: shorter pieces ("d r") also hit text the game adds that is not in the data (rare names, flavour)
const MIN = Number(process.env.MIN_PIECE || 5);
function shortestUnique(text, others) {
  const segs = pieces(text);
  let best = null;
  for (let len = MIN; len <= 40 && !best; len++)
    for (const s of segs) for (let i = 0; i + len <= s.length; i++) {
      const c = s.slice(i, i + len);
      if (c.startsWith(" ") || c.endsWith(" ")) continue;
      // plural/singular can change with the roll ("1 additional Rare Monster"): never end right on an s
      // that ends a word, never use the a/an that depends on the value
      if (/s$/.test(c) && (i + len === s.length || s[i + len] === " ")) continue;
      if (!others.some((o) => o.includes(c))) { best = c; break; }
    }
  if (best) return best;
  // no single piece is unique ("Breaches in Map have #% increased Pack Size"): the end of one piece, .+ and the
  // start of a later one
  const own = norm(text).toLowerCase();
  const cands = [];
  for (let a = 0; a < segs.length; a++) for (let b = a + 1; b < segs.length; b++)
    for (let ta = 3; ta <= Math.min(12, segs[a].length); ta++) for (let hb = 3; hb <= Math.min(12, segs[b].length); hb++) {
      const tail = segs[a].slice(-ta), head = segs[b].slice(0, hb);
      if (tail.startsWith(" ") || head.endsWith(" ") || /s$/.test(head) && segs[b][hb] === " ") continue;
      const c = `${tail}.+${head}`, re = new RegExp(c.replace(/[()]/g, "\\$&"));
      if (re.test(own) && !others.some((o) => re.test(o))) cands.push(c);
    }
  return cands.sort((x, y) => x.length - y.length)[0] || null;
}

// mods that roll on all tablet types: what the Irradiated Tablet (no mechanic of its own) can roll
const irr = new Set(Object.values(bases).find((b) => b.name === "Irradiated Tablet" && b.release_state !== "unreleased").tags);
const anyTablet = new Set(Object.entries(mods).filter(([, m]) => m.domain === "tablet" && ["prefix", "suffix"].includes(m.generation_type) && ((m.spawn_weights || []).find((s) => irr.has(s.tag))?.weight > 0)).map(([id]) => id));

const REMOVED = new Set(JSON.parse(await readFile(path.join(ROOT, "data/poe2/removed.json"), "utf8")).tablets);
const out = { generatedAt: new Date().toISOString(), source: "RePoE PoE 2 + trade2 stat list", tablets: [] };
for (const [name, line, combo, own] of TABLETS) {
  const base = Object.values(bases).find((b) => b.name === name && b.release_state !== "unreleased");
  if (!base) throw new Error(`no base ${name}`);
  const tags = new Set(base.tags);
  const rollable = Object.entries(mods).filter(([id, m]) => m.domain === "tablet" && ["prefix", "suffix"].includes(m.generation_type) && (() => {
    for (const s of m.spawn_weights || []) if (tags.has(s.tag)) return s.weight > 0;
    return false;
  })());
  const byId = new Map(rollable);
  // the rest of the shown text: name (magic names carry the affix names), implicit, header and flavour lines
  const affixNames = Object.values(mods).filter((m) => m.domain === "tablet" && m.name).map((m) => m.name);
  const lines = [name, ...(base.implicits || []).map((i) => mods[i]?.text), ...affixNames, "uses remaining", "precursor tablet",
    "rarity: normal", "rarity: magic", "rarity: rare", "item level", "requires level", "corrupted", "tablet",
    "can be used in a personal map device to add modifiers to a map", "right click to use"].map((t) => norm(t).toLowerCase());
  // every mechanic mod of the tablet, so the live prices decide what is worth keeping (27 Dec 2026, the owner: too many mods,
  // several worth nothing). The general mods roll on every type: all of them are priced on the Irradiated Tablet only.
  const listed = new Set([...own, ...GENERIC].map((o) => o[0]));
  const rest = rollable.map(([id]) => id).filter((id) => !listed.has(id) && (name === "Irradiated Tablet" || !anyTablet.has(id))).map((id) => [id, "", false]);
  const want = [...own, ...GENERIC, ...rest];
  const rows = [];
  for (const [id, note, best] of want) {
    const m = byId.get(id);
    if (!m) { console.warn(`${name}: ${id} cannot roll – left out`); continue; }
    const text = clean(m.text);
    const others = [...rollable.filter(([oid]) => oid !== id).map(([, o]) => norm(o.text).toLowerCase()), ...lines];
    let re = shortestUnique(m.text, others);
    // Overseer's "(1-2) additional Azmeri Spirits / Shrines / Essences" read like general mods that roll there too, so no
    // piece of the text is unique. A magic tablet shows the affix name ("… of Wisps") and the stash search finds names.
    if (!re && m.name) {
      const own = m.name.toLowerCase();
      const taken = [...rollable.filter(([oid]) => oid !== id).flatMap(([, o]) => [norm(o.text), o.name || ""]), name, ...(base.implicits || []).map((i) => mods[i]?.text || "")];
      if (own.length >= MIN && !taken.some((o) => o.toLowerCase().includes(own))) re = own;
    }
    if (!re) console.warn(`${name}: no unique regex piece for ${id} – never in the regex`);
    const stat = tradeByKey.get(tradeKey(norm(m.text))) || ALIAS[norm(m.text)];
    if (!stat) console.warn(`${name}: no trade stat for "${norm(m.text)}"`);
    const off = REMOVED.has(`p2-tab-${name.split(" ")[0].toLowerCase()}-${id}`); // no price search (data/poe2/removed.json)
    rows.push({ id, side: m.generation_type, text, stat: stat || null, note, best, re, generic: anyTablet.has(id), ...(off ? { off } : {}) });
  }
  const q = (rs) => `"${rs.map((r) => r.re).filter(Boolean).join("|")}"`;
  out.tablets.push({ name, line, combo, mods: rows, regexBest: q(rows.filter((r) => r.best)), regexAll: q(rows), rollable: rollable.length });
}
for (const t of out.tablets) console.log(`${t.name}: ${t.mods.length} mods of ${t.rollable} | best ${t.regexBest.length} ch ${t.regexBest} | all ${t.regexAll.length} ch`);
await writeFile(path.join(ROOT, "site/data/poe2/tablets.json"), JSON.stringify(out, null, 1) + "\n");
console.log("wrote site/data/poe2/tablets.json");
