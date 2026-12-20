# Handoff – for an AI assistant picking up this project

This file lets another AI assistant (on another computer, without access to earlier chats) continue the work without missing anything. It is kept up to date by the assistant working on the project; the README describes *how the site works*, this file describes *how to work with the owner, what was decided and what is open*. Last updated: **2026-12-17**.

## What this is

**PoE Craft EV** – https://jorzy.github.io/poe-craft-ev/ – a static GitHub Pages site that shows which crafts in Path of Exile 1 and 2 make a profit: expected cost, chance, risk, sell price and supply, from live poe.ninja prices and the official trade API. GitHub Actions fetch the prices around the clock; the page computes everything in the browser.

- `site/` – the page (`index.html` + `app.js` crafts, `scout.html` + `scout.js`, `tablets.html`, `advice.html`, `multiselect.js`, `style.css`), and `site/data/…` (generated JSON; PoE 2 under `site/data/poe2/`).
- `data/*.src.mjs` – PoE 1 craft definitions; `data/poe2/crafts.src.mjs`, `essence-scan.src.mjs`, `fracture-scan.json` – PoE 2. `node scripts/build-crafts.mjs` (and `GAME=poe2 …`) turns them into `site/data/[poe2/]crafts.json`.
- `scripts/update.mjs` – fetches poe.ninja + trade, writes prices/trade/history JSON. `scripts/priority.mjs` – which trade searches to refresh first (hot/warm/cold by rough profit). **Capacity scale (20 Dec):** each run compares the searches a day the targets ask for with what GGG gives (budget × 48 runs × 0.85, half craft / half scan) and stretches the targets by that factor (PoE 2 then: scan ×2.8, craft ×1.6; PoE 1 craft ×3.2). The scan uses the stretch in its queue and health check; craft searches keep their own targets in the queue (freshest craft prices) and only the health check is judged by the stretched ones. Health also ignores 5xx errors and runs that hit the 429 after using ≥70 % of their budget – every status report until then had a "something failed overnight" warning. Never-run searches go first (fill mode); a search never priced because of a 429 counts as due (overdue ≥ 1.5) but not first – putting it first (18–20 Dec) let two groups that 429'd every run eat the whole scan quota.
- `scripts/gen-fracture2.mjs` – generates the PoE 2 fracture candidates from RePoE. `scripts/gen-scan.mjs`, `compute-odds.mjs` – PoE 1 fracture scan and odds. `scripts/scout.mjs` – nightly YouTube scout; `scripts/scout-add.mjs` – adds Reddit finds found by the assistant.
- **PoE 2 fracture push (20 Dec, owner: "100% focus on the fracture data"):** trade2 stops a runner after ~12 searches whatever the spacing (28 s apart still 429ed after 12 in 6 min), so PoE 2-only runs wait out the 429's retry-after (600 s) and go on (WAIT_ON_429=1, at most 3 waits, healthLog `waits`/`rateLog`) – ~24 searches a 25-minute run instead of 12. FOCUS_CRAFTS=p2-frac- makes fracture searches 10× as overdue and the scan may use 3/4 of the run. **Remove FOCUS_CRAFTS once the fracture data is in** (owner: then back to normal so the rest isn't starved).
- **Local trade stats (20 Dec):** weapon attack speed and armour % evasion / % armour are local – use "#% increased Attack Speed (Local)", "#% increased Evasion Rating (Local)", "#% increased Armour (Local)". The plain texts are the global stats (gloves attack speed): armour fracture searches found 0 items and weapon attack-speed rows the wrong ones until then.
- **PoE 1 is off (owner, 20 Dec):** with FOCUS=poe2 (the default) timed runs and pushes update PoE 2 only and the Vaal scan (PoE 1) doesn't start; the page's update buttons can still run PoE 1 by hand.
- Workflows: `update.yml` (prices, every 30 min via `ticker.yml`; the ticker's schedule is only a watchdog outside the `ticker` group – as a tick it was cancelled 3–4×/day, which the owner saw as nightly failures), `vaal.yml`, `odds.yml`, `scout.yml`.
- Owner's own logs from in-game tests: `data/poe2/bench-reforge-log.json` (Reforging Bench random essence results), `data/poe2/gem-corrupt-log.json` (Vaal on gems).

Read the README for the full mechanics (pricing rules, queue, schedule, fracture scan, etc.).

## Working rules (important)

- **Language:** the owner writes Swedish – answer in Swedish. Everything on the site, code and commit messages is in English.
- **Git identity:** commit only as `git -c user.name=Jorzy -c user.email=Jorzy@users.noreply.github.com commit …`. Never use any other name or email. End commit messages with a `Co-Authored-By:` line for the assistant.
- **Never run pathofexile.com trade/trade2 searches or fetches from the owner's computer** – they use the owner's own GGG rate limit. Prices come from the GitHub runs only. To test `update.mjs`, dry-run it in a *copy* of the repo with the offline mock: `MOCK_STATS=<saved trade stats.json> GAME=poe2 PREV_TRADE_URL=https://jorzy.github.io/poe-craft-ev/data/poe2/trade.json node -r ./scripts/dev/mock-trade.cjs scripts/update.mjs` (Node 17 needs `--experimental-fetch`). Check it reaches "Done" for both games before pushing changes to `update.mjs`.
- **Never** bypass Cloudflare or CAPTCHAs, never accept Google's consent banner, never enter passwords/tokens/secrets (the owner creates keys themselves), don't open reddit.com in a browser (blocked) – the owner pastes thread text when needed.
- **GGG limits:** PoE 1 (`/api/trade`) and PoE 2 (`/api/trade2`) have separate limits. trade2 answers 429 (retry after 600 s) after 11–12 searches per runner IP although no advertised rule is reached, so PoE 2 runs stop at 11 searches. Don't try to get more searches by running more often from new IPs – that would be working around GGG's limit (the owner agreed).
- **PoE 1 and PoE 2 pages should look and work as alike as possible** – but **ask before changing the page of the game not currently being worked on**.
- Fresh prices matter most; decisions are made from them.

## The owner's preferences and routine

- **Focus:** PoE 2, ~95 % of the effort, from 2026-12-13 to about 2027-01-10 (Actions variable `FOCUS`, default `poe2`).
- **Playing hours:** 19–23 Stockholm time. Schedule (GATHER off, default since 2026-12-17): 19–23 "play" (48 searches, no Vaal scan), 23–19 "gather" (30 searches, full fetches, Vaal scan only starting before 13).
- **Daily scout:** when the owner writes and `data/scout-reddit-log.json` → `lastDate` isn't today: (0) health check (`health` in live `data/[poe2/]trade.json`), (1) Google → Reddit (`site:reddit.com/r/PathOfExile2 …`, past day/week; stop on CAPTCHA), (2) verify the mechanic (patch notes, poe2db, RePoE, second source), (3) price it with the site's data, (4) add to the site when verified and profitable, ask when the mechanic is new/uncertain, Scout page only when unpriceable, (5) record with `node scripts/scout-add.mjs finds.json`, commit, push.
- **What the scout should find:** method guides ("how I made X divines", market-gap methods) and lists of cheap strategies with costs and steps – older threads count if still relevant. Early Access methods that are dead in 1.0: anything with the recombinator (removed), and fracturing with a desecrated mod as the 4th mod (needs 4 fracturable mods). The advice page's "Things that changed in 1.0" lists more.
- **Decision rules:** low volume in a league's first week is normal (don't block on it). Mechanics unchanged since PoE 1 / PoE 2 Early Access can be assumed – add them labelled "assumed", don't ask.
- **Status reports** include Omen of Putrefaction and Preserved Rib prices (17 Dec: 41.8 ex and 12.9 ex).
- Likes: small, clearly visible UI elements (e.g. page buttons, gold border on an active search), checkbox filters where everything starts ticked and you untick what to hide.

