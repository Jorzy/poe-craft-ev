// PoE Craft EV – computes expected cost/profit in the browser from the generated JSON files.

const STALE_MIN = 90; // poe.ninja prices older than this are flagged red
const PHASES = { start: "Start", v1: "W1", mid: "W2–4", late: "Late" };
const PHASE_ORDER = { start: 0, v1: 1, mid: 2, late: 3 };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let DATA = null;
let ROWS = [];
let BY_ID = {};
let USES = {}; // "craftId|role" -> trade entry
const state = { tab: location.hash === "#fractured" ? "fractured" : "crafts", sort: "profit", asc: false, open: new Set() };

async function load() {
  const bust = `?t=${Math.floor(Date.now() / 60000)}`;
  const [crafts, prices, trade] = await Promise.all(
    ["crafts", "prices", "trade"].map((f) => fetch(`data/${f}.json${bust}`).then((r) => (r.ok ? r.json() : null))),
  );
  if (!crafts || !prices) throw new Error("Price data missing – has the GitHub Action run?");
  DATA = { crafts, prices, trade: trade || { entries: {} } };
  for (const e of Object.values(DATA.trade.entries || {})) {
    const uses = e.uses || (e.craft ? [{ craft: e.craft, role: e.role }] : []);
    for (const u of uses) USES[`${u.craft}|${u.role}`] = e;
  }
}

// ---------- pricing ----------

function chanceNum(c) {
  if (typeof c === "number") return c;
  const m = String(c).match(/^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/);
  return m ? Number(m[1]) / Number(m[2]) : Number(c);
}

// Chaos price of an item or recipe. Returns { c, flags:Set }
function priceOf(name, seen = new Set()) {
  const { recipes, fallbackPrices } = DATA.crafts;
  if (recipes[name] && !seen.has(name)) {
    seen.add(name);
    let c = 0;
    const flags = new Set();
    for (const [it, q] of recipes[name]) {
      const p = priceOf(it, seen);
      if (p.c == null) { flags.add(`no price: ${it}`); continue; }
      c += p.c * q;
      p.flags.forEach((f) => flags.add(f));
    }
    return { c, flags };
  }
  const p = DATA.prices.prices[name];
  if (p) return { c: p.c, flags: new Set() };
  if (fallbackPrices[name] != null) return { c: fallbackPrices[name], flags: new Set([`estimated price: ${name}`]) };
  return { c: null, flags: new Set([`no price: ${name}`]) };
}

const baseKey = (b) => `base:${b.name}|${b.influence || ""}|${(b.ilvl || [0, 100]).join("-")}`;
const clusterKey = (b) => `cluster:${b.size}|${b.enchant}|${b.passives}|${b.ilvl.join("-")}`;
const tradeEntry = (craftId, role) => USES[`${craftId}|${role}`] || null;

// Trade currency ids in listing samples ("5 divine") -> poe.ninja names
const CUR = { chaos: "Chaos Orb", divine: "Divine Orb", exalted: "Exalted Orb", alch: "Orb of Alchemy", alt: "Orb of Alteration", fusing: "Orb of Fusing", chrome: "Chromatic Orb", regal: "Regal Orb", vaal: "Vaal Orb", annul: "Orb of Annulment", mirror: "Mirror of Kalandra" };

// Price to BUY a base (or sell one as a base): 2nd cheapest listing. The search also matches
// finished items built on that base, so the median would overstate what a base is worth.
function basePriceOf(e) {
  if (!e) return null;
  const vals = (e.sample || []).map((s) => {
    const [amt, cur] = s.split(" ");
    const c = CUR[cur] ? (cur === "chaos" ? 1 : DATA.prices.prices[CUR[cur]]?.c) : null;
    return c != null ? Number(amt) * c : null;
  }).filter((v) => v != null && v > 0).sort((a, b) => a - b);
  if (!vals.length) return e.chaos;
  return vals.length >= 3 ? vals[1] : vals[0];
}

function tradeUrl(body) {
  if (!body) return null;
  return `https://www.pathofexile.com/trade/search/${encodeURIComponent(DATA.prices.league)}?q=${encodeURIComponent(JSON.stringify(body))}`;
}

