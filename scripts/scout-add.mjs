// Adds Reddit finds to site/data/scout.json (the Scout page). Reddit gives out no API keys without
// manual approval (Nov 2025) and blocks automated reading, so once a day – when the owner talks to
// Claude in the desktop app – Claude runs a few Google searches limited to Reddit and the past week,
// reads the result titles and snippets, and stores the promising threads here. The link is a Reddit
// search for the exact title (Google hides the thread URL). data/scout-reddit-log.json records the days
// that were scanned.
//
//   node scripts/scout-add.mjs finds.json
//
// finds.json: [{ title, sub, age?, comments?, summary, game: "poe1"|"poe2", idea: true|false }]
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rate } from "./scout.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "site", "data", "scout.json");
const LOG = path.join(ROOT, "data", "scout-reddit-log.json");

const finds = JSON.parse(await readFile(process.argv[2], "utf8"));
let data = { items: [] };
try { data = JSON.parse(await readFile(OUT, "utf8")); } catch { /* none yet */ }
let log = { runs: [] };
try { log = JSON.parse(await readFile(LOG, "utf8")); } catch { /* first run */ }

const now = new Date();
// "2 hours ago" / "3 days ago" → a date; no age → today (Google's "past week" filter was used)
const when = (age) => {
  const m = String(age || "").match(/(\d+)\s+(minute|hour|day|week)/);
  if (!m) return now.toISOString();
  return new Date(now - Number(m[1]) * { minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5 }[m[2]]).toISOString();
};
const byUrl = new Map(data.items.map((x) => [x.url, x]));
let added = 0;
for (const f of finds) {
  const title = String(f.title || "").replace(/\s*(\.\.\.|…)\s*$/, "").trim();
  const sub = (f.sub || "r/pathofexile").replace(/^\/?/, "");
  if (!title) continue;
  const url = `https://www.reddit.com/${sub}/search/?q=${encodeURIComponent(`"${title}"`)}&restrict_sr=1`;
  if (byUrl.has(url)) continue;
  const r = rate(title, f.summary || "");
  byUrl.set(url, {
    src: "reddit", who: sub, title, text: f.summary || "", url, at: when(f.age),
    votes: null, comments: f.comments ?? null,
    relevance: Math.max(r.relevance, f.idea ? 6 : 3), tags: r.tags.length ? r.tags : ["money"], game: f.game || r.game,
    firstSeen: now.toISOString(), via: "claude", hidden: !!f.idea && (f.comments ?? 0) < 25,
  });
  added++;
}
data.items = [...byUrl.values()].sort((a, b) => b.firstSeen.localeCompare(a.firstSeen) || b.relevance - a.relevance);
data.status = { ...(data.status || {}), reddit: `Claude's Google scan ${now.toISOString().slice(0, 10)} (${added} new)` };
await writeFile(OUT, JSON.stringify(data, null, 1) + "\n");
log.runs = [...(log.runs || []), { date: now.toISOString().slice(0, 10), at: now.toISOString(), found: finds.length, added }].slice(-60);
log.lastDate = now.toISOString().slice(0, 10);
await writeFile(LOG, JSON.stringify(log, null, 1) + "\n");
console.log(`scout.json: +${added} Reddit items (${finds.length} found); log ${log.lastDate}`);