## Owner's in-game situation (17 Dec 2026)

PoE 2, level 74, Str 150 / Dex 101 / Int 42, about 6 div + 38 chaos + 66 ex (~1 700 ex). Mostly farming; cheap crafts on the side. Can only engrave/equip gems up to level ~17 at this level (level 19 gems need character level 84, level 20 need 90 – the gem must be equipped to level it with an uncut gem).

## PoE 2 features built (what and why)

- **Essence crafts** (magic base with one good mod + essence → rare) priced at the **2nd cheapest** listing (`sellLow`): the search matches any base, and six body armours listed at quartile prices didn't sell (16 Dec).
- **Essence scan** (`essence-scan.src.mjs`): every class × base mod × essence, incl. one/two-handed swords with % phys or +4/+5 melee levels.
- **Reforging Bench** 3→1 recipes and **random essence reforge** (confirmed in 1.0: free, the 3 must be the same type, result can repeat; odds assumed equal – owner's results logged, 28 Greater so far).
- **Combine:** 300 Simulacrum Splinters → Simulacrum.
- **Transmute + Augment, sell the magic base** (owner's method, 18 Dec): white popular base at the lowest ilvl that rolls the wanted tiers, Greater Transmutation (+ Greater Augmentation if the first mod went to the other side), sell magic so buyers can essence it. Greater orbs have minimum modifier level 44 (poe2db), so low tiers can't roll. `scripts/gen-transaug2.mjs` (RePoE, edit its TARGETS list to add items) → `data/poe2/transaug-scan.json` → `transAug()` rows (group Gear, ids `p2-ta-*`). Weapons use one base type; armour and jewellery rows take any base of the slot (trade category) and use the worst defence-type group's chance (boots 30% MS, gloves 14% AS, body 200 life, helmet +2 minion, belt 140 life, ring 15% all res, amulet +3 spell / +3 minion – the mods the essence rows buy magic, so their sell searches are shared). Mod weights from Craft of Exile (`scripts/fetch-coe-weights.mjs` → `data/poe2/mod-weights.json`, run by hand per patch; RePoE has weight 1 for every PoE 2 mod). Classes new in 1.0 (Two Hand Sword/Axe, One Hand Sword, Claw, Dagger, Flail) have weight 1 everywhere on CoE and poe2db – unknown – so a target names a sister class (`weightsFrom`, Greatsword → Two Hand Mace). Real weights changed a lot: % phys T4–T2 ~2.3 % (not ~10 %), amulet +3 spell 0.26 %. Priced at the lowest wanted tier (T4 ~2 div per the owner, T2 4+ div) – conservative. Hybrid % phys + accuracy isn't counted (a T3 sold for 4 chaos).
- **Level 21 skill gems:** cheap uncut gem (level 18) + 20 % quality + Greater Jeweller's Orb (sets 4 sockets) + Vaal until +1 level (~1/8 assumed), then a level 20 uncut (the +1 stays). Confirmed working in 1.0 by the owner. Also **19+1 rows** (sold as corrupted level 20). A reshape row (level 20 gem → The Hooded One → level 20 uncut) was **removed 17 Dec**: the ~1 alch level 20 gems are Runeforged league gems, one trade search can't leave them out, and the uncut (~586 ex ≈ 2.4 div) is worth less than the owner's 3 div bar; normal level 20 gems are cut from that uncut, so they rarely list below it. Level 19 uncut is ~17 ex – not worth it either.
- **Fracture scan** on the **Fractured Bases** tab: any magic or rare item with the mod and at most 4 mods (owner, 17 Dec), Aug / Regal / Exalt up to exactly 4, Fracturing Orb → 1/4 (more than 4 mods would lower the odds). 1.0 rule, confirmed via poe2db: the orb needs ≥4 *fracturable* mods and desecrated mods can't be fractured, so the owner's earlier 3 mods + unrevealed desecrate trick at 1/3 is dead. ~137 candidates from RePoE (every class × mod at T1), searched grouped per class. A grouped search that didn't see all listings shows "≥N".
- **General advice page** (`advice.html`, both games with the game switch; content in `site/data/advice.json`, edited by hand): methods that work on many crafts, finding a market and selling, lessons from the leagues. Each item has game (poe1/poe2/null = both), status (tested/guide/unverified), steps/text, source and optional `prices` (poe.ninja names shown live). **When the owner shares a general method or a lesson (e.g. "Putrefaction was cheap later in the league"), add it there.** The owner's SSF route has desecrate (step 4) before the double exalt (step 5) – their choice.
- **Tablet rolling guide** (`tablets.html`, PoE 2 only): manual – each mod has a ready trade link; nothing is searched automatically (the owner prefers that). Per tablet type a "best combo" text and two stash-search regexes ("best" < 50 chars, "all" < 100) with copy buttons. Data: `site/data/poe2/tablets.json` from `scripts/gen-tablets2.mjs` (RePoE 1.0 mods that can actually roll + a saved trade2 stat list; run it again after a patch). In 1.0 several mods older guides named (three additional Breaches, Breach Splinters, Quantity of Items found, Expedition Artifacts) are unique-tablet only. Combo values come from 0.5.5 guides (Expedition Remnant + Duplicate Runic, Ritual rerolls + Omens); 1.0 prices and whether Regal/Exalt work on tablets are unverified.
- Site: Scout page split into PoE 1 / PoE 2; page buttons (Crafts / Scout / Tablet guide); checkbox-dropdown filters (all ticked = all); craft cost uses the cheaper of buying a fractured base and fracturing it yourself (both games).

## Open items

- **Gemcutter's Prism**: 1 % or 5 % quality each? The gem rows assume 4 prisms for 20 %. Ask the owner / verify.
- **3 Concentrated Liquid Suffering → Isolation** on the bench: in poe2db, not confirmed in 1.0.
- **Vaal on gems**: +1 level assumed ~1/8 without an omen (owner hit 1 in 20 – plausible bad luck). Log more results in `gem-corrupt-log.json`.
- Bench random reforge: switch from equal odds to logged odds once a tier has ~100 results.
- Add **Revelatory Wombgift** (300 Breach Splinters) as a Combine row when poe.ninja prices it.
- First full pass of the new fracture scan (~75 grouped searches at ~5 per run) – the health warning "new searches still waiting" goes away when done.
- **Tablet regexes**: not yet tried in the game (stash search length limit in 1.0 unknown, 50 or 250). Also open: can Regal/Exalted Orbs make tablets rare in 1.0, and what do the combos sell for? Ask the owner after they try.
- If healthLog runs between 19 and 23 show `mode: gather`, the Actions variable `GATHER=on` is set – ask the owner to clear it.

## Keeping this file current

Update the "Last updated" date and the relevant sections whenever a decision, rule, feature or open item changes – in the same commit as the change when possible.
