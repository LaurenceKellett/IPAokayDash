# 🍺 IPAokay Dashboard

A read-only analytics dashboard over the IPAokay **Beers** and **Breweries** Notion databases — scores, ABV/rating correlation, brew-tag and brewery breakdowns, and logging trends. Deployed to **dashboard.ipaokay.co.uk**.

This is a companion to the existing [IPAokay Publisher](../IPAOkay) app (`post.ipaokay.co.uk`), which already writes into the same two Notion databases. This dashboard only reads from them.

---

## Architecture

| Layer | Tech |
|---|---|
| Hosting | Cloudflare Pages (Git-connected — auto-deploys on push to `main`, no GitHub Actions needed) |
| Frontend | Vanilla JS, single `index.html` — no build step |
| Backend | Cloudflare Pages Functions (`functions/`) |
| Data store | Cloudflare KV (`DASH_KV`) — one JSON blob, refreshed on demand |
| Image cache | Cloudflare R2 (`DASH_IMAGES`) — Notion's file URLs expire, so photos are downloaded once and served from R2 |
| Source of truth | Notion API v2022-06-28 (read-only) |

This deliberately mirrors the **IPAokay Publisher** setup (Pages + Functions + Git auto-deploy, same Notion token) rather than the Task Manager's separate-Worker-plus-Pages split — one Cloudflare project, one custom domain, nothing extra to wire up.

### Why manual sync + R2 image cache

Notion's `Image` file property returns temporary signed S3 URLs that expire after a few hours, so they can't be linked to directly. Clicking **Sync now**:

1. Pages Function `POST /api/sync` paginates both Notion data sources, joins Beers → Breweries, and writes the result to KV (`GET /api/data` serves this instantly — no live Notion calls on page load).
2. For any beer photo not yet cached, downloads the current signed URL once and stores it in R2, then serves it forever after from `GET /img/:id`.
3. To stay under Cloudflare's per-request subrequest limit, only ~20 new images are cached per click. On a database this size (990 photos), **click Sync now a handful of times** after first deploy to fully backfill the image cache — after that, only genuinely new beers need caching.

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

Not handled by this app — layer Cloudflare Zero Trust / Access on top of the Pages project separately.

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

Everything is in `index.html`: styles, then markup, then one script. Chart.js, the fonts and the icons load from a CDN. To preview it without Notion, serve the folder with any mock `/api/data` that returns `{ lastSyncedAt, beers, breweries }`.

| Tab | What it answers |
|---|---|
| Summary | How many, how good, what you drink most, the newest and the best |
| Charts | When you drink, what you like, and how that has changed |
| Queue | What has been drunk and not yet written up, how long it waits, and entries in Notion that look wrong |
| Beers, Breweries, Styles | The full lists, with search, filters, sorting and a photo view |

The period and style in the header apply to every tab except Queue, which always covers all time.

**Counting.** Days and months are UK time. A beer made by two breweries counts for both. A beer leaves the queue once its `Content` is Posted or Scheduled, because by then the work is done. "Against that year" compares a score with the average for the year it was given, because the scoring has crept up. Beers that were all typed in on the first day are left out of the monthly chart until they are switched on.

**Photos.** They are 2 to 4 MB each, straight from the camera. `/img/:id?small` returns the preview the camera stored inside the file, about 10 KB. Lists only load that; cards and entries show it first and then sharpen. Older photos have no preview inside, but are under 120 KB anyway.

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
