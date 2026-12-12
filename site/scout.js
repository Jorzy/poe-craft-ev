// Scout page: lists site/data/scout.json (written nightly by scripts/scout.mjs).
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SEEN_KEY = "poe-craft-ev.scout.lastVisit";
const UI_KEY = "poe-craft-ev.scout.ui";
let DATA = null;
const lastVisit = localStorage.getItem(SEEN_KEY) || "";

function ago(iso) {
  const h = (Date.now() - Date.parse(iso)) / 36e5;
  return h < 1 ? `${Math.max(1, Math.round(h * 60))} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`;
}

function card(x) {
  const isNew = lastVisit && x.firstSeen > lastVisit;
  const eng = x.src === "reddit" ? `${x.votes ?? 0} votes · ${x.comments ?? 0} comments` : x.views != null ? `${x.views.toLocaleString("en-US")} views` : "";
  return `<div class="card${isNew ? " new" : ""}">
    <div class="meta">
      <span>${x.src === "reddit" ? "Reddit" : "YouTube"} · ${esc(x.who)}</span>
      <span>${ago(x.at)}</span>
      ${x.game ? `<span class="tag">${x.game === "poe2" ? "PoE 2" : "PoE 1"}</span>` : ""}
      ${x.tags.map((t) => `<span class="tag ${t === "money" ? "money" : t === "craft" ? "craft" : ""}">${esc(t)}</span>`).join("")}
      ${x.hidden ? `<span class="tag gem" title="Few votes, but it talks about money and crafting – easy to miss">overlooked?</span>` : ""}
      ${isNew ? `<span class="tag" style="color: var(--accent)">new</span>` : ""}
      ${eng ? `<span>${eng}</span>` : ""}
    </div>
    <div class="title"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a></div>
    ${x.text ? `<div class="text">${esc(x.text)}</div>` : ""}
  </div>`;
}

function render() {
  const ui = { game: $("game").value, src: $("src").value, tag: $("tag").value, sort: $("sort").value };
  localStorage.setItem(UI_KEY, JSON.stringify(ui));
  let items = DATA.items.filter((x) => (!ui.game || x.game === ui.game) && (!ui.src || x.src === ui.src) && (!ui.tag || x.tags.includes(ui.tag)));
  if (ui.sort === "rel") items = [...items].sort((a, b) => b.relevance - a.relevance || b.at.localeCompare(a.at));
  if (!items.length) { $("list").innerHTML = `<p class="status-line">Nothing matches.</p>`; return; }
  if (ui.sort === "rel") { $("list").innerHTML = items.map(card).join(""); return; }
  let html = "", day = "";
  for (const x of items) {
    const d = x.firstSeen.slice(0, 10);
    if (d !== day) { day = d; html += `<div class="day">Found ${d}</div>`; }
    html += card(x);
  }
  $("list").innerHTML = html;
}

async function load() {
  try {
    DATA = await (await fetch(`data/scout.json?t=${Date.now()}`)).json();
  } catch {
    $("list").innerHTML = `<p class="status-line">No scout data yet – the scout runs once a night.</p>`;
    return;
  }
  const s = DATA.status || {};
  $("status").innerHTML = `Updated ${ago(DATA.generatedAt)} · ${DATA.items.length} items<br>YouTube: ${esc(s.youtube)} · Reddit: ${esc(s.reddit)} · YouTube search: ${esc(s.youtubeSearch)}`;
  try { const ui = JSON.parse(localStorage.getItem(UI_KEY) || "{}"); for (const k of ["game", "src", "tag", "sort"]) if (ui[k] != null) $(k).value = ui[k]; } catch { /* defaults */ }
  for (const k of ["game", "src", "tag", "sort"]) $(k).addEventListener("change", render);
  render();
  // the next visit highlights what was found after this one
  localStorage.setItem(SEEN_KEY, DATA.generatedAt);
}

load();