function basePrice(craft, m) {
  const b = m.base || {};
  if (b.chaos != null) return { c: b.chaos, flags: new Set(["estimated base price"]), src: "manual" };
  if (b.ninjaBase || b.ninjaCluster) {
    const p = DATA.prices.bases?.[b.ninjaBase ? baseKey(b.ninjaBase) : clusterKey(b.ninjaCluster)];
    return p ? { c: p.c, flags: new Set(), src: "poe.ninja", listings: p.v } : { c: null, flags: new Set(["no base price"]), src: "poe.ninja" };
  }
  if (b.trade) {
    const e = tradeEntry(craft.id, `base:${m.id}`);
    return basePriceOf(e) != null
      ? { c: basePriceOf(e), flags: new Set(), src: "trade", listings: e.total, url: tradeUrl(e.body), updatedAt: e.updatedAt }
      : { c: null, flags: new Set(["base price from trade not fetched yet"]), src: "trade", url: tradeUrl(e?.body) };
  }
  return { c: 0, flags: new Set(), src: "-" };
}

function evalMethod(craft, m) {
  const base = basePrice(craft, m);
  const flags = new Set(base.flags);
  let total = base.c ?? 0;
  let est = false;
  let minChance = 1;
  const stages = m.stages.map((s) => {
    let cost = 0;
    const parts = s.cost.map(([it, q]) => {
      const p = priceOf(it);
      p.flags.forEach((f) => flags.add(f));
      const c = p.c == null ? null : p.c * q;
      cost += c ?? 0;
      return { it, q, c };
    });
    const p = chanceNum(s.chance);
    if (s.est) est = true;
    if (p < minChance) minChance = p;
    const before = total;
    total = s.restart ? (total + cost) / p : total + cost / p;
    return { label: s.label, cost, p, tries: 1 / p, expected: total - before, restart: !!s.restart, est: !!s.est, parts };
  });
  return { m, base, stages, total, est, minChance, flags, complete: base.c != null };
}

function evalCraft(c) {
  const methods = c.methods.map((m) => evalMethod(c, m));
  const valid = methods.filter((x) => x.complete);
  const best = (valid.length ? valid : methods).reduce((a, b) => (a.total <= b.total ? a : b));
  const sell = tradeEntry(c.id, "sell");
  const sellC = c.group === "Fractured" ? basePriceOf(sell) : sell?.chaos ?? null;
  const profit = sellC != null && best.complete ? sellC - best.total : null;
  return {
    c, methods, best, sell, sellC, profit,
    margin: profit != null && best.total > 0 ? profit / best.total : null,
    listings: sell?.total ?? null,
    phase: Math.min(...c.phases.map((p) => PHASE_ORDER[p] ?? 9)),
    search: [c.name, c.category, c.summary, ...(c.sell?.notables || []), ...((c.sell?.anyOf || []).map((x) => x.text))].join(" ").toLowerCase(),
  };
}

// For a gear craft whose base is a fractured trade search: the matching Fractured Bases entry, if any.
function selfFracture(craftId) {
  return ROWS.find((r) => r.c.group === "Fractured" && (r.c.usedBy || []).includes(craftId)) || null;
}

// ---------- formatting ----------

function money(chaos, signed = false) {
  if (chaos == null || !isFinite(chaos)) return '<span class="muted">–</span>';
  const div = DATA.prices.divine || 1;
  const sign = signed && chaos > 0 ? "+" : "";
  if ($("unit").value === "c") return `${sign}${Math.round(chaos).toLocaleString("en-US")}c`;
  const d = chaos / div;
  const s = Math.abs(d) >= 100 ? d.toFixed(0) : Math.abs(d) >= 10 ? d.toFixed(1) : d.toFixed(2);
  return `${sign}${s} div`;
}
const pct = (x) => (x == null ? '<span class="muted">–</span>' : `${(x * 100).toFixed(0)}%`);
function chanceTxt(p) {
  if (p >= 0.995) return "100%";
  if (p >= 0.1) return `${(p * 100).toFixed(0)}%`;
  return `1/${Math.round(1 / p).toLocaleString("en-US")}`;
}
function ago(iso) {
  if (!iso) return "never";
  const min = (Date.now() - new Date(iso).getTime()) / 60000;
  if (min < 1) return "just now";
  if (min < 90) return `${Math.round(min)} min ago`;
  if (min < 48 * 60) return `${(min / 60).toFixed(1)} h ago`;
  return `${Math.round(min / 1440)} days ago`;
}

