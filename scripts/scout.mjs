// Daily scout: new videos and Reddit posts that may hold new money-making or crafting ideas, ranked by
// keywords (not by votes – a post nobody upvoted can still have the best idea). Writes
// site/data/scout.json, kept for KEEP_DAYS; the page site/scout.html lists it.
//
//   node scripts/scout.mjs
//
// Sources: data/scout-sources.json.
//   YouTube channels – public RSS feeds, no key.
//   Reddit – needs a Reddit app (reddit.com/prefs/apps, type "script") as repository secrets
//            REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET (Reddit refuses anonymous API calls). Skipped without.
//   YouTube search – needs a YouTube Data API key as secret YOUTUBE_API_KEY. Skipped without.
// Node 18+, no dependencies.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "site", "data", "scout.json");
const KEEP_DAYS = 14;
const MIN_RELEVANCE = 3; // e.g. a money word, or crafting + farming
const UA = "poe-craft-ev-scout/1.0 (personal craft page)";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Keyword groups: each group counts once. Money and crafting words weigh most – that is what the scout is for.
const GROUPS = [
  { tag: "money", w: 3, re: /money[- ]?mak|profit|div(ine)?s? ?(\/|per|an?) ?h(ou)?r|currency|flip|arbitrage|\bmarket|econom|bulk|get rich|\brich\b|cheap(est)?|\bsell(ing)?\b|\btrad(e|ing)\b|money/i },
  { tag: "craft", w: 3, re: /(?<!theory|war|mine|star)craft|essence|fractur|harvest|recomb|reforg|\bbench\b|omen|fossil|annul|exalt|alt spam|chaos spam|vaal|corrupt|mirror|desecrat|unveil/i },
  { tag: "farm", w: 2, re: /farm|strateg|atlas|juic|scarab|delirium|breach|ritual|expedition|abyss|legion|harbinger|essence farm/i },
  // Write-ups that teach a method or list several strategies with costs and steps – the owner's examples (16 Dec 2026):
  // "Guide to Profit Crafting - How I made 2 mirrors in 5 days" and "Low to not-so-high investment profit crafting
  // strategies you need to know"
  { tag: "guide", w: 2, re: /\bguides?\b|how i made|strategies|low[- ]invest|investment|methodolog|step[- ]by[- ]step|newbies?|beginners?|you need to know|\bmvp\b/i },
  { tag: "league start", w: 1, re: /league start|\bday [1-7]\b|early league|starter|day one|week one/i },
];
const GAME2 = /poe ?2|path of exile 2|\b1\.0\b|wraeclast|conquerors|poe2/i;
const GAME1 = /3\.30|covens|\bpoe ?1\b|path of exile 1/i;

// Only Path of Exile: the channels also post other games (WoW, …)
const POE = /path of exile|\bpoe ?[12]?\b|poe2|wraeclast|covens|exile/i;

// head: the title (full weight); body: a Reddit post's text (full weight) or a video description (half –
// descriptions are mostly links, "tips", merch and sponsors)
export function rate(head, body, bodyWeight = 1) {
  const text = `${head}\n${body}`;
  if (!POE.test(text)) return { relevance: 0, tags: [], game: "" };
  let relevance = 0;
  const tags = [];
  for (const g of GROUPS) {
    const w = g.re.test(head) ? g.w : g.re.test(body) ? Math.floor(g.w * bodyWeight) : 0;
    if (w) { relevance += w; tags.push(g.tag); }
  }
  const game = GAME2.test(text) ? "poe2" : GAME1.test(text) ? "poe1" : "";
  return { relevance, tags, game };
}

const unxml = (s) => String(s ?? "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const pick = (s, re) => unxml((s.match(re) || [])[1] || "");

async function youtubeChannel(ch) {
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`${r.status}`);
  const xml = await r.text();
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
    const title = pick(e, /<title>([^<]*)<\/title>/);
    const text = pick(e, /<media:description>([\s\S]*?)<\/media:description>/);
    return {
      src: "youtube", who: ch.name, title, text: text.slice(0, 500),
      url: `https://www.youtube.com/watch?v=${pick(e, /<yt:videoId>([^<]*)<\/yt:videoId>/)}`,
      at: pick(e, /<published>([^<]*)<\/published>/),
      views: Number(pick(e, /<media:statistics views="(\d+)"/)) || null,
    };
  });
}

async function redditToken() {
  const id = process.env.REDDIT_CLIENT_ID, secret = process.env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) return null;
  const r = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: { "User-Agent": UA, Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!r.ok) throw new Error(`Reddit token: ${r.status}`);
  return (await r.json()).access_token;
}

