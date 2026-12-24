/**
 * POST /api/site
 *
 * Asks ipaokay.co.uk which beers are published, through WordPress's own public
 * API, and keeps the answer in KV (key "site") for the page to hold against
 * Notion. It is separate from /api/sync so that a slow or unwilling website
 * can never stop a sync.
 *
 * If the website does not answer, the last good copy is kept and the reason is
 * stored beside it, so the page can say how old the comparison is.
 */
import { json, errorResponse } from '../_notion.js';

const WAIT_MS = 3 * 60 * 1000; // no more than one full read of the website in this time
const MOST_PAGES = 30;
const FIELDS = 'id,slug,title,date_gmt,link,acf';

const text = (html) => String(html || '')
  .replace(/<[^>]*>/g, '')
  .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .trim();
const number = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

export function readPost(p) {
  const acf = p.acf && !Array.isArray(p.acf) ? p.acf : {};
  return {
    id: p.id,
    slug: p.slug,
    title: text(p.title?.rendered),
    // WordPress leaves the Z off a GMT date.
    date: p.date_gmt ? `${p.date_gmt}Z` : null,
    link: p.link,
    score: number(acf.ipa_score),
    abv: number(acf.ipa_abv),
    notionId: String(acf.ipa_notion_id || '').replace(/-/g, '').toLowerCase() || null,
  };
}

async function readPage(base, page) {
  const url = `${base}/wp-json/wp/v2/posts?per_page=100&page=${page}&orderby=id&order=desc&_fields=${FIELDS}`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'IPAokayDashboard/1.0 (+Cloudflare Pages Function)' },
      signal: AbortSignal.timeout(25000),
    });
    if ((res.status === 503 || res.status === 429) && attempt < 2) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    // A bot check answers with a web page. That is the website saying no, so take it as no.
    if (!(res.headers.get('content-type') || '').includes('json')) throw new Error('The website asked for a check that only a person can pass.');
    if (!res.ok) throw new Error(`The website answered with error ${res.status}.`);
    return { posts: await res.json(), pages: Number(res.headers.get('X-WP-TotalPages')) || 1 };
  }
}

export async function onRequestPost({ env }) {
  let prev = null;
  try {
    prev = JSON.parse((await env.DASH_KV.get('site')) || 'null');
    const age = Date.now() - new Date(prev?.triedAt || 0);
    if (age >= 0 && age < WAIT_MS) return json({ ok: !prev.error, recent: true, posts: prev.posts?.length || 0, checkedAt: prev.checkedAt, error: prev.error || undefined });

    const triedAt = new Date().toISOString();
    try {
      const base = String(env.SITE_URL || 'https://ipaokay.co.uk').replace(/\/+$/, '');
      const first = await readPage(base, 1);
      const all = [...first.posts];
      // One at a time: it is a small website and nobody is waiting on this.
      for (let page = 2; page <= Math.min(first.pages, MOST_PAGES); page++) all.push(...(await readPage(base, page)).posts);
      const posts = [...new Map(all.map((p) => [p.id, readPost(p)])).values()];
      if (!posts.length) throw new Error('The website listed no posts.');
      if (prev?.posts?.length >= 50 && posts.length < prev.posts.length * 0.8) throw new Error(`The website listed ${posts.length} posts, down from ${prev.posts.length}, so that answer was not used.`);
      await env.DASH_KV.put('site', JSON.stringify({ triedAt, checkedAt: triedAt, posts }));
      return json({ ok: true, posts: posts.length, checkedAt: triedAt });
    } catch (e) {
      const error = e.name === 'TimeoutError' ? 'The website took too long to answer.' : e.message;
      await env.DASH_KV.put('site', JSON.stringify({ ...(prev || { posts: [], checkedAt: null }), triedAt, error }));
      return json({ ok: false, error, posts: prev?.posts?.length || 0, checkedAt: prev?.checkedAt || null }, 502);
    }
  } catch (err) {
    return errorResponse(500, err.message || 'The website could not be checked');
  }
}