function ninjaBuildsUrl(usage) {
  if (!usage) return null;
  const params = [];
  if (usage.keypassives?.length) params.push(`keypassives=${usage.keypassives.map(encodeURIComponent).join(",")}`);
  if (usage.skills?.length) params.push(`skills=${usage.skills.map(encodeURIComponent).join(",")}`);
  if (!params.length) return null;
  return `https://poe.ninja/poe1/builds/${DATA.prices.leagueSlug}?${params.join("&")}`;
}

function ninjaBaseUrl(base) {
  const slug = DATA.prices.leagueSlug;
  if (base?.ninjaCluster) return `https://poe.ninja/poe1/economy/${slug}/cluster-jewels?name=${encodeURIComponent(base.ninjaCluster.enchant)}`;
  if (base?.ninjaBase) return `https://poe.ninja/poe1/economy/${slug}/base-types?name=${encodeURIComponent(base.ninjaBase.name)}`;
  return null;
}

// ---------- rendering ----------

function renderStatus() {
  const p = DATA.prices;
  const min = (Date.now() - new Date(p.updatedAt).getTime()) / 60000;
  const entries = Object.values(DATA.trade.entries || {});
  const withData = entries.filter((e) => e.chaos != null).length;
  const oldest = entries.map((e) => e.updatedAt).filter(Boolean).sort()[0];
  $("status").innerHTML = `
    <div>League <strong>${esc(p.league)}</strong> · 1 div = ${Math.round(p.divine)}c</div>
    <div>poe.ninja: <span class="${min > STALE_MIN ? "bad" : "ok"}">${ago(p.updatedAt)}</span>${min > STALE_MIN ? " – prices are stale!" : ""}</div>
    <div>Trade: ${withData}/${entries.length} searches priced · oldest ${ago(oldest)}</div>`;
}

function renderTabChrome() {
  const fr = state.tab === "fractured";
  document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === state.tab)));
  $("groupWrap").hidden = fr;
  $("tabnote").hidden = !fr;
  $("colName").textContent = fr ? "Fractured base" : "Craft";
  const cats = [...new Set(ROWS.filter(inTab).map((r) => r.c.category))].sort();
  const cur = $("category").value;
  $("category").innerHTML = `<option value="">All</option>` + cats.map((c) => `<option${c === cur ? " selected" : ""}>${esc(c)}</option>`).join("");
}

const inTab = (r) => (state.tab === "fractured" ? r.c.group === "Fractured" : r.c.group !== "Fractured");

function filterRows() {
  const q = $("q").value.trim().toLowerCase();
  const g = state.tab === "crafts" ? $("group").value : "";
  const cat = $("category").value, ph = $("phase").value, tier = $("tier").value;
  const maxc = Number($("maxcost").value) * (DATA.prices.divine || 1);
  const minl = Number($("minlist").value) || 0;
  return ROWS.filter((r) =>
    inTab(r) &&
    (!q || r.search.includes(q)) &&
    (!g || r.c.group === g) &&
    (!cat || r.c.category === cat) &&
    (!ph || r.c.phases.includes(ph)) &&
    (!tier || r.c.tier === tier) &&
    (!maxc || (r.best.complete && r.best.total <= maxc)) &&
    (!minl || (r.listings ?? 0) >= minl) &&
    (!$("hideloss").checked || (r.profit ?? 0) > 0) &&
    (!$("hidenosell").checked || r.sellC != null));
}

function sortRows(rows) {
  const k = state.sort;
  const val = (r) => ({
    name: r.c.name, phase: r.phase, cost: r.best.complete ? r.best.total : null, sell: r.sellC,
    profit: r.profit, margin: r.margin, chance: r.best.minChance, listings: r.listings,
  }[k]);
  return rows.sort((a, b) => {
    const va = val(a), vb = val(b);
    if (va == null && vb == null) return 0;
    if (va == null) return 1; // missing values always last
    if (vb == null) return -1;
    const d = typeof va === "string" ? va.localeCompare(vb) : va - vb;
    return state.asc ? d : -d;
  });
}

