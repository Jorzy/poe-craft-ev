// Odds for crashCourse() in data/poe2/crafts.src.mjs: simulates each craft with the Craft of Exile weights and counts how
// often an item reaches each price tier (the same numbers as the tiers' trade searches). Defences with 20% quality, no runes.
//   node scripts/sim-crashcourse.mjs
import { readFile } from "node:fs/promises";
const W = JSON.parse(await readFile(new URL("../data/poe2/mod-weights.json", import.meta.url), "utf8")).classes;
const N = 60000, R = Math.random;
const pool = (c) => W[c].mods.map((m, i) => ({ i, t: m.t, a: m.a, tiers: m.tiers.map(([l, w, v], k) => ({ l, w, hi: v, lo: k ? m.tiers[k - 1][2] + 1 : 1 })) }));
const roll = (m, t) => ({ i: m.i, a: m.a, t: m.t, v: t.lo >= t.hi ? t.hi : t.lo + Math.floor(R() * (t.hi - t.lo + 1)) });
// one new mod: side (or any open one), minimum mod level, weight boost
function draw(p, it, side, minL, boost) {
  const have = new Set(it.map((x) => x.i)), n = { prefix: 0, suffix: 0 };
  for (const x of it) n[x.a]++;
  const c = []; let tot = 0;
  for (const m of p) {
    if (have.has(m.i) || (side ? m.a !== side : n[m.a] >= 3)) continue;
    for (const t of m.tiers) if (t.l >= minL) { const w = t.w * (boost ? boost(m) : 1); tot += w; c.push([w, m, t]); }
  }
  let r = R() * tot;
  for (const [w, m, t] of c) if ((r -= w) <= 0) return roll(m, t);
  return roll(c[c.length - 1][1], c[c.length - 1][2]);
}
const fixed = (p, re, lo, hi, a) => { const m = p.find((x) => re.test(x.t) && (!a || x.a === a)); return { i: m.i, a: m.a, t: m.t, v: lo + Math.floor(R() * (hi - lo + 1)) }; };
const val = (it, re) => it.reduce((s, x) => s + (re.test(x.t) ? x.v : 0), 0);
const res = (it) => val(it, /^#% to (Fire|Cold|Lightning) Resistance/) + 3 * val(it, /all Elemental Res/);
const rarity = (it) => Math.max(0, ...it.filter((x) => /Rarity/.test(x.t)).map((x) => x.v));
const pick = (p, it, minL, score) => { const o = []; for (let k = 0; k < 3; k++) o.push(draw(p, [...it, ...o], "prefix", minL)); return o.sort((a, b) => score([...it, b]) - score([...it, a]))[0]; };
function run(name, make, tiers) {
  const n = tiers.map(() => 0); let hides = 0;
  for (let k = 0; k < N; k++) { const it = make(); hides += it.hides || 0; tiers.forEach((t, i) => { if (t[1](it)) n[i]++; }); }
  console.log(`\n${name}${hides ? ` (${(hides / N).toFixed(2)} hides)` : ""}`);
  tiers.forEach((t, i) => console.log(`  ${(100 * n[i] / N).toFixed(1).padStart(5)}%  1 in ${(N / n[i]).toFixed(1).padEnd(6)} ${t[0]}`));
}
// rings
const Rg = pool("Ring"), life = (it) => val(it, /^# to maximum Life$/);
const flat2 = (it) => it.some((x) => (/# Fire damage to Att/.test(x.t) && x.v >= 20) || (/# Cold damage to Att/.test(x.t) && x.v >= 16)); // T3+
const ringTiers = [];
for (const [l, r] of [[100, 60], [100, 80], [120, 70], [100, 100], [0, 60], [80, 60]]) ringTiers.push([`life ${l}+, ${r}+ res, rarity`, (it) => life(it) >= l && res(it) >= r]);
ringTiers.push(["life 80+, 2nd flat T3+, 60+ res", (it) => life(it) >= 80 && flat2(it) && res(it) >= 60], ["life 100+ or 2nd flat T3+, 60+ res", (it) => (life(it) >= 100 || flat2(it)) && res(it) >= 60]);
const ring = () => [fixed(Rg, /Physical Damage to/, 17, 19), fixed(Rg, /to Fire Res/, 36, 40), fixed(Rg, /Rarity/, 15, 18, "suffix")];
const lifeB = (m) => (/Life/.test(m.t) ? 5 : 1), eleB = (m) => (/Fire|all Elemental/i.test(m.t) ? 5 : 1);
run("Ring, no catalysts", () => { const it = ring(); for (let k = 0; k < 3; k++) it.push(draw(Rg, it, null, 35)); return it; }, ringTiers);
run("Ring, catalysts", () => {
  const it = ring(); it.push(draw(Rg, it, "prefix", 35, lifeB));
  if (life(it)) { it.push(draw(Rg, it, null, 35, eleB)); it.push(draw(Rg, it, null, 35, eleB)); }
  else { it.push(draw(Rg, it, "prefix", 35, lifeB)); it.push(draw(Rg, it, "suffix", 35, eleB)); }
  return it;
}, ringTiers);
// ES helmet (Ancestral Tiara, 109)
const H = pool("Helmet (INT)");
const es = (it) => Math.floor((109 + val(it, /^# to maximum Energy Shield$/)) * (1 + val(it, /^#% increased Energy Shield($|,)/) / 100) * 1.2);
const hTiers = [];
for (const r of [40, 60]) for (const e of [300, 350, 375, 400, 425, 450]) hTiers.push([`${e}+ ES, ${r}+ res, rarity`, (it) => es(it) >= e && res(it) >= r]);
run("Ancestral Tiara, exalts + Preserved Rib", () => {
  const it = [fixed(H, /^#% increased Energy Shield$/, 80, 91), fixed(H, /to Fire Res/, 36, 40), fixed(H, /Rarity/, 15, 18, "suffix")];
  it.push(draw(H, it, "prefix", 35)); it.push(draw(H, it, "suffix", 35)); it.push(pick(H, it, 1, es)); return it;
}, hTiers);
// evasion / armour bodies
for (const [cls, name, base, what, steps] of [["Body Armour (DEX)", "Slipstrike Vest", 519, "Evasion Rating", [1500, 1700, 1800, 1900, 2000, 2200]], ["Body Armour (STR)", "Warlord Cuirass", 496, "Armour", [1500, 1700, 1800, 1900, 2000, 2200]]]) {
  const B = pool(cls), pct = new RegExp(`^#% increased ${what}($|,)`), hy = new RegExp(`, \\+# to ${what}$`), fl = new RegExp(`^# to ${what}$`);
  const def = (it) => Math.floor((base + val(it, fl) + 1.3 * val(it, hy)) * (1 + val(it, pct) / 100) * 1.2);
  const lf = (it) => val(it, /^# to maximum Life$/) + val(it, /, \+# to maximum Life$/), tiers = [];
  for (const r of [60]) for (const e of steps) tiers.push([`${e}+ ${what}, ${r}+ res`, (it) => def(it) >= e && res(it) >= r]);
  for (const e of steps.slice(0, 3)) tiers.push([`${e}+ ${what}, 150+ life, 60+ res`, (it) => def(it) >= e && lf(it) >= 150 && res(it) >= 60]);
  run(`${name}, Preserved Rib + hides`, () => {
    const it = [fixed(B, new RegExp(`^#% increased ${what}$`), 92, 110), fixed(B, /Deflection|also applies/, 21, 26), fixed(B, /to Fire Res/, 31, 35)];
    it.push(pick(B, it, 1, def)); it.push(draw(B, it, "prefix", 35)); it.push(draw(B, it, "suffix", 35));
    const good = (x) => (x.a === "prefix" ? (fl.test(x.t) && x.v >= 200) || (pct.test(x.t) && x.v >= 33) || (/^# to maximum Life$/.test(x.t) && x.v >= 150) : /Deflection|also applies/.test(x.t) || (/to (Fire|Cold|Lightning) Res/.test(x.t) && x.v >= 26));
    let h = 0;
    for (const b of it.filter((x) => !good(x)).slice(0, 2)) { it.splice(it.indexOf(b), 1); it.push(draw(B, it, b.a, 35)); h++; }
    it.hides = h; return it;
  }, tiers);
}
// Energy shield body with spirit (r/Poe2BudgetCraftGuide, "Budget Guide to Crafting 40+ Spirit, 700+ ES", sent by the owner
// 29 Dec 2026). Vile Robe 171, 20% quality and two Greater Iron Runes (+18% each). start: the T1 prefix the base is bought with.
{
  const B = pool("Body Armour (INT)"), sp = (it) => val(it, /^# to Spirit$/);
  const esB = (it) => Math.floor((171 + val(it, /^# to maximum Energy Shield$/) + val(it, /^#% increased Energy Shield, \+# to maximum Energy Shield$/) * 0.8) * (1 + val(it, /^#% increased Energy Shield($|,)/) / 100 + 0.36) * 1.2);
  const great = (x) => (/^# to Spirit$/.test(x.t) && x.v >= 40) || (/^#% increased Energy Shield$/.test(x.t) && x.v >= 80) || (/^# to maximum Energy Shield$/.test(x.t) && x.v >= 70);
  const START = { "T1 % energy shield": [/^#% increased Energy Shield$/, 101, 110], "T1 flat energy shield": [/^# to maximum Energy Shield$/, 91, 96], "47+ spirit": [/^# to Spirit$/, 47, 53] };
  // the third prefix is worth more the closer the item gets to the target
  const score = (it) => Math.min(esB(it), 750) + (sp(it) >= 40 ? 260 : sp(it) >= 34 ? 120 : 0);
  const tiers = [];
  for (const [e, s] of [[700, 40], [650, 40], [600, 40], [500, 40], [700, 0], [600, 0]]) tiers.push([`${e}+ ES${s ? `, ${s}+ spirit` : ""}`, (it) => esB(it) >= e && sp(it) >= s]);
  for (const rich of [true, false]) for (const [name, f] of Object.entries(START)) {
    let echoes = 0;
    run(`ES body from ${name}${rich ? ", Ancient Rib + Echoes when the exalt hits" : ", Preserved Rib only"}`, () => {
      const it = [fixed(B, ...f), fixed(B, /to Fire Res/, 31, 35), fixed(B, /to Cold Res/, 26, 40)];
      it.push(draw(B, it, null, 35)); it.push(draw(B, it, it[3].a === "prefix" ? "suffix" : "prefix", 35));
      const second = it.find((x, i) => i > 2 && x.a === "prefix"), hit = great(second);
      if (rich && hit) { echoes++; const a = pick(B, it, 40, score), b = pick(B, it, 40, score); it.push(score([...it, a]) >= score([...it, b]) ? a : b); }
      else it.push(pick(B, it, 1, score));
      const bad = it.filter((x) => x.a === "prefix" && !great(x));
      if (bad.length === 1) { it.splice(it.indexOf(bad[0]), 1); it.push(draw(B, it, "prefix", 35)); it.hides = 1; }
      return it;
    }, tiers);
    if (rich) console.log(`  Ancient Rib used ${(echoes / N).toFixed(3)} per robe`);
  }
}
