# PoE Craft EV

A static page (GitHub Pages) that lists profit crafts for Path of Exile 1 with **expected cost, sell price and expected profit**, based on the current economy.

- **Costs** (currency, essences, fossils, lifeforce, beasts, bases, cluster bases) come from **poe.ninja**.
- **Sell prices of finished items** and **prices of fractured bases** come from the **official trade API** (median of the cheapest listings, the very cheapest skipped).
- Every entry links to the trade search for the finished item, the base, and **poe.ninja Builds** filtered on the relevant notable/skill (so you can see how many people use something similar).
- Sort by profit, cost, margin, chance, supply or league phase. Click a row for the step-by-step process and a cost breakdown per method.

Two tabs:

- **Crafts** – gear and cluster jewel crafts.
- **Fractured Bases** – which bases are worth fracturing, priced both with a **Fracturing Orb** (get the mod on a 4+ mod rare, then 1/4–1/4.5) and with a **Fractured Fossil** (the mod has to roll and be the fractured one). "Used by" links each base to the crafts that start from it, and those crafts show whether fracturing your own base beats buying one.

Methods and probabilities come from WizChamp's *League Start Wealth Plan* (3.30). Where the guide gives no number, the chance is my estimate and marked **≈**.

## How updating works

poe.ninja and the trade API don't allow calls straight from a web page (CORS), so a GitHub Action (`.github/workflows/update.yml`) runs **every 30 minutes**:

1. `scripts/build-crafts.mjs` turns `data/crafts.src.mjs` (+ `data/fractured.src.mjs`) into `site/data/crafts.json`.
2. `scripts/update.mjs` fetches all poe.ninja prices and runs up to 40 trade searches (oldest first). GGG allows ~600 searches per 6 h, so each sell price refreshes roughly every two hours. Identical searches are shared (most fractured bases use the same search as the craft that starts from them).
3. `site/` is published to GitHub Pages.

The page shows in red if the poe.ninja prices are older than 90 minutes.

## Setup

1. Create a **public** repo on GitHub (Pages and unlimited Action minutes are free for public repos) and push this folder to `main`.
2. **Settings → Pages → Source: GitHub Actions.**
3. **Actions → "Update prices and publish" → Run workflow** (the first time you can set the trade budget higher, max ~100).
4. Optional: **Settings → Secrets and variables → Actions → Variables → `LEAGUE`** to pin a league. Otherwise the current challenge league is picked automatically.

Note: GitHub disables scheduled runs in repos with no activity for 60 days – a commit or a manual run starts them again.

## Adding or changing an entry

Edit `data/crafts.src.mjs` (crafts) or `data/fractured.src.mjs` (fractured bases). Each craft has:

- `sell` – trade search for the finished item (mod texts exactly as in the trade API, e.g. `+# to Level of all Minion Skill Gems`; weapon mods are often `... (Local)`).
- `methods[].base` – `ninjaBase`, `ninjaCluster`, `trade` (fractured bases) or a fixed `chaos`.
- `methods[].stages` – cost per attempt + chance (`"1/98"`). `restart: true` if a miss destroys the item, `est: true` if the chance is an estimate.
- `phases` – `start`, `v1`, `mid`, `late`.
- `usage` – `keypassives` / `skills` for the poe.ninja Builds link.

Check that all mod texts exist:

```
curl -s -A "poe-craft-ev" https://www.pathofexile.com/api/trade/data/stats -o stats.json
node scripts/build-crafts.mjs --check stats.json
```

Run locally (Node 18+): `node scripts/build-crafts.mjs && TRADE_BUDGET=10 node scripts/update.mjs`, then serve `site/` with any static server.

Not affiliated with or endorsed by Grinding Gear Games.
