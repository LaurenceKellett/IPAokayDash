/**
 * GET /api/data
 *
 * Serves the last-synced dataset straight from KV. No Notion calls happen
 * here, so page loads are instant regardless of how large the Beers/
 * Breweries databases get.
 *
 * Alongside the dataset, when there is one to give:
 *   site  what ipaokay.co.uk has published (see /api/site)
 *   log   what each recent sync changed, newest first
 *   held  a sync that was refused because it looked wrong
 */
import { errorResponse } from '../_notion.js';

export async function onRequestGet({ env }) {
  const [raw, site, log, held] = await Promise.all(['dataset', 'site', 'log', 'held'].map((k) => env.DASH_KV.get(k)));
  if (!raw) {
    return errorResponse(404, 'No data synced yet — click "Sync now".');
  }
  // Joined as text: these are already JSON, and reading 700 KB only to write it out again is slow.
  const extra = Object.entries({ site, log, held }).filter(([, v]) => v).map(([k, v]) => `,"${k}":${v}`).join('');
  return new Response(raw.trimEnd().slice(0, -1) + extra + '}', { headers: { 'Content-Type': 'application/json' } });
}
