# 🍺 IPAokay Dashboard

A read-only analytics dashboard over the IPAokay **Beers** and **Breweries** Notion databases — scores, ABV/rating correlation, brew-tag and brewery breakdowns, and logging trends. Deployed to **dashboard.ipaokay.co.uk**.

This is a companion to the existing [IPAokay Publisher](../IPAOkay) app (`post.ipaokay.co.uk`), which already writes into the same two Notion databases. This dashboard only reads from them.

---

## Architecture

| Layer | Tech |
|---|---|
| Hosting | Cloudflare Pages (Git-connected — auto-deploys on push to `main`) |
| Frontend | Vanilla JS, no build step: `index.html`, plus `map.js`, `map-data.js` and `review.js`, which load the first time they are needed |
| Backend | Cloudflare Pages Functions (`functions/`) |
| Data store | Cloudflare KV (`DASH_KV`) — `dataset` (beers and breweries), `site` (what the website has published), `log` (the last 20 sets of changes), `held` (why the last sync was not used, if it was not) |
| Nightly run | GitHub Actions, `.github/workflows/nightly-sync.yml`, 03:17 UTC |
| Image cache | Cloudflare R2 (`DASH_IMAGES`) — Notion's file URLs expire, so photos are downloaded once and served from R2 |
| Source of truth | Notion API v2022-06-28 (read-only) |

This deliberately mirrors the **IPAokay Publisher** setup (Pages + Functions + Git auto-deploy, same Notion token) rather than the Task Manager's separate-Worker-plus-Pages split — one Cloudflare project, one custom domain, nothing extra to wire up.

### Why sync + R2 image cache

Notion's `Image` file property returns temporary signed S3 URLs that expire after a few hours, so they can't be linked to directly. Clicking **Sync now**:

1. Pages Function `POST /api/sync` paginates both Notion data sources, joins Beers → Breweries, and writes the result to KV (`GET /api/data` serves this instantly — no live Notion calls on page load).
2. For any beer photo not yet cached, downloads the current signed URL once and stores it in R2, then serves it forever after from `GET /img/:id`.
3. To stay under Cloudflare's per-request subrequest limit, only ~20 new images are cached per click. On a database this size (990 photos), **click Sync now a handful of times** after first deploy to fully backfill the image cache — after that, only genuinely new beers need caching.

### Syncing by itself

- **Every night** the workflow asks for a sync, repeats until no photos are left to copy, then asks for the website comparison. A failed run shows in the repository's Actions tab. GitHub only runs schedules from `main`, and switches them off after 60 days without any activity in a public repository; the Actions tab has a button to turn them back on.
- **When the page is opened** and the data is more than 36 hours old, it syncs quietly, at most once every 6 hours in a browser. This covers a night that was missed.
- `/api/sync` will not run twice within a minute, because the address is public.

### When a sync looks wrong

A sync that would lose a large share of the diary at once is not used: more than a twentieth of the beers or breweries gone, or a twentieth of the beers without their name, score, strength, style, brewery or status, which usually means a property was renamed. The old data stays, `/api/sync` answers 409 with the reasons, and the page shows them with **Use it anyway** (`/api/sync?force=1`, which only works while a sync is being held) and **Sync again**. The rules are in `functions/_changes.js`.

### What the website has published

`POST /api/site` reads every beer from the website's own public WordPress API and keeps the list in KV. The page holds it against Notion under **Queue → Notion against the website**. It matches on the link first, then on the name when the score or strength agrees. If the website refuses, the last good list is kept and the page says how old it is. Nothing is ever written to Notion or to the website.

---

## Setup

### 1. Connect GitHub to Cloudflare Pages

Cloudflare dashboard → **Pages** → **Create application** → **Connect to Git** → select the `IPAokayDash` repository → build output directory `/` (root), no build command.

### 2. Create the KV namespace and R2 bucket

```bash
wrangler kv namespace create DASH_KV
wrangler r2 bucket create dash-images
```

Copy the KV namespace id into `wrangler.toml` (`REPLACE_WITH_KV_NAMESPACE_ID`), then in the Pages project → **Settings → Functions**, bind:
- KV namespace `DASH_KV` → the namespace you created
- R2 bucket `DASH_IMAGES` → `dash-images`

### 3. Set the Notion secret

