// Scout page: lists site/data/scout.json (written nightly by scripts/scout.mjs).
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SEEN_KEY = "poe-craft-ev.scout.lastVisit";
const UI_KEY = "poe-craft-ev.scout.ui";
let DATA = null;
// PoE 1 or PoE 2, shared with the main page: ?game=poe2 in the address, otherwise the last choice there
const GAME_KEY = "poe-craft-ev.game";
let GAME = (new URLSearchParams(location.search).get("game") || localStorage.getItem(GAME_KEY)) === "poe2" ? "poe2" : "poe1";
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
      ${x.tags.map((t) => `<span class="tag ${t === "money" ? "money" : t === "craft" ? "craft" : ""}">${esc(t)}</span>`).join("")}
      ${x.hidden ? `<span class="tag gem" title="Few votes, but it talks about money and crafting – easy to miss">overlooked?</span>` : ""}
      ${isNew ? `<span class="tag" style="color: var(--accent)">new</span>` : ""}
      ${eng ? `<span>${eng}</span>` : ""}
    </div>
    <div class="title"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a></div>
    ${x.checked ? `<div class="text"><strong>Checked:</strong> ${esc(x.checked)}</div>` : ""}
    ${x.text && !x.checked ? `<div class="text">${esc(x.text)}</div>` : ""}
  </div>`;
}

function render() {
  const ui = { src: MultiSelect.values($("src")), tag: MultiSelect.values($("tag")), sort: $("sort").value };
  localStorage.setItem(UI_KEY, JSON.stringify(ui));
  // items whose game the scout couldn't tell show in both
  let items = DATA.items.filter((x) => (!x.game || x.game === GAME) && (!ui.src.length || ui.src.includes(x.src)) && (!ui.tag.length || ui.tag.some((t) => x.tags.includes(t))));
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

function setGame(g) {
  GAME = g;
  try { localStorage.setItem(GAME_KEY, g); } catch { /* private mode */ }
  document.querySelectorAll("#game button[data-game]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.game === g)));
  const u = new URL(location.href);
  if (g === "poe2") u.searchParams.set("game", "poe2"); else u.searchParams.delete("game");
  history.replaceState(null, "", u.toString());
  $("home").href = $("navCrafts").href = g === "poe2" ? "./?game=poe2" : "./";
  $("navScout").href = g === "poe2" ? "scout.html?game=poe2" : "scout.html";
  if ($("navAdvice")) $("navAdvice").href = g === "poe2" ? "advice.html?game=poe2" : "advice.html";
  $("navTablets").hidden = g !== "poe2"; // a PoE 2 guide
  document.title = `PoE ${g === "poe2" ? "2 " : ""}Craft EV – Scout`;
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
  try { const ui = JSON.parse(localStorage.getItem(UI_KEY) || "{}"); MultiSelect.enhance($("src")); MultiSelect.enhance($("tag"));
    for (const k of ["src", "tag"]) if (ui[k] != null) MultiSelect.set($(k), ui[k]); // older saves: one string
    if (ui.sort) $("sort").value = ui.sort; } catch { /* defaults */ }
  MultiSelect.enhance($("src")); MultiSelect.enhance($("tag"));
  for (const k of ["src", "tag", "sort"]) $(k).addEventListener("change", render);
  setGame(GAME);
  document.querySelectorAll("#game button[data-game]").forEach((b) => b.addEventListener("click", () => { setGame(b.dataset.game); render(); }));
  render();
  // the next visit highlights what was found after this one
  localStorage.setItem(SEEN_KEY, DATA.generatedAt);
}

load();
