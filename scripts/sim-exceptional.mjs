// Odds for exceptionalBases() in data/poe2/crafts.src.mjs: energy shield armour with an extra augment socket, without using a
// Fracturing Orb yourself. Craft of Exile weights, item level 82, 20% quality, Greater Iron Runes (+18% each) in every socket.
//   node scripts/sim-exceptional.mjs
import { readFileSync } from "node:fs";
const W = JSON.parse(readFileSync(new URL("../data/poe2/mod-weights.json", import.meta.url), "utf8")).classes;
const R = Math.random, MS = 2500;
const kind = (t) => (/^# to Spirit$/.test(t) ? "S" : /^#% increased Energy Shield$/.test(t) ? "P" : /^# to maximum Energy Shield$/.test(t) ? "F"
  : /^#% increased Energy Shield, \+# to maximum Energy Shield$/.test(t) ? "H" : /^#% increased Energy Shield,/.test(t) ? "L" : /^#% to (Fire|Cold|Lightning) Resistance$/.test(t) ? "R" : "x");
const pool = (c) => W[c].mods.map((m, i) => ({ i, k: kind(m.t), a: m.a, tiers: m.tiers.map(([l, w, v], j) => ({ l, w, hi: v, lo: j ? m.tiers[j - 1][2] + 1 : 1 })) }));
const roll = (m, t) => ({ i: m.i, a: m.a, k: m.k, v: t.lo + Math.floor(R() * (t.hi - t.lo + 1)) });
function draw(p, it, side, minL, cap = 3) {
  const n = { prefix: 0, suffix: 0 }, have = new Set(it.map((x) => x.i)), c = []; let tot = 0;
  for (const x of it) n[x.a]++;
  for (const m of p) if (!have.has(m.i) && (side ? m.a === side : n[m.a] < cap)) for (const t of m.tiers) if (t.l >= minL && t.l <= 82) c.push([(tot += t.w), m, t]);
  const r = R() * tot, f = c.find((x) => x[0] >= r);
  return roll(f[1], f[2]);
}
const g = (it, k) => it.reduce((s, x) => s + (x.k === k ? x.v : 0), 0);
const es = (it, base, runes) => Math.floor((base + g(it, "F") + 0.8 * g(it, "H")) * (1 + (g(it, "P") + g(it, "H") + g(it, "L")) / 100 + 0.18 * runes) * 1.2);
const fixed = (p, k, lo, hi) => { const m = p.find((x) => x.k === k); return { i: m.i, a: m.a, k, v: lo + Math.floor(R() * (hi - lo + 1)) }; };
// Ancient Rib (modifier level 40+) + Abyssal Echoes: two looks at three mods; the best one stays
const desecrate = (p, it, minL, looks, score) => { const o = []; for (let q = 0; q < looks; q++) { const seen = []; for (let k = 0; k < 3; k++) seen.push(draw(p, [...it, ...seen], "prefix", minL)); o.push(...seen); } return [...it, o.sort((a, b) => score([...it, b]) - score([...it, a]))[0]]; };
function run(name, make, tiers) {
  let k = 0, use = {}; const n = tiers.map(() => 0), end = Date.now() + MS;
  for (; k < 40000 && Date.now() < end; k++) { const u = {}, it = make(u); for (const q in u) use[q] = (use[q] || 0) + u[q]; tiers.forEach((t, i) => (n[i] += t[1](it) ? 1 : 0)); }
  console.log(`\n${name} (${k} items): ${Object.entries(use).map(([q, v]) => `${q} ${(v / k).toFixed(2)}`).join(", ")}`);
  tiers.forEach((t, i) => console.log(`  ${((100 * n[i]) / k).toFixed(1).padStart(5)}%  ${t[0]}`));
}
// A bought fractured T1 % energy shield with 5 mods (the owner, 1 Jan 2027: nobody chaoses a full item): annul to one loose mod, Greater Chaos
// (modifier level 35+) until it is a good prefix, three suffixes (Greater Exalted + Dextral Exaltation), then Greater Chaos until the resistances
// are there and one prefix is open. Prefix lost: annul again. Robe 54 chaos + 9.5 annuls, against 88 chaos on the full item.
function chaos(p, start, good, res, score) {
  return (u) => {
    u.chaos = u.annul = u.suffix = 0;
    let it = [start()]; while (it.length < 5) it.push(draw(p, it, null, 1));
    const swap = (n) => { it.splice(1 + Math.floor(R() * n), 1); it.push(draw(p, it, null, 35)); u.chaos++; };
    const pre = () => it.slice(1).filter((x) => x.a === "prefix");
    const down = () => {
      while (it.length > 2) { it.splice(1 + Math.floor(R() * (it.length - 1)), 1); u.annul++; }
      while (!pre().some(good)) swap(1);
      for (let k = 0; k < 3; k++) { it.push(draw(p, it, "suffix", 35)); u.suffix++; }
    };
    down();
    while (!(pre().length === 1 && good(pre()[0]) && g(it, "R") >= res)) if (pre().some(good)) swap(4); else down();
    return desecrate(p, it, 40, 2, score);
  };
}
// a white base: Perfect Transmutation, Perfect Augmentation (modifier level 70+; Greater ones on helmets, 44+), Annulment + Augmentation until both mods are good; Greater Essence
// of a resistance; Greater Exalted Orb with Sinistral Exaltation; Ancient Rib + Echoes when that one is good, otherwise a Preserved Rib
function white(p, first, good, score, magic = 70) {
  if (!p.some((m) => m.a === "prefix" && m.tiers.some((t) => t.l >= magic && first({ k: m.k, v: t.lo })))) throw new Error("no wanted prefix at this modifier level");
  return (u) => {
    u.augment = 1; u.annul = 0; u.rich = 0;
    let it = [draw(p, [], null, magic, 1)]; it.push(draw(p, it, null, magic, 1));
    const ok = (x) => (x.a === "prefix" ? first(x) : x.k === "R");
    while (!it.every(ok)) { it.splice(Math.floor(R() * 2), 1); it.push(draw(p, it, null, magic, 1)); u.annul++; u.augment++; }
    const e = p.find((x) => x.k === "R" && !it.some((y) => y.i === x.i)); it.push({ i: e.i, a: "suffix", k: "R", v: 31 + Math.floor(R() * 5) });
    const x = draw(p, it, "prefix", 35); it.push(x); u.rich = good(x) ? 1 : 0;
    it = u.rich ? desecrate(p, it, 40, 2, score) : desecrate(p, it, 1, 1, score);
    it.push(draw(p, it, "suffix", 35)); return it;
  };
}
{
  const B = pool("Body Armour (INT)"), E = (it) => es(it, 171, 3), good = (x) => (x.k === "S" && x.v >= 40) || (x.k === "F" && x.v >= 70);
  const score = (it) => Math.min(E(it), 900) + (g(it, "S") >= 40 ? 250 : 0);
  const tiers = []; for (const [e, s] of [[700, 40], [750, 40], [800, 40], [750, 0], [800, 0], [850, 0], [900, 0], [950, 0]]) tiers.push([`3 sockets: ${e}+ ES${s ? ", 40+ spirit" : ""}, 60+ res`, (it) => E(it) >= e && g(it, "S") >= s && g(it, "R") >= 60]);
  run("Vile Robe, bought T1 % ES fracture + Greater Chaos", chaos(B, () => fixed(B, "P", 101, 110), good, 60, score), tiers);
  run("Vile Robe, white base", white(B, (x) => x.k === "P" || x.k === "F" || x.k === "S", (x) => good(x) || (x.k === "P" && x.v >= 80), score), tiers);
}
{
  const H = pool("Helmet (INT)"), E = (it) => es(it, 109, 2), good = (x) => (x.k === "F" && x.v >= 61) || (x.k === "L" && x.v >= 33);
  const tiers = []; for (const r of [60, 80]) for (const e of [400, 450, 500, 525, 550, 575]) tiers.push([`2 sockets: ${e}+ ES, ${r}+ res`, (it) => E(it) >= e && g(it, "R") >= r]);
  run("Ancestral Tiara, bought T1 % ES fracture + Greater Chaos", chaos(H, () => fixed(H, "P", 92, 100), good, 60, E), tiers);
  run("Ancestral Tiara, white base", white(H, (x) => x.k === "P" && x.v >= 92, (x) => good(x) || (x.k === "P" && x.v >= 80), E, 44), tiers);
}
// bought with T1 % and good flat energy shield (robe 101%+ and 70+, tiara 92%+ and 61+) and an open prefix: only the rib is left
{
  const B = pool("Body Armour (INT)"), H = pool("Helmet (INT)"), EB = (it) => es(it, 171, 3), EH = (it) => es(it, 109, 2);
  const b = () => [fixed(B, "P", 101, 110), fixed(B, "F", 70, 96)], h = () => [fixed(H, "P", 92, 100), fixed(H, "F", 61, 73)];
  run("Robe with an open prefix, Ancient Rib + Echoes", () => desecrate(B, b(), 40, 2, (it) => EB(it) + (g(it, "S") >= 40 ? 1e4 : 0)), [["750+ ES, 40+ spirit", (it) => EB(it) >= 750 && g(it, "S") >= 40]]);
  run("Tiara with an open prefix, Ancient Rib + Echoes", () => desecrate(H, h(), 40, 2, EH), [["550+ ES", (it) => EH(it) >= 550], ["500–549 ES", (it) => EH(it) >= 500 && EH(it) < 550]]);
}
