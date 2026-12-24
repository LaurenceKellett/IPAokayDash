/**
 * Two questions about a sync: what changed, and does it look right?
 * Plain functions with no Cloudflare or Notion in them, so they can be run anywhere.
 */

const abvText = (v) => (typeof v === 'number' ? `${Math.round(v * 1000) / 10}%` : null);
const clean = (v) => (v == null || v === '' ? null : String(v).trim() || null);

// What is compared for each beer and brewery, in the words the page shows.
const BEER_FIELDS = [
  ['Name', (b) => clean(b.name)],
  ['Score', (b) => (typeof b.rating === 'number' ? String(b.rating) : null)],
  ['Strength', (b) => abvText(b.abv)],
  ['Style', (b) => clean(b.brewTag)],
  ['Brewery', (b, names) => (b.breweryIds || []).map((id) => names.get(id) || 'Unknown').sort().join(' & ') || null],
  ['Status', (b) => clean(b.content)],
  ['Photograph', (b) => clean(b.photograph)],
  ['Posted', (b) => (b.posted ? String(b.posted).slice(0, 10) : null)],
  ['Link', (b) => clean(b.beerLink)],
];
const BREWERY_FIELDS = [
  ['Name', (b) => clean(b.name)],
  ['Place', (b) => clean(b.location)],
  ['Website', (b) => clean(b.website)],
  ['Page on IPAokay', (b) => clean(b.ipaokayLink)],
  ['Instagram', (b) => clean(b.instagram)],
];

const MOST = 150; // of each kind in one entry; `n` always has the true count

function diff(before, after, fields, namesBefore, namesAfter) {
  const was = new Map(before.map((x) => [x.id, x]));
  const is = new Map(after.map((x) => [x.id, x]));
  const short = (x) => ({ id: x.id, name: x.name });
  const added = after.filter((x) => !was.has(x.id)).map(short);
  const removed = before.filter((x) => !is.has(x.id)).map(short);
  const changed = [];
  for (const now of after) {
    const then = was.get(now.id);
    if (!then) continue;
    const what = [];
    for (const [label, read] of fields) {
      const a = read(then, namesBefore);
      const b = read(now, namesAfter);
      if (a !== b) what.push([label, a, b]);
    }
    if (what.length) changed.push({ ...short(now), what });
  }
  return {
    n: { added: added.length, removed: removed.length, changed: changed.length },
    added: added.slice(0, MOST),
    removed: removed.slice(0, MOST),
    changed: changed.slice(0, MOST),
  };
}

/** What is different between two datasets, or null if nothing is. */
export function whatChanged(prev, next, at = next.lastSyncedAt) {
  if (!prev?.beers?.length) return null;
  const a = new Map((prev.breweries || []).map((b) => [b.id, b.name]));
  const b = new Map((next.breweries || []).map((x) => [x.id, x.name]));
  const beers = diff(prev.beers, next.beers, BEER_FIELDS, a, b);
  const breweries = diff(prev.breweries || [], next.breweries || [], BREWERY_FIELDS, a, b);
  const any = [beers, breweries].some((d) => d.n.added || d.n.removed || d.n.changed);
  return any ? { at, since: prev.lastSyncedAt || null, beers, breweries } : null;
}

const num = (n) => n.toLocaleString('en-GB');

/**
 * Reasons not to trust what Notion just sent, as sentences; empty when it looks fine.
 * Tidying up a few entries is normal. A twentieth of the diary going at once is a sharing
 * setting, an outage or a renamed property.
 */
export function looksWrong(prev, next) {
  const out = [];
  const was = prev?.beers || [];
  if (was.length < 50) return out;
  const lost = (a, b, least) => a - b > Math.max(least, a * 0.05);
  if (lost(was.length, next.beers.length, 20)) out.push(`Beers fell from ${num(was.length)} to ${num(next.beers.length)}.`);
  const bw = (prev.breweries || []).length;
  if (lost(bw, next.breweries.length, 10)) out.push(`Breweries fell from ${num(bw)} to ${num(next.breweries.length)}.`);
  if (out.length) return out; // the fields below would only say the same thing again
  const filled = {
    names: (b) => !!clean(b.name),
    scores: (b) => typeof b.rating === 'number',
    strengths: (b) => typeof b.abv === 'number',
    styles: (b) => !!b.brewTag,
    breweries: (b) => (b.breweryIds || []).length > 0,
    statuses: (b) => !!b.content,
  };
  for (const [name, has] of Object.entries(filled)) {
    const a = was.filter(has).length;
    const b = next.beers.filter(has).length;
    if (a >= 50 && lost(a, b, 20)) out.push(`${num(a - b)} beers lost their ${name}. The property may have been renamed in Notion.`);
  }
  return out;
}