function rowHtml(r) {
  const c = r.c;
  const flags = [...r.best.flags];
  const warn = flags.length ? `<span class="badge warn" title="${esc(flags.join("\n"))}">!</span>` : "";
  const est = r.best.est ? '<span class="badge est" title="At least one chance is an estimate, not from the guide">≈</span>' : "";
  const sellLow = r.listings != null && r.listings < 5 ? ' <span class="badge warn" title="Fewer than 5 listings – uncertain price">few</span>' : "";
  const sellUrl = tradeUrl(r.sell?.body);
  const buildsUrl = ninjaBuildsUrl(c.usage);
  const baseUrl = r.best.base.url || ninjaBaseUrl(r.best.m.base);
  const open = state.open.has(c.id);
  const usedBy = (c.usedBy || []).length ? ` · used by ${c.usedBy.length} craft${c.usedBy.length > 1 ? "s" : ""}` : "";
  return `
  <tr class="craft${open ? " open" : ""}" data-id="${esc(c.id)}">
    <td><div class="cname"><span class="tier">${esc(c.tier)}</span>${esc(c.name)}</div>
        <div class="cmeta">${esc(c.category)} · ${esc(r.best.m.name)}${c.methods.length > 1 ? ` (best of ${c.methods.length})` : ""}${usedBy}</div></td>
    <td>${c.phases.map((p) => `<span class="phase">${PHASES[p] || p}</span>`).join("")}</td>
    <td class="num">${r.best.complete ? money(r.best.total) : '<span class="muted">–</span>'}${warn}${est}</td>
    <td class="num">${money(r.sellC)}${sellLow}<div class="small muted">${r.sell?.updatedAt ? ago(r.sell.updatedAt) : "not fetched"}</div></td>
    <td class="num ${r.profit > 0 ? "pos" : r.profit < 0 ? "neg" : ""}">${money(r.profit, true)}</td>
    <td class="num ${r.margin > 0 ? "pos" : r.margin < 0 ? "neg" : ""}">${pct(r.margin)}</td>
    <td class="num">${chanceTxt(r.best.minChance)}</td>
    <td class="num">${r.listings ?? '<span class="muted">–</span>'}</td>
    <td class="links">
      ${sellUrl ? `<a href="${esc(sellUrl)}" target="_blank" rel="noopener">${c.group === "Fractured" ? "Fractured base" : "Finished item"} ↗</a>` : ""}
      ${baseUrl ? `<a href="${esc(baseUrl)}" target="_blank" rel="noopener">${c.group === "Fractured" ? "Plain base" : "Base"} ↗</a>` : ""}
      ${buildsUrl ? `<a href="${esc(buildsUrl)}" target="_blank" rel="noopener">poe.ninja builds ↗</a>` : ""}
    </td>
  </tr>
  ${open ? detailHtml(r) : ""}`;
}

function methodHtml(r, x) {
  const isBest = x === r.best;
  const fr = r.c.group !== "Fractured" && x.base.src === "trade" ? selfFracture(r.c.id) : null;
  const frNote = fr?.best.complete
    ? `<div class="small">Fracture it yourself: <a href="#" data-goto="${esc(fr.c.id)}">${money(fr.best.total)} expected</a>${x.base.c != null ? (fr.best.total < x.base.c ? ' <span class="pos">– cheaper than buying</span>' : ' <span class="muted">– buying is cheaper</span>') : ""}</div>`
    : "";
  const rows = x.stages.map((s) => `
    <tr>
      <td>${esc(s.label)}${s.est ? ' <span class="badge est" title="Estimated chance">≈</span>' : ""}${s.restart ? ' <span class="muted small">(miss = start over)</span>' : ""}
        <div class="small muted">${s.parts.map((p) => `${p.q}× ${esc(p.it)} = ${p.c == null ? "?" : money(p.c)}`).join(" · ")}</div></td>
      <td class="num">${money(s.cost)}</td>
      <td class="num">${chanceTxt(s.p)}</td>
      <td class="num">${s.tries < 1.05 ? "1" : s.tries.toFixed(1)}</td>
      <td class="num">${money(s.expected)}</td>
    </tr>`).join("");
  return `
  <div class="method${isBest ? " best" : ""}">
    <header><span>${esc(x.m.name)}${isBest ? ' <span class="muted small">– cheapest</span>' : ""}</span><span>${x.complete ? money(x.total) : "price missing"}</span></header>
    <table>
      <tr><th>Step</th><th class="num">Cost/attempt</th><th class="num">Chance</th><th class="num">Exp. attempts</th><th class="num">Exp. cost</th></tr>
      <tr><td>Base: ${esc(x.m.base?.note || "")} <span class="small muted">(${esc(x.base.src)}${x.base.listings != null ? `, ${x.base.listings} listed` : ""})</span>${frNote}</td>
        <td class="num">${money(x.base.c)}</td><td class="num">–</td><td class="num">1</td><td class="num">${money(x.base.c)}</td></tr>
      ${rows}
    </table>
  </div>`;
}

