/**
 * A sign-in for the *.pages.dev addresses, previews included. It switches on
 * when the project has a secret called DASH_PASSWORD; without one, nothing
 * changes. The public address (dashboard.ipaokay.co.uk) is never asked.
 *
 * The browser shows its own sign-in box: any name, and that password.
 *
 * POSTs to /api are let through, because the nightly job uses them. Each has
 * its own limit on how often it will run, and neither gives any beers back.
 */
const digest = (s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
async function same(a, b) {
  const [x, y] = (await Promise.all([digest(a), digest(b)])).map((d) => new Uint8Array(d));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
function password(header) {
  const [kind, value] = String(header || '').split(' ');
  if (!/^basic$/i.test(kind) || !value) return null;
  try {
    const pair = new TextDecoder().decode(Uint8Array.from(atob(value), (c) => c.charCodeAt(0)));
    return pair.slice(pair.indexOf(':') + 1);
  } catch (e) {
    return null;
  }
}

export async function onRequest({ request, env, next }) {
  const { hostname, pathname } = new URL(request.url);
  if (!env.DASH_PASSWORD || !hostname.endsWith('.pages.dev')) return next();
  if (request.method === 'POST' && pathname.startsWith('/api/')) return next();
  const given = password(request.headers.get('Authorization'));
  if (given != null && (await same(given, env.DASH_PASSWORD))) return next();
  return new Response('Sign in to see this copy of the dashboard. The public one is at https://dashboard.ipaokay.co.uk', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="IPAokay dashboard", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
