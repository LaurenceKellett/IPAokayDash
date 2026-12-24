/**
 * POST /api/sync
 *
 * Pulls the Beers + Breweries data sources from Notion, joins them, and
 * writes the result to KV (env.DASH_KV, key "dataset") for /api/data to
 * serve instantly with no live Notion calls.
 *
 * Notion's beer photos are on expiring signed URLs, so newly-seen images
 * get downloaded once and cached into R2 (env.DASH_IMAGES). To stay well
 * under the Workers per-request subrequest limit, only a batch of
 * previously-uncached images is processed per click — click "Sync now"
 * again to keep backfilling until "imagesRemaining" hits 0. Once an image
 * is cached it's never re-fetched from Notion.
 *
 * Anyone can press Sync, so it runs at most once a minute. A sync that would
 * lose a large part of the diary is not saved: the last good copy stays, the
 * reason goes in KV under "held", and ?force=1 accepts it. What each sync
 * changed goes under "log".
 */
import {
  notionQueryAll,
  getTitleText,
  getRichText,
  getRichTextSkipLinks,
  stripHtmlLinks,
  stripBrewerySummaryPreamble,
  stripLocationFromSummary,
  getNumber,
  getSelectName,
  getStatusName,
  getUrl,
  getDateStart,
  getRelationIds,
  getFileUrl,
  brewTagFamily,
  json,
  errorResponse,
} from '../_notion.js';
import { whatChanged, looksWrong } from '../_changes.js';

const IMAGE_BATCH_LIMIT = 20;
const IMAGE_FETCH_CONCURRENCY = 8;
// Cloudflare's edge gives an origin ~100s before returning its own 524
// timeout page (which breaks the client's res.json() since it's HTML, not
// JSON). Bail out of image caching — the slowest, most variable part of
// this request — well before that, so a slow Notion response or a big
// image batch can never blow through the hard limit; we just cache fewer
// images this round and let the next "Sync now" click pick up the rest.
const TIME_BUDGET_MS = 55000;
const WAIT_MS = 60000; // between one sync and the next
const LOG_ENTRIES = 20;