Pages → **ipaokay-dashboard** → **Settings → Environment variables** → add `NOTION_TOKEN` (Secret) — reuse the same Notion integration token already used by the IPAokay Publisher project (it's already shared with both the Beers and Breweries databases).

### 4. Configure custom domain

Pages → **Custom domains** → add `dashboard.ipaokay.co.uk`.

### 5. First sync

Open the deployed site and click **Sync now**. Repeat a few times on first run so all ~990 beer photos get backfilled into R2 (see above).

### 6. Access control

The public address is open to anyone, and nothing can be edited from it.

The `*.pages.dev` addresses, previews included, can ask for a password: add a **Secret** called `DASH_PASSWORD` to the Pages project, for Production and for Preview, and deploy again. The browser then asks for a name (anything) and that password. Without the secret nothing changes. The nightly job is let through, because it only posts to `/api/sync` and `/api/site`, and neither gives any beers back.

A preview deployment shares the live KV and R2, so it shows live data. It can only sync if `NOTION_TOKEN` is also set for Preview.

---

## Local development

```bash
npm install -g wrangler
wrangler pages dev . --kv DASH_KV --r2 DASH_IMAGES
```

You'll need a `NOTION_TOKEN` available locally (e.g. `.dev.vars`, gitignored) to exercise `/api/sync` against real Notion data.

---

## Data mapping

### Beers (`e65103a556c14be78386ee6124ac536b`)

| Dashboard field | Notion property |
|---|---|
| Name | `Beer name` (title) |
| ABV | `ABV %` (number, 0–1) |
| Rating | `Rating` (number, 0–100) |
| Brew Tag / Family | `Brew Tag` (select) — grouped into families in `functions/_notion.js` |
| Brewery | `Breweries` (relation) |
| Photo | `Image` (file) → cached to R2, served via `/img/:id` |
| Pipeline status | `Photograph`, `Content` (status) |
| Logged | `Created time` |
| Posted | `Posted` (date), `Beer Link` (url) |

Intentionally excluded: `Instagram Caption`, `Caption Prompt`, `Page Content`, `Page Content Prompt`, `Diary` relation, `Scheduled` button.

### Breweries (`950e83c73ade492bb8aa5360951ea150`)

| Dashboard field | Notion property |
|---|---|
| Name | `Name` (title) |
| Summary | `Summary` (text) |
| Location | `📍` (text) |
| Website / Instagram / Hashtags | as named |
| Affiliate status | `Affiliate` (status) |

Brewery names in the Breweries table link out to `IPAOkay Link` (the brewery's page on ipaokay.co.uk) rather than its own `Website`, when set.

Beer count and average rating per brewery are computed client-side from the joined Beers array rather than trusting Notion's own rollups, so they always reflect the latest sync.

---

## The page

Nearly everything is in `index.html`: styles, then markup, then one script. Chart.js, the fonts and the icons load from a CDN. Three files load only when they are needed, and share the page's own functions: `map-data.js` (land outlines and places), `map.js` (the map) and `review.js` (the year in review). To preview it without Notion, serve the folder with any mock `/api/data` that returns `{ lastSyncedAt, beers, breweries }`; `site`, `log` and `held` are optional.

| Tab | What it answers |
|---|---|
| Summary | How many, how good, what you drink most, the newest and the best |
| Charts | When you drink, what you like, and how that has changed |
| Queue | What has been drunk and not yet written up, how long it waits, entries in Notion that look wrong or entered twice, and where Notion and the website disagree |
| Beers | The full list, with search, sorting, a photo view and filters that combine |
| Breweries | A list, a map, or two side by side |
| Styles | A list, or two side by side |
| Review | A year, or all of them, as cards to play through or save for Instagram |

The period and style in the header apply to every tab except Queue, which always covers all time, and Review, which has its own years.

**Counting.** Days and months are UK time. A beer made by two breweries counts for both. A beer leaves the queue once its `Content` is Posted or Scheduled, because by then the work is done. "Against that year" compares a score with the average for the year it was given, because the scoring has crept up. Beers that were all typed in on the first day are left out of the monthly chart until they are switched on.

**Photos.** They are 2 to 4 MB each, straight from the camera. `/img/:id?small` returns the preview the camera stored inside the file, about 10 KB. Lists only load that; cards and entries show it first and then sharpen. Older photos have no preview inside, but are under 120 KB anyway.

**Two side by side.** The sentence under the averages says whether the gap is more than luck would give over that many beers: it compares the gap with twice its standard error, and says so when there are too few scores to tell.

### Links

The address holds the view, so any page can be shared or bookmarked: `#beer/<id>`, `#beers?style=f:IPA|t:Gose&from=Scotland&abv=6-&score=80-100`, `#breweries?v=map`, `#breweries?v=compare&a=<id>&b=<id>`, `#styles?v=compare&a=f:IPA&b=t:Gose`, `#review?y=2026`. `f:` is a group of styles and `t:` a single one. Saved views are links with a name, kept in that browser only (`ipaokayDashViews_v1`).

### The map

A brewery goes where its `📍` in Notion says. The place names are looked up in `map-data.js`, which was built from GeoNames and Natural Earth. A place it does not know is listed under the map instead of guessed at; to add one, put `name,latitude,longitude;` in lower case at the front of its country in `MAP_DATA.places`. Squares that would overlap are nudged apart, so in a busy city they show the area and not the street.

Land: [Natural Earth](https://www.naturalearthdata.com/), by way of [world-atlas](https://github.com/topojson/world-atlas). Places: [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

### The year in review

Each card is drawn on a canvas, so the picture that is saved is the card on the page. Sizes are 1080×1920 for a story and 1080×1350 for a post. On a phone, saving opens the share sheet; on a computer it downloads. "New" means the first beer from that brewery in the diary. Some cards say what the scores show: what is drunk against what is loved, whether strength matters, the best of each style, and beers logged twice. Under the cards, a single year lists every beer in it, a month to a fold. The Summary tab points to it in December and January, until it is dismissed.

### Look

It follows the Fitness Tracker: square corners, hairline boxes, a figure with its chart beside it, and a plain sentence under the chart. Every colour is a CSS variable at the top of `index.html`, with a second set for dark. Charts read the same variables, so changing one changes both. The style colours were checked to stay apart for the common kinds of colour blindness in both themes; check again if you change one.

Light or dark follows the device unless it is set under the settings button, and is kept in `localStorage` as `ipaokay-theme`.

### Opening a beer

On a computer (1000px and wider) a beer opens in a panel from the right, under the header. The page stays usable beside it: click another beer to swap, use the arrow keys or buttons to step through the list it came from, and press Escape or click the same beer to close. Lists narrow to stay clear of the panel; tabs with charts do not. On a tablet or phone a row opens in place and a photo opens a sheet. "Open all on this page" always opens rows in place.

### Motion

- Changing theme sends a wave of beer across the page. It is a View Transition; browsers without them switch at once.
- Charts draw when they are first scrolled to, then move from old values to new when the period or style changes.
- Lists slide to their new order, figures roll, and a photo grows into its entry.
- With "reduce motion" set on the device, all of this is off.
