# PoE Craft EV

A static page (GitHub Pages) that lists profit crafts for Path of Exile 1 with **expected cost, sell price and expected profit**, based on the current economy. A **PoE 1 / PoE 2** switch at the top changes game (see [PoE 2](#poe-2)).

- **Costs** (currency, essences, fossils, lifeforce, beasts, bases, cluster bases) come from **poe.ninja**.
- **Sell prices of finished items** and **prices of fractured bases** come from the **official trade API**, instant-buyout listings only. The sell price is a price that sells, not the median ask: the lower quartile of the cheapest listings when 8+ are listed, otherwise the 2nd cheapest – with only a few listings the median is set by a couple of hopeful asks. Listings older than 5 days are left out when at least 3 newer ones exist – an item listed for a week has usually not sold at that price. The age limit can be changed in ⚙ Settings, and the Supply column shows how many of the cheapest listings are old.
- Every entry links to the trade search for the finished item, the base, and **poe.ninja Builds** filtered on the relevant notable/skill (so you can see how many people use something similar).
- Sort by profit, cost, 90% budget, margin, loss risk, confidence, trend or supply; filter by league phase, budget and slot. Click a row for the step-by-step process and a cost breakdown per method.

Two tabs:

- **Crafts** – gear and cluster jewel crafts.
- **Fractured Bases** – which bases are worth fracturing, priced three ways: **Fracturing Orb** (roll the mod on a 4+ mod rare, then 1/4–1/4.3), **Fractured Fossil** (the mod has to roll and be the fractured one) and **buy an item that already has the mod** and Fracturing Orb it (a miss means buying another). The cheapest counts. "Used by" links each base to the crafts that start from it, and those crafts show whether fracturing your own base beats buying one.
  - **Fracture scan** – on top of the hand-picked bases, `scripts/gen-scan.mjs` generates candidates weekly: for every armour slot (helmet, body, gloves, boots, shield) and defence type (Ar, Ev, ES and the three hybrids) the top-tier base crafters pay most for at ilvl 86 on poe.ninja (100+ listings), combined with every mod worth fracturing that can roll on it – life, pure % defence, the % defence + stun recovery hybrid, fire/cold/lightning/chaos resistance, suppress, movement speed and the Hollow Fossil abyssal socket – at their top tier (T1) only. Flat defence only exists as hybrids on armour and is left out. Where a Deafening essence guarantees the mod, the Fracturing Orb route uses it; the Fractured Fossil route is priced alone and with the matching helper fossil. That is ~500 trade searches (the fractured item to sell and the item with the mod to buy), but all searches on one base differ in a single mod, so they are priced **per group**: one search for any of the group's mods, sorted by price, shows every mod's cheapest listings; mods with fewer than 3 go to another round that leaves out the mods already priced (up to 4 rounds). About 2.5 mods per search instead of 1 – e.g. 8 mods on Haunted Bascinet in 3–4 searches. The scan only needs each mod's 2nd cheapest, so the prices are the same; the listing count of a mod is only updated when a search saw all its listings. A group is refreshed when any of its searches is due (profitable ones every 3 hours, small losses 8, big losses 22), with at most 20 searches per run. Filter them with *Source* and *Defence*.

- **Vaal (uniques)** (in the Crafts tab, *Group → Vaal*) – buy an uncorrupted unique and Vaal Orb it until a corrupted implicit that sells far above its cost (e.g. Aurseize + Curse Enemies with Despair on Hit: 1/110 per orb, ~7 div expected for a 30 div item). Chance = 1/4 × the implicit's weight in the slot's corrupted pool (RePoE); every miss uses up the unique. Most unique + implicit pairs lose money – the implicit is cheap on most uniques – so a **Vaal scan** (`scripts/gen-vaal.mjs`, `.github/workflows/vaal.yml`, at night) finds the ones that pay:
  - candidates: uniques poe.ninja lists at ≤ 60c with 100+ listings, no variants (~830); it runs at night (23–10 Stockholm time) every ~3 hours with 120 trade searches (~20 uniques), screening those screened longest ago, most listed first, so the list is covered in about a week;
  - one search per unique for corrupted copies priced above 1.5 × the lowest break-even, reading each listing's implicit (up to 3 rounds, each leaving out the implicits already seen);
  - an implicit seen at least twice above 1.5 × its own break-even is checked with a count search for copies *below* that (needs no fetch): two or more there and it is dropped (e.g. Aegis Aurora + max res, asked at 60 div but sold from 1 div);
  - the pairs that pass (best 30) become entries in `data/vaal-scan.json` → `data/vaal.src.mjs`, priced by the normal update with an unfiltered sell search. The uncorrupted unique comes from poe.ninja, or from trade with an item level when the implicit needs one (e.g. max res needs 80). Searches cap links at 4.
- **Flasks** (*Group → Flask*, `data/flasks.src.mjs`) – magic utility flasks with a wanted prefix + suffix: 25 % increased effect (Mageblood) or T1 duration or Gain 3 Charges when Hit, with T1 armour / evasion / movement speed / elemental resistances during effect. All utility flasks share one mod pool, so the odds are exact (RePoE weights): Alt + Aug spam is a × b per alt (e.g. effect + T1 armour 1/631), and for charges-when-hit flasks also buy one with the prefix and a bad suffix, then Annul/Aug (½ of the annuls take the prefix). The base is a white ilvl 85 flask at a rough 1c.

Per craft the page also shows:

- **90% budget** and **loss risk** – each craft is simulated thousands of times: the budget that finishes it in 90% of runs, and how often a run costs more than the item sells for. Expected value alone hides that a 1/591 craft can take 1 500 tries.
- **Less noise** – *Min profit* (default 0.5 div; empty shows everything, losses included) and *Hide without sell price* are on by default. On the Fractured Bases tab, *Group by slot and mod* shows one row per slot (Gloves, Body Armour…) with the best profit in it; opened, one row per mod with the best base first and the others behind “N other bases”.
- **Estimated sales** – sales are not public, so each search remembers the items among its cheapest listings; an item that is gone at the next look while it would still be in view (cheaper than the dearest listing seen) is counted as sold (a reprice keeps the item id; delistings count too, so it is an upper bound). From that the page shows **sold/day**, the **median sold price** (used as the sell price once 3+ sales were seen – switch off in ⚙ Settings) and, under *Market*, **how long 1, 5 or 10 copies take to sell** at the sell price with buyers taking the cheapest first – i.e. how many you can make before you flood the market. *Min sold/day* hides slow sellers.
- **Confidence** (High/Medium/Low) – based on number of listings, how many of the cheapest are 5+ days old, price spread, age of the sell price, estimated chances, approximate trade searches and missing prices. Hover for the reasons.
- **Trend** – expected profit per day for the last 30 days (from daily price snapshots in `history.json`), sorted by 7-day change.

**Settings** (saved in your browser): treat lifeforce as free if you farm Harvest, sell at a % of market (undercutting), and override the price of any currency/essence/fossil/beast. Filters, tab and sort are remembered too.

Methods and guide probabilities come from WizChamp's *League Start Wealth Plan* (3.30), Pohx's Righteous Fire crafting guides ([pohx.net/crafts](https://pohx.net/crafts), 3.30) and Maxroll's Crafting Resources. Recombinator crafts are left out – after the 3.30 nerf a recomb hits ~5%, so they are not worth it. Each entry shows its source. Where the target is a specific mod, chances are **computed from real mod weights** (RePoE game data) and marked **data**: alt odds analytically, Fractured Fossil rerolls by simulation. The rest are the guide's numbers, or my estimates marked **≈** where neither exists.

## How updating works

poe.ninja and the trade API don't allow calls straight from a web page (CORS), so a GitHub Action (`.github/workflows/update.yml`) runs **every 30 minutes**:

> GitHub's own schedule never fired for this repo, so `.github/workflows/ticker.yml` keeps the rhythm: it starts the price update, waits 30 minutes and starts itself again (a `workflow_dispatch` sent with the `GITHUB_TOKEN` may start new runs). Pushing that file starts the chain; *Actions → Price ticker → Disable workflow* stops it.

1. `scripts/build-crafts.mjs` turns `data/crafts.src.mjs` (+ `data/fractured.src.mjs`) into `site/data/crafts.json`.
2. `scripts/update.mjs` fetches all poe.ninja prices and runs up to 48 trade searches (12 runs × 48 = 576, just under GGG's 600 searches per 6 h per IP). Prices matter most where a craft makes money, so `scripts/priority.mjs` works out a rough profit for every craft from the latest prices: searches for crafts that make a profit or are within 20 % of breaking even are *hot* and aim to be at most 2 hours old, small losses (down to −60 %) *warm* at 3 hours, big losses 6 hours (fracture scan: 3, 8 and 22 hours, so nothing waits more than about a day). The most overdue go first, so if searches run short everything ages in proportion and the hot ones stay freshest. Craft searches that are due (at least their target age) go before the scan; ones not yet due only use what the scan leaves, and nothing under half its target age is searched again. The scan never keeps more than half of a run for itself, so due craft searches always get the other half. Before each search the run checks GGG's rate-limit headers and, when a window has one slot left, waits until its own oldest search in that window drops out, so it doesn't run into a 429. GitHub runs from its own servers, so none of this uses your own trade-site limit. At night (23–10 Stockholm time) the timed runs do 30 searches instead of 48 and the Vaal scan gets the rest, so GGG's limit is used in full; the timed runs also update both games (whatever *Auto-update* says), fetch all 20 cheapest listings per search while GGG's fetch limit has room (better prices and sales estimates), and start the odds job once a night (fracture-scan candidates and odds from RePoE + poe.ninja – no trade searches; all odds are recomputed when RePoE has a new game version). By day the price updates have the whole limit. Searches that have never run (new crafts, a new scan) are done in one long fill run of up to 300 searches. Identical searches are shared (most fractured bases use the same search as the craft that starts from them).
3. A daily snapshot of the prices is added to `site/data/history.json` (last 60 days) for the trend graphs.
4. `site/` is published to GitHub Pages.

A second workflow (`.github/workflows/odds.yml`, weekly + manual) runs `scripts/gen-scan.mjs` (picks the fracture-scan bases and mods → `data/scan.json`) and `scripts/compute-odds.mjs`, which downloads RePoE mod weights and recomputes `data/odds.json` (~15 min with the scan). Run it after a game patch. `ONLY_MISSING=1` computes only odds that are not in `data/odds.json` yet.

The page shows in red if the poe.ninja prices are older than 90 minutes.

## Setup

1. Create a **public** repo on GitHub (Pages and unlimited Action minutes are free for public repos) and push this folder to `main`.
2. **Settings → Pages → Source: GitHub Actions.**
3. **Actions → "Update prices and publish" → Run workflow** (the first time you can set the trade budget higher, max ~100).
4. Optional: **Settings → Secrets and variables → Actions → Variables → `LEAGUE`** to pin a league. Otherwise the current challenge league is picked automatically.

Note: GitHub disables scheduled runs in repos with no activity for 60 days – a commit or a manual run starts them again.

## Adding or changing an entry

Edit `data/crafts.src.mjs` (WizChamp crafts), `data/pohx.src.mjs` (Pohx/Maxroll crafts), `data/community.src.mjs` (other creators), `data/vaal.src.mjs` (Vaal a unique for a corrupted implicit: chance = 1/4 × the implicit's weight in the slot's corrupted pool, a miss uses up the unique; `sell`/`base.trade` take `name` for the unique and `mutated: false` to leave out Foulborn) or `data/fractured.src.mjs` (hand-picked fractured bases; the scan is generated). Fodder bases bought for a step can be cost items named `base:<name>|<influence>|<ilvl from>-<ilvl to>` (priced from poe.ninja). Beastcraft Hinekora's Lock on a magic item = recipe `Beast: Hinekora Lock` (Craicic Croaker + Black Mórrigan). Each craft has:

- `sell` – trade search for the finished item (mod texts exactly as in the trade API, e.g. `+# to Level of all Minion Skill Gems`; weapon mods are often `... (Local)`).
- `methods[].base` – `ninjaBase`, `ninjaCluster`, `trade` (fractured bases) or a fixed `chaos`.
- `methods[].stages` – cost per attempt + chance (`"1/98"`). `restart: true` if a miss destroys the item, `est: true` if the chance is an estimate.
- `odds` on a stage (optional) – `{ kind: "alt" | "fossil" | "reforge" | "essence", base, ilvl, target(s): { stat, min, type? }, anyOf (alt), fossils, tag, essence, influences }` makes `compute-odds.mjs` compute the chance from game data (RePoE stat ids).
- `phases` – `start`, `v1`, `mid`, `late`.
- `usage` – `keypassives` / `skills` for the poe.ninja Builds link.

Check that all mod texts exist:

```
curl -s -A "poe-craft-ev" https://www.pathofexile.com/api/trade/data/stats -o stats.json
node scripts/build-crafts.mjs --check stats.json
```

Run locally (Node 18+): `node scripts/build-crafts.mjs && TRADE_BUDGET=10 node scripts/update.mjs`, then serve `site/` with any static server.

## PoE 2

The switch at the top (or `?game=poe2` in the address) loads the PoE 2 version: its own data in `site/data/poe2/`, its own settings, and prices in **exalted orbs** (poe.ninja prices PoE 2 in divines, too coarse for currency) instead of chaos.

- `update.yml` runs `GAME=poe2 node scripts/build-crafts.mjs` and `GAME=poe2 node scripts/update.mjs`: poe.ninja's `/poe2/` exchange (currency, essences, runes, omens, …) and the `trade2` API (`/api/trade2/search/poe2/{league}`, instant buyout).
- **PoE 2 crafts** (`data/poe2/crafts.src.mjs`) – the first 1.0 crafts are deterministic, so they need no mod weights (RePoE has no 1.0 data yet): buy a magic base with one high-tier mod and use an essence, which turns it rare and adds its guaranteed mod – e.g. Razor Quarterstaff / Gemini Crossbow / Warmonger Bow with 155%+ increased Physical Damage + Greater Essence of Abrasion, Stalking Spear + Greater Essence of Haste, 30% movement speed boots or +3 Spell / Minion Skills amulets + Greater Essence of the Body. Also staff / wand (+spell levels + Alacrity), body armour (life + Enhancement), belt (life + Insulation), ring (all res + Body), gloves (attack speed + Body) and helmet (+2 minion + Body). Bases and sell prices come from trade2. **Essence scan** (`data/poe2/essence-scan.src.mjs`): every sensible magic base + essence pair per item class (bows, crossbows, spears, quarterstaves, maces, flails, wands, staves, amulets, rings, belts, body armour, helmets, gloves, boots – ~55 pairs), searched by item class and priced like the fracture scan: grouped searches (pairs that differ only in the bought mod share one), half of PoE 2's searches as quota. **Reforging Bench** (*Group → Bench*): the 1.0 bench turns 3 of an essence, rune or Delirium liquid into 1 of the next tier; both sides are on poe.ninja (`sellNinja`), so these ~80 recipes cost no trade searches and show when a step turns profitable. Timed runs only update PoE 2 when *Auto-update* (⚙ Settings) is *Both* or *PoE 2*.
- **Scout** (`scout.html`, `scripts/scout.mjs`, `.github/workflows/scout.yml`) – once a night, new videos from the PoE channels in `data/scout-sources.json` (YouTube RSS, no key) and, with the optional secrets `REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET` (a Reddit "script" app) and `YOUTUBE_API_KEY`, new posts in the PoE subreddits and YouTube searches. Ranked by what they talk about (money, crafting, farming, league start – PoE only), not by votes; a Reddit post with few votes that talks about money and crafting is marked *overlooked?*. Kept 14 days; the page marks what is new since your last visit.
- **Health check** – every run checks whether the trade prices keep up: how far past their target age (scripts/priority.mjs) the craft and scan searches are, how many never ran or failed, and how often runs stopped at GGG's limit. `trade.json` gets `health` (ok / warn / bad with messages) and `healthLog` (last 48 runs); the page shows a warning under the status when it isn't ok.
- **Schedule** (`GATHER=on`, while the owner levels): 23–10 gather (30 price searches a run, full listing fetches, the Vaal scan), 10–20 mixed (40 searches, Vaal only before 14), 20–23 play (48 searches, no Vaal – the owner's usual playing hours). With the PoE 2 focus the Vaal scan runs every ~6 h at most.
- **One game or both per run.** The page's *↻ Update now* buttons start a run for PoE 1, PoE 2 or both. Timed runs (every 30 min) update the game(s) in the Actions variable `AUTO_GAMES` (`poe1`, `poe2` or `both`; default `poe1`), which ⚙ Settings can change if the token also has *Variables: Read and write*. A push updates both, but only runs searches that have never run (new crafts) – the timed runs already use nearly all of GGG's limit. A skipped game keeps its last published files (`KEEP_ONLY=1`). PoE 1 (`/api/trade`) and PoE 2 (`/api/trade2`) have separate search limits (seen 15 Dec 2026: PoE 1 searched fine right after PoE 2 got a 429), so PoE 1 keeps the whole budget and PoE 2 gets its own, sized to its searches.
- Between leagues (e.g. before 1.0 starts) it prices **Standard**. Pin a league with the Actions variable `LEAGUE2`.
- Crafts go in `data/poe2/crafts.src.mjs` (same model; trade2 stat texts drop the leading "+"; no poe.ninja base prices, so bases are trade searches or fixed prices). Until there are any, the page shows the live PoE 2 currency prices.

Not affiliated with or endorsed by Grinding Gear Games.