export async function onRequestPost({ request, env }) {
  const requestStart = Date.now();
  try {
    // The last sync: what to compare with, and which photos are already copied.
    let prev;
    let held;
    try {
      [prev, held] = (await Promise.all([env.DASH_KV.get('dataset'), env.DASH_KV.get('held')])).map((raw) => (raw ? JSON.parse(raw) : null));
    } catch (e) {
      throw new Error(`Reading previous dataset from KV failed: ${e.message}`);
    }
    // Forcing only means something when there is a sync waiting to be accepted.
    const force = !!held && new URL(request.url).searchParams.get('force') === '1';
    const last = Math.max(+new Date(prev?.lastSyncedAt || 0), +new Date(held?.at || 0));
    const waited = requestStart - last;
    if (!force && waited >= 0 && waited < WAIT_MS && !(prev?.photosLeft > 0)) {
      return json({
        ok: !held,
        recent: true,
        retryInSeconds: Math.ceil((WAIT_MS - waited) / 1000),
        lastSyncedAt: prev?.lastSyncedAt || null,
        totals: { beers: prev?.beers?.length || 0, breweries: prev?.breweries?.length || 0 },
        imagesCachedThisRun: 0,
        imagesRemaining: 0,
        ...(held ? { held: held.reasons } : {}),
      });
    }

    let breweryPages, beerPages;
    try {
      [breweryPages, beerPages] = await Promise.all([
        notionQueryAll(env, env.NOTION_BREWERIES_DB_ID, {}),
        notionQueryAll(env, env.NOTION_BEERS_DB_ID, {}),
      ]);
    } catch (e) {
      throw new Error(
        `Querying Notion failed (breweries db id "${env.NOTION_BREWERIES_DB_ID}", beers db id "${env.NOTION_BEERS_DB_ID}", token set: ${!!env.NOTION_TOKEN}): ${e.message}`
      );
    }

    const breweries = breweryPages.map((page) => {
      const p = page.properties;
      const location = getRichText(p['📍']);
      const summary = stripLocationFromSummary(
        stripBrewerySummaryPreamble(stripHtmlLinks(getRichTextSkipLinks(p['Summary'])), location),
        location
      );
      return {
        id: page.id,
        name: getTitleText(p['Name']),
        summary,
        location,
        website: getUrl(p['Website']),
        ipaokayLink: getUrl(p['IPAOkay Link']),
        instagram: getRichText(p['Instagram']),
        hashtags: getRichText(p['Hashtags']),
        affiliate: getStatusName(p['Affiliate']),
      };
    });

    // Preserve image-cache bookkeeping across syncs.
    const prevBeerById = Object.fromEntries((prev?.beers || []).map((b) => [b.id, b]));

    const beers = beerPages.map((page) => {
      const p = page.properties;
      const brewTag = getSelectName(p['Brew Tag']);
      const rawImageUrl = getFileUrl(p['Image']);
      const prevBeer = prevBeerById[page.id];
      return {
        id: page.id,
        name: getTitleText(p['Beer name']),
        abv: getNumber(p['ABV %']),
        rating: getNumber(p['Rating']),
        brewTag,
        brewTagFamily: brewTagFamily(brewTag),
        brewTagDetail: getRichText(p['Brew Tag Detail']),
        breweryIds: getRelationIds(p['Breweries']),
        createdTime: page.created_time,
        posted: getDateStart(p['Posted']),
        photograph: getStatusName(p['Photograph']),
        content: getStatusName(p['Content']),
        beerLink: getUrl(p['Beer Link']),
        // Not persisted: the raw Notion URL expires within hours, so it's only
        // used transiently below to populate R2 the first time we see it.
        _rawImageUrl: rawImageUrl,
        imageKey: prevBeer?.imageKey || null,
        imageCached: !!prevBeer?.imageCached,
      };
    });

    // Stop before anything is written if this looks like a fault and not a tidy-up.
    const reasons = force ? [] : looksWrong(prev, { beers, breweries });
    if (reasons.length) {
      await env.DASH_KV.put('held', JSON.stringify({ at: new Date().toISOString(), reasons }));
      return json({ error: `This sync was not saved because it looked wrong. ${reasons.join(' ')}`, held: reasons }, 409);
    }

    // Diagnostics for "no photos ever show up": if literally no beer came
    // back with a raw image URL, the `Image` files property either isn't
    // populated or the property name in Notion doesn't match — surface the
    // actual property names on the first page so that's easy to tell apart
    // from a fetch/R2 failure below.
    const imagesFoundOnPages = beers.filter((b) => b._rawImageUrl).length;
    const diagnostics = {};
    if (imagesFoundOnPages === 0 && beerPages.length > 0) {
      diagnostics.noImageUrlsFound = true;
      diagnostics.beerPropertyNames = Object.keys(beerPages[0].properties);
      diagnostics.imagePropertyType = beerPages[0].properties['Image']?.type || null;
    }

    // Cache a batch of not-yet-cached images into R2, a few at a time in
    // parallel so a full batch fits comfortably inside one request's wall
    // time without blowing the subrequest limit.
    if (!env.DASH_IMAGES) {
      diagnostics.r2NotBound = true;
    }
    const timeLeft = () => TIME_BUDGET_MS - (Date.now() - requestStart);
    const toCache = env.DASH_IMAGES && timeLeft() > 0
      ? beers.filter((b) => b._rawImageUrl && !b.imageCached).slice(0, IMAGE_BATCH_LIMIT)
      : [];
    if (env.DASH_IMAGES && timeLeft() <= 0) diagnostics.timeBudgetExceededBeforeImages = true;
    let imagesCachedThisRun = 0;
    let stoppedOnTimeBudget = false;
    const imageErrors = [];
    async function cacheOne(beer) {
      try {
        const imgRes = await fetch(beer._rawImageUrl);
        if (!imgRes.ok) {
          if (imageErrors.length < 5) imageErrors.push(`${beer.name}: fetch ${imgRes.status}`);
          return;
        }
        const key = `beer/${beer.id}`;
        await env.DASH_IMAGES.put(key, imgRes.body, {
          httpMetadata: { contentType: imgRes.headers.get('content-type') || 'image/jpeg' },
        });
        beer.imageKey = key;
        beer.imageCached = true;
        imagesCachedThisRun++;
      } catch (e) {
        if (imageErrors.length < 5) imageErrors.push(`${beer.name}: ${e.message}`);
      }
    }
    for (let i = 0; i < toCache.length; i += IMAGE_FETCH_CONCURRENCY) {
      if (timeLeft() <= 0) { stoppedOnTimeBudget = true; break; }
      await Promise.all(toCache.slice(i, i + IMAGE_FETCH_CONCURRENCY).map(cacheOne));
    }
    if (stoppedOnTimeBudget) diagnostics.stoppedOnTimeBudget = true;
    if (imageErrors.length) diagnostics.imageErrors = imageErrors;

    const imagesRemaining = beers.filter((b) => b._rawImageUrl && !b.imageCached).length;
    for (const b of beers) delete b._rawImageUrl;

    const dataset = {
      lastSyncedAt: new Date().toISOString(),
      // Only while photos are still arriving, so one that always fails cannot switch the wait off.
      photosLeft: imagesCachedThisRun ? imagesRemaining : 0,
      beers,
      breweries,
    };
    const changes = whatChanged(prev, dataset);
    try {
      await env.DASH_KV.put('dataset', JSON.stringify(dataset));
      if (held) await env.DASH_KV.delete('held');
    } catch (e) {
      throw new Error(`Writing dataset to KV failed: ${e.message}`);
    }
    if (changes) {
      // The beers are safe by now, so a log that cannot be written is not a failed sync.
      try {
        const log = JSON.parse((await env.DASH_KV.get('log')) || '[]');
        await env.DASH_KV.put('log', JSON.stringify([changes, ...log].slice(0, LOG_ENTRIES)));
      } catch (e) {
        diagnostics.logNotSaved = e.message;
      }
    }

    return json({
      ok: true,
      lastSyncedAt: dataset.lastSyncedAt,
      totals: { beers: beers.length, breweries: breweries.length },
      imagesCachedThisRun,
      imagesRemaining,
      ...(changes ? { changes: { beers: changes.beers.n, breweries: changes.breweries.n } } : {}),
      ...(Object.keys(diagnostics).length ? { diagnostics } : {}),
    });
  } catch (err) {
    return errorResponse(err.status || 500, err.message || 'Sync failed');
  }
}