function detailHtml(r) {
  const c = r.c;
  const sample = r.sell?.sample?.length ? `<p class="sample">Cheapest listings: ${r.sell.sample.map(esc).join(", ")}</p>` : "";
  const err = r.sell?.error ? `<p class="small neg">Trade error: ${esc(r.sell.error)}</p>` : "";
  const usedBy = (c.usedBy || []).map((id) => BY_ID[id]).filter(Boolean);
  const usedHtml = usedBy.length
    ? `<h3>Used by</h3><ul class="used">${usedBy.map((u) => `<li><a href="#" data-goto="${esc(u.c.id)}">${esc(u.c.name)}</a> <span class="muted small">${u.profit != null ? `exp. profit ${money(u.profit, true)}` : ""}</span></li>`).join("")}</ul>`
    : "";
  return `
  <tr class="detail"><td colspan="9">
    <div class="detail-grid detail">
      <div>
        <h3>Process</h3>
        <p>${esc(c.summary)}</p>
        <ol>${c.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
        <h3>Sell price</h3>
        <p>${money(r.sellC)} – ${c.group === "Fractured" ? "2nd cheapest listing (the search also matches finished items on this base, so the median would be too high)" : "median of the cheapest listings"}, ${r.listings ?? "?"} listed. Updated ${ago(r.sell?.updatedAt)}.</p>
        ${sample}${err}
        ${usedHtml}
      </div>
      <div>
        <h3>Methods (expected cost)</h3>
        ${r.methods.map((x) => methodHtml(r, x)).join("")}
      </div>
    </div>
  </td></tr>`;
}

function render() {
  const rows = sortRows(filterRows());
  $("rows").innerHTML = rows.map(rowHtml).join("");
  $("empty").hidden = rows.length > 0;
  document.querySelectorAll("th[data-sort]").forEach((th) => {
    th.classList.toggle("sorted", th.dataset.sort === state.sort);
    th.classList.toggle("asc", th.dataset.sort === state.sort && state.asc);
  });
}

function setTab(tab) {
  state.tab = tab;
  history.replaceState(null, "", tab === "fractured" ? "#fractured" : "#");
  $("category").value = "";
  renderTabChrome();
  render();
}

function goTo(id) {
  const r = BY_ID[id];
  if (!r) return;
  const tab = r.c.group === "Fractured" ? "fractured" : "crafts";
  if (tab !== state.tab) setTab(tab);
  for (const el of ["q", "category", "phase", "tier", "maxcost"]) $(el).value = "";
  $("group").value = "";
  $("minlist").value = 0;
  $("hideloss").checked = $("hidenosell").checked = false;
  state.open.add(id);
  render();
  document.querySelector(`tr.craft[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center" });
}

function init() {
  ROWS = DATA.crafts.crafts.map(evalCraft);
  BY_ID = Object.fromEntries(ROWS.map((r) => [r.c.id, r]));
  renderStatus();
  renderTabChrome();
  render();

  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  document.querySelectorAll(".controls input, .controls select").forEach((el) => el.addEventListener("input", render));
  document.querySelectorAll("th[data-sort]").forEach((th) => th.addEventListener("click", () => {
    const k = th.dataset.sort;
    if (state.sort === k) state.asc = !state.asc;
    else { state.sort = k; state.asc = k === "name" || k === "phase" || k === "cost"; }
    render();
  }));
  $("rows").addEventListener("click", (ev) => {
    const go = ev.target.closest("a[data-goto]");
    if (go) { ev.preventDefault(); goTo(go.dataset.goto); return; }
    if (ev.target.closest("a")) return;
    const tr = ev.target.closest("tr.craft");
    if (!tr) return;
    const id = tr.dataset.id;
    state.open.has(id) ? state.open.delete(id) : state.open.add(id);
    render();
  });
}

load().then(init).catch((e) => {
  $("status").innerHTML = `<span class="bad">${esc(e.message)}</span>`;
});