async function reddit(token, url) {
  const r = await fetch(`https://oauth.reddit.com${url}`, { headers: { "User-Agent": UA, Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`${r.status}`);
  return ((await r.json()).data?.children || []).map(({ data: d }) => ({
    src: "reddit", who: `r/${d.subreddit}`, title: d.title, text: String(d.selftext || "").slice(0, 600),
    url: `https://www.reddit.com${d.permalink}`, at: new Date(d.created_utc * 1000).toISOString(),
    votes: d.score, comments: d.num_comments, flair: d.link_flair_text || "",
  }));
}

async function youtubeSearch(q) {
  const key = process.env.YOUTUBE_API_KEY;
  const after = new Date(Date.now() - 3 * 864e5).toISOString();
  const r = await fetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=date&maxResults=25&publishedAfter=${after}&q=${encodeURIComponent(q)}&key=${key}`);
  if (!r.ok) throw new Error(`${r.status}`);
  return ((await r.json()).items || []).map((v) => ({
    src: "youtube", who: v.snippet.channelTitle, title: unxml(v.snippet.title), text: unxml(v.snippet.description).slice(0, 500),
    url: `https://www.youtube.com/watch?v=${v.id.videoId}`, at: v.snippet.publishedAt, views: null, found: `search: ${q}`,
  }));
}

async function main() {
  const src = JSON.parse(await readFile(path.join(ROOT, "data", "scout-sources.json"), "utf8"));
  let prev = { items: [] };
  try { prev = JSON.parse(await readFile(OUT, "utf8")); } catch { /* first run */ }
  const found = [];
  const status = {};

  let ok = 0;
  for (const ch of src.youtube || []) {
    try { found.push(...(await youtubeChannel(ch))); ok++; } catch (e) { log(`YouTube ${ch.name}: ${e.message}`); }
    await sleep(500);
  }
  status.youtube = `${ok}/${(src.youtube || []).length} channels`;

  try {
    const token = await redditToken();
    if (!token) status.reddit = "off – add REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET secrets";
    else {
      let n = 0;
      for (const sub of src.reddit?.subs || []) {
        try { found.push(...(await reddit(token, `/r/${sub}/new?limit=100&raw_json=1`))); n++; } catch (e) { log(`r/${sub}: ${e.message}`); }
        for (const q of src.reddit?.queries || []) {
          try { found.push(...(await reddit(token, `/r/${sub}/search?q=${encodeURIComponent(q)}&restrict_sr=1&sort=new&t=week&limit=50&raw_json=1`))); } catch (e) { log(`r/${sub} "${q}": ${e.message}`); }
          await sleep(1100); // Reddit: 100 requests per minute for OAuth clients
        }
      }
      status.reddit = `${n}/${(src.reddit?.subs || []).length} subreddits`;
    }
  } catch (e) {
    status.reddit = `error: ${e.message}`;
    log(status.reddit);
  }

  if (process.env.YOUTUBE_API_KEY) {
    let n = 0;
    for (const q of src.youtubeSearch || []) {
      try { found.push(...(await youtubeSearch(q))); n++; } catch (e) { log(`YouTube search "${q}": ${e.message}`); }
    }
    status.youtubeSearch = `${n}/${(src.youtubeSearch || []).length} searches`;
  } else status.youtubeSearch = "off – add a YOUTUBE_API_KEY secret";

  const now = new Date().toISOString();
  const keepAfter = Date.now() - KEEP_DAYS * 864e5;
  const byUrl = new Map(prev.items.map((x) => [x.url, x]));
  let fresh = 0;
  for (const it of found) {
    if (!it.at || Date.parse(it.at) < keepAfter) continue;
    const r = rate(`${it.title} ${it.flair || ""}`, it.text, it.src === "youtube" ? 0.5 : 1);
    if (r.relevance < MIN_RELEVANCE) continue;
    const old = byUrl.get(it.url);
    if (!old) fresh++;
    byUrl.set(it.url, { ...it, ...r, ...(old?.checked ? { checked: old.checked } : {}), firstSeen: old?.firstSeen || now, hidden: it.src === "reddit" && (it.votes ?? 0) < 25 && r.relevance >= 4 });
  }
  const items = [...byUrl.values()].filter((x) => Date.parse(x.at) >= keepAfter)
    .sort((a, b) => b.firstSeen.localeCompare(a.firstSeen) || b.relevance - a.relevance || b.at.localeCompare(a.at));
  await writeFile(OUT, JSON.stringify({ generatedAt: now, status, items }, null, 1) + "\n");
  log(`scout.json: ${items.length} items (${fresh} new) – ${JSON.stringify(status)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
