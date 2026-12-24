/* The map of breweries: land drawn as pixels, and a square for each brewery.
 *
 * Loaded by index.html the first time the map or the year in review is opened, after
 * map-data.js. It shares that page's script, so $, esc, D and the rest are the page's own.
 *
 * The land is real outlines filled into a tiny picture, one dot for each 7 or 8 pixels of
 * screen, and each dot is then drawn as a square as big as the share of it that is land. So
 * it is sharp at any zoom, and zooming slides the coast through a fixed grid of squares.
 *
 * A brewery's square is as big as the number of its beers. Where they would sit on top of
 * each other they push apart, so London is a crowd and not a blot.
 */
'use strict';
const MAPX = lon => lon * Math.PI / 180, MAPY = lat => -Math.log(Math.tan(Math.PI / 4 + Math.max(-80, Math.min(84, lat)) * Math.PI / 360));
const MAP_BOX = { uk: [-10.9, 49.7, 2.3, 59.2], europe: [-24, 36, 31, 66.5], world: [-168, -46, 179, 74] };

/* ── WHERE THINGS ARE ── */
const MAP_CC = { England: ['E'], Scotland: ['S'], Wales: ['W'], 'Northern Ireland': ['N'], Ireland: ['IE'], 'Isle of Man': ['IM'], Belgium: ['BE'], Germany: ['DE'], USA: ['US'], Japan: ['JP'], Portugal: ['PT'], Norway: ['NO'], Spain: ['ES'], Italy: ['IT'], Poland: ['PL'], Mexico: ['MX'], France: ['FR'], Denmark: ['DK'], Sweden: ['SE'], Netherlands: ['NL'], 'New Zealand': ['NZ'], Australia: ['AU'], Latvia: ['LV'], Estonia: ['EE'], Iceland: ['IS'], Hungary: ['HU'], Finland: ['FI'], 'Czech Republic': ['CZ'], Austria: ['AT'], Greece: ['GR'], Canada: ['CA'], Brazil: ['BR'], India: ['IN'], China: ['CN'], Thailand: ['TH'], Singapore: ['SG'], Jamaica: ['JM'], Switzerland: ['CH'], Lithuania: ['LT'], Croatia: ['HR'], Turkey: ['TR'], Malta: ['MT'], Peru: ['PE'], Cuba: ['CU'], Vietnam: ['VN'], 'South Africa': ['ZA'], 'UK, place not given': ['E', 'S', 'W', 'N'] };
const MAP_UK = new Set(['England', 'Scotland', 'Wales', 'Northern Ireland', 'UK, place not given']);
const MAP_SHAPE = { USA: 'United States of America', 'Czech Republic': 'Czechia' };   // the outlines' own names
const mapCountry = c => MAP_UK.has(c) ? 'UK' : c;
const mapFold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const mapGaz = (() => { let g = null; return () => g ||= Object.fromEntries(Object.entries(MAP_DATA.places).map(([cc, s]) => { const m = new Map(); for (const r of s.split(';')) { const [n, la, lo] = r.split(','); if (!m.has(n)) m.set(n, [+la, +lo]); } return [cc, m]; })); })();
const mapHeld = new Map();
/* A location typed by hand, to a point: the most exact part of it that is a known place in
   the right country, then the middle of the country, then nothing. */
function mapPlace(loc) {
  const key = String(loc || ''); if (mapHeld.has(key)) return mapHeld.get(key);
  const g = mapGaz(), land = COUNTRY(key), ccs = land ? MAP_CC[land] || [] : ['E', 'S', 'W', 'N', 'IE'], parts = key.split(/[,/]/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  let out = null;
  for (const p of parts) { const f = mapFold(p); if (!f || COUNTRY(p) && MAP_CC[land]?.length && f === mapFold(land)) continue; const cc = ccs.find(c => g[c]?.has(f)); if (cc) { out = { at: g[cc].get(f), name: p, land: land || COUNTRY(p) || { E: 'England', S: 'Scotland', W: 'Wales', N: 'Northern Ireland', IE: 'Ireland' }[cc] }; break; } }
  // Abroad and not on the list of countries: only if one place in the world has the name.
  if (!out && !land) for (const p of parts) { const f = mapFold(p), l = Object.keys(g).filter(c => g[c].has(f)); if (l.length === 1) { out = { at: g[l[0]].get(f), name: p, land: Object.keys(MAP_CC).find(k => MAP_CC[k][0] === l[0]) || p }; break; } }
  if (!out && land && land !== 'UK, place not given') { const m = MAP_DATA.middle[ccs[0]]; if (m) out = { at: m, name: land, land, rough: true }; }
  mapHeld.set(key, out); return out;
}

/* ── LAND ── */
const mapLand = (() => {
  let L = null;
  const open = t => { // TopoJSON: arcs of whole-number steps, shared by the countries on either side
    const [kx, ky] = t.transform.scale, [dx, dy] = t.transform.translate, arcs = t.arcs.map(a => { let x = 0, y = 0; return a.map(([p, q]) => { x += p; y += q; return [MAPX(x * kx + dx), MAPY(y * ky + dy)]; }); });
    return t.objects.c.geometries.filter(g => g.properties.n !== 'Antarctica').map(g => {
      const path = new Path2D(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const poly of g.type === 'Polygon' ? [g.arcs] : g.arcs) for (const ring of poly) {
        // Russia and Fiji cross the date line, so a ring is followed past 180 and not back round the world.
        const pts = []; let off = 0; for (const i of ring) { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; a.forEach(([x, y], j) => { if (pts.length && !j) return; if (pts.length) { const d = x + off - pts.at(-1)[0]; if (Math.abs(d) > Math.PI) off -= Math.sign(d) * 2 * Math.PI; } pts.push([x + off, y]); }); }
        const back = sum(pts.map(p => p[0])) / pts.length < -Math.PI ? 2 * Math.PI : 0;
        pts.forEach(([x, y], n) => { x += back; n ? path.lineTo(x, y) : path.moveTo(x, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }); path.closePath();
      }
      return { n: g.properties.n, path, box: [x0, y0, x1, y1] };
    });
  };
  return () => L ||= [...open(MAP_DATA.land), ...open(MAP_DATA.isles)];
})();
const mapTiny = document.createElement('canvas');
/* Pixels of land for a camera: calls back with x, y, how much of the square is land, and
   whether it is a country that `seen` names. */
function mapPixels(cam, W, H, cell, seen, each) {
  const w = Math.ceil(W / cell), h = Math.ceil(H / cell); if (mapTiny.width !== w || mapTiny.height !== h) { mapTiny.width = w; mapTiny.height = h; }
  const c = mapTiny.getContext('2d', { willReadFrequently: true }), k = cam.s / cell; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
  c.setTransform(k, 0, 0, k, w / 2 * (W / cell / w) - cam.x * k, h / 2 * (H / cell / h) - cam.y * k);
  const vx = W / 2 / cam.s, vy = H / 2 / cam.s;
  for (const g of mapLand()) { if (g.box[2] < cam.x - vx || g.box[0] > cam.x + vx || g.box[3] < cam.y - vy || g.box[1] > cam.y + vy) continue; c.fillStyle = seen.has(g.n) ? '#f00' : '#00f'; c.fill(g.path, 'evenodd'); }
  const d = c.getImageData(0, 0, w, h).data;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (d[i + 3] > 36) each(x * cell, y * cell, d[i + 3] / 255, d[i] > d[i + 2]);
}
const mapSeen = lands => new Set([...lands].flatMap(c => c === 'UK' ? ['United Kingdom'] : [MAP_SHAPE[c] || c]));
const mapFit = ([a, b, c, d], W, H, pad = 0) => { const x0 = MAPX(a), x1 = MAPX(c), y0 = MAPY(d), y1 = MAPY(b); return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (y1 - y0)) }; };

/* ── MARKS ── */
/* Breweries for a list of beers, each with its place. A brewery with no place is counted, not drawn. */
function mapMarks(S) {
  const out = [], off = [];
  for (const o of brewStats(S)) { const p = mapPlace(o.w.location); if (!p) { off.push(o); continue; } out.push({ k: o.w.id, w: o.w, n: o.n, avg: o.avg, l: o.l, p, land: mapCountry(p.land), x: MAPX(p.at[1]), y: MAPY(p.at[0]) }); }
  return { marks: out, off };
}
const mapByLand = marks => [...groupBy(marks, m => m.land)].map(([land, l]) => { const beers = [...new Set(l.flatMap(m => m.l))], n = beers.length, big = l.length > 3 || land === 'UK', mid = land !== 'UK' && MAP_CC[land] && MAP_DATA.middle[MAP_CC[land][0]]; return { k: 'land:' + land, land, n, avg: avgOf(beers), l: beers, of: l, x: big && mid ? MAPX(mid[1]) : sum(l.map(m => m.x * m.n)) / sum(l.map(m => m.n)), y: big && mid ? MAPY(mid[0]) : sum(l.map(m => m.y * m.n)) / sum(l.map(m => m.n)) }; });
/* Squares that overlap push each other out along whichever way is shorter, the smaller giving
   more ground, while each is drawn back towards where it belongs. */
function mapSpread(list, cam, W, H, side, gap = 1.5) {
  const N = list.map((m, i) => { const hx = (m.x - cam.x) * cam.s + W / 2, hy = (m.y - cam.y) * cam.s + H / 2, r = side(m) / 2; return { m, hx, hy, x: hx + Math.cos(i * 2.4) * .5, y: hy + Math.sin(i * 2.4) * .5, r }; }).sort((a, b) => b.r - a.r);
  for (let it = 0; it < 90; it++) {
    const pull = it < 60 ? .06 : 0; let moved = false;
    for (const a of N) { a.x += (a.hx - a.x) * pull; a.y += (a.hy - a.y) * pull; }
    for (let i = 0; i < N.length; i++) { const a = N[i]; for (let j = i + 1; j < N.length; j++) { const b = N[j], need = a.r + b.r + gap, dx = b.x - a.x, dy = b.y - a.y, ox = need - Math.abs(dx), oy = need - Math.abs(dy); if (ox <= 0 || oy <= 0) continue; moved = true; const wa = b.r * b.r / (a.r * a.r + b.r * b.r), wb = 1 - wa; if (ox < oy) { const s = dx < 0 ? -1 : 1; a.x -= s * ox * wa; b.x += s * ox * wb; } else { const s = dy < 0 ? -1 : 1; a.y -= s * oy * wa; b.y += s * oy * wb; } } }
    if (!moved && !pull) break;
  }
  return new Map(N.map(n => [n.m.k, { dx: n.x - n.hx, dy: n.y - n.hy, r: n.r }]));
}
const mapSide = cam => { const per = cam.s * Math.PI / 180, k = per < 9 ? 1.6 : Math.max(1.9, Math.min(8, 1.9 + Math.log2(per / 14) * 1.15)); return m => Math.max(per < 9 ? 5 : per < 24 ? 3.5 : 4.5, k * Math.sqrt(m.n)); };
const mapTone = avg => avg == null ? 0 : avg >= 85 ? 5 : avg >= 77 ? 4 : avg >= 70 ? 3 : avg >= 60 ? 2 : 1;

/* ── THE MAP ON THE PAGE ── */
const BMAP = { cam: null, view: 'uk', marks: [], lands: [], drawn: new Map(), sel: null, over: null, run: 0, born: 0 };
const mapWorldly = cam => cam.s * Math.PI / 180 < 9;       // zoomed out this far, a country is one square
function mapLayout() {
  const M = BMAP, world = mapWorldly(M.to), list = world ? M.lands : M.marks, at = mapSpread(list, M.to, M.W, M.H, mapSide(M.to)), goal = new Map();
  const landAt = new Map(M.lands.map(l => [l.land, l]));
  // Whichever kind is not showing waits, at no size, where the other kind will need it.
  for (const m of M.marks) { if (!world) { const o = at.get(m.k); goal.set(m.k, { m, ...o, a: 1, home: m }); } else { const l = landAt.get(m.land), o = at.get(l.k); goal.set(m.k, { m, dx: o.dx, dy: o.dy, r: 0, a: 0, home: l }); } }
  for (const l of M.lands) { const o = at.get(l.k); goal.set(l.k, world ? { m: l, ...o, a: 1, home: l } : { m: l, dx: 0, dy: 0, r: 0, a: 0, home: l }); }
  M.goal = goal;
}
function mapFly(to, ms = 900) {
  const M = BMAP; if (!M.W) return; M.to = { ...to }; mapLayout();
  const from = { ...M.cam }, was = M.drawn, t0 = performance.now(), run = ++M.run, quiet = motionOff() || !ms;
  const spot = (h, dx, dy, c) => [(h.x - c.x) * c.s + M.W / 2 + dx, (h.y - c.y) * c.s + M.H / 2 + dy];
  // Everything is held as a place on the earth plus a nudge on the screen, so it travels with the land.
  const step = [...M.goal].map(([k, g]) => { const w = was.get(k); return { k, g, w: w || { dx: g.dx, dy: g.dy, r: 0, a: g.a, home: g.home } }; });
  for (const [k, w] of was) if (!M.goal.has(k)) step.push({ k, g: { ...w, r: 0, a: 0, home: w.home, m: w.m }, w });
  const frame = now => {
    if (run !== M.run) return; const t = quiet ? 1 : Math.min(1, (now - t0) / ms), e = 1 - (1 - t) ** 3, m = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    const s = from.s * (to.s / from.s) ** m, u = Math.abs(to.s / from.s - 1) < .001 ? m : (1 / s - 1 / from.s) / (1 / to.s - 1 / from.s);
    M.cam = { s, x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u };
    const now_ = new Map();
    for (const { k, g, w } of step) {
      const q = w.home === g.home ? 1 : m, h = { x: w.home.x + (g.home.x - w.home.x) * q, y: w.home.y + (g.home.y - w.home.y) * q };
      const born = w.r === 0 && g.r && !was.has(k) ? Math.max(0, Math.min(1, (t * 1.6 - ((g.m.x * 7 + g.m.y * 5) % 1 + 1) % 1 * .6))) : e;
      const d = { m: g.m, dx: w.dx + (g.dx - w.dx) * e, dy: w.dy + (g.dy - w.dy) * e, r: w.r + (g.r - w.r) * (born === e ? e : 1 - (1 - born) ** 3), a: w.a + (g.a - w.a) * e, home: t === 1 ? g.home : h };
      [d.x, d.y] = spot(d.home, d.dx, d.dy, M.cam); if (t < 1 || g.m && M.goal.has(k)) now_.set(k, d);
    }
    M.drawn = now_; M.settled = t === 1; mapPaint(now); if (t < 1) requestAnimationFrame(frame); else mapViewSay();
  };
  if (quiet) frame(t0); else requestAnimationFrame(frame);
}
function mapPaint() {
  const M = BMAP, cv = M.cv; if (!cv?.isConnected || !M.W) return; const c = cv.getContext('2d'), r = M.dpr, cell = M.W < 560 ? 6 : 8, C = M.ink;
  c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, M.W, M.H);
  // The land arrives from the middle outwards, once.
  const age = M.born ? (performance.now() - M.born) / 900 : 9, far = Math.hypot(M.W, M.H) / 2;
  for (const pass of [0, 1]) { c.fillStyle = pass ? C.seen : C.land; c.beginPath(); mapPixels(M.cam, M.W, M.H, cell, M.seen, (x, y, a, s) => { if (s !== !!pass) return; let k = .35 + .65 * a; if (age < 1.3) k *= Math.max(0, Math.min(1, (age * 1.35 - Math.hypot(x - M.W / 2, y - M.H / 2) / far) * 4)); const q = (cell - 1.6) * k; if (q > .3) c.rect(x + (cell - q) / 2, y + (cell - q) / 2, q, q); }); c.fill(); }
  if (age < 1.3 && !motionOff()) requestAnimationFrame(() => M.settled && mapPaint());
  const list = [...M.drawn.values()].filter(d => d.r > .4).sort((a, b) => b.r - a.r);
  for (const d of list) { c.globalAlpha = Math.max(0, Math.min(1, d.a)); c.fillStyle = C.tone[mapTone(d.m.avg)]; c.fillRect(d.x - d.r, d.y - d.r, d.r * 2, d.r * 2); }
  c.globalAlpha = 1;
  // The names of the places with most to show, wherever there is room beside them.
  const taken = [[M.W - 46, M.H - 88, M.W, M.H], ...list.map(d => [d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r])], hit = b => taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
  const groups = mapWorldly(M.cam) ? list.filter(d => d.m.of).map(d => ({ n: d.m.land, k: d.m.n, l: [d] })) : [...groupBy(list.filter(d => d.m.w && !d.m.p.rough), d => d.m.p.name + d.m.land)].map(([, l]) => ({ n: l[0].m.p.name, k: sum(l.map(d => d.m.n)), l }));
  if (M.settled) {
    c.font = `600 11.5px ${C.f}`; c.textBaseline = 'middle'; c.lineJoin = 'round'; let done = 0;
    for (const g of groups.sort((a, b) => b.k - a.k)) {
      if (done >= (M.W < 560 ? 9 : 18)) break; const x0 = Math.min(...g.l.map(d => d.x - d.r)), x1 = Math.max(...g.l.map(d => d.x + d.r)), y0 = Math.min(...g.l.map(d => d.y - d.r)), y1 = Math.max(...g.l.map(d => d.y + d.r)); if (x1 < 0 || x0 > M.W || y1 < 0 || y0 > M.H) continue;
      const t = g.n, w = c.measureText(t).width, my = (y0 + y1) / 2, mx = (x0 + x1) / 2;
      const spots = [[x1 + 5, my], [x0 - 5 - w, my], [mx - w / 2, y0 - 9], [mx - w / 2, y1 + 9]], at = spots.map(([x, y]) => [x - 2, y - 7, x + w + 2, y + 7]).find(b => b[0] > 4 && b[2] < M.W - 4 && b[1] > 4 && b[3] < M.H - 4 && !hit(b)); if (!at) continue;
      taken.push(at); done++; c.lineWidth = 4; c.strokeStyle = C.bg; c.strokeText(t, at[0] + 2, at[1] + 7.5); c.fillStyle = C.text; c.fillText(t, at[0] + 2, at[1] + 7.5);
    }
  }
  for (const [k, w] of [[M.over, 1.5], [M.sel, 2.5]]) { const d = k && M.drawn.get(k); if (!d || d.r < 1) continue; c.strokeStyle = C.bg; c.lineWidth = w + 3; c.strokeRect(d.x - d.r - 2, d.y - d.r - 2, d.r * 2 + 4, d.r * 2 + 4); c.strokeStyle = C.text; c.lineWidth = w; c.strokeRect(d.x - d.r - 2, d.y - d.r - 2, d.r * 2 + 4, d.r * 2 + 4); }
}
function mapAt(x, y, slack) {
  let best = null; for (const [k, d] of BMAP.drawn) { if (d.r < 1 || d.a < .5) continue; const q = Math.max(Math.abs(x - d.x), Math.abs(y - d.y)) - d.r; if (q <= slack && (!best || q < best.q)) best = { k, d, q }; } return best;
}
const mapTipText = m => m.of ? `${m.land}|${many(m.n, 'beer')} from ${many(m.of.length, 'brewery', 'breweries')}|Average ${m.avg == null ? 'n/a' : f1(m.avg)}` : `${m.w.name}|${String(m.w.location || '').replace(/\s+/g, ' ').trim()}|${many(m.n, 'beer')}${m.avg == null ? '' : `, average ${f1(m.avg)}`}`;
function mapViewSay() { const M = BMAP, near = k => { const f = mapFit(MAP_BOX[k], M.W, M.H, 14); return Math.abs(Math.log(M.cam.s / f.s)) < .02 && Math.hypot(M.cam.x - f.x, M.cam.y - f.y) * M.cam.s < 6; }; M.view = Object.keys(MAP_BOX).find(near) || ''; $$('#mapViews button').forEach(b => { const o = b.dataset.go === M.view; b.classList.toggle('active', o); b.setAttribute('aria-pressed', o); }); }
/* In no closer than a town, and out no further than the world. */
const mapHold = c => { const M = BMAP, lo = mapFit(MAP_BOX.world, M.W, M.H, 0).s * .9; return { s: Math.max(lo, Math.min(26000, c.s)), x: Math.max(MAPX(-175), Math.min(MAPX(180), c.x)), y: Math.max(MAPY(76), Math.min(MAPY(-50), c.y)) }; };
const mapZoom = (f, px = BMAP.W / 2, py = BMAP.H / 2, ms = 420) => { const M = BMAP, c = M.to || M.cam, s = mapHold({ ...c, s: c.s * f }).s, k = 1 / c.s - 1 / s; mapFly(mapHold({ s, x: c.x + (px - M.W / 2) * k, y: c.y + (py - M.H / 2) * k }), ms); };
function mapFocus(marks, tight = 9000) {
  const M = BMAP; if (!marks.length) return; const xs = marks.map(m => m.x), ys = marks.map(m => m.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  mapFly(mapHold({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.min(tight, (M.W - 160) / Math.max(1e-6, x1 - x0), (M.H - 160) / Math.max(1e-6, y1 - y0)) }));
}
function mapPick(k) {
  const M = BMAP, d = M.drawn.get(k); if (!d) return; if (d.m.of) { M.sel = null; mapSay(); return d.m.land === 'UK' ? mapFly(mapFit(MAP_BOX.uk, M.W, M.H, 14)) : mapFocus(d.m.of, 1500); }
  M.sel = M.sel === k ? null : k; mapPaint(); mapSay(); if (M.sel && innerWidth < 1000) $('#mapSay').scrollIntoView({ block: 'nearest', behavior: motionOff() ? 'auto' : 'smooth' });
}
/* The panel beside the map: the brewery picked, or every place in order. The list does all
   that the map does, for anybody who cannot see or point at it. */
function mapSay() {
  const M = BMAP, box = $('#mapSay'), m = M.sel && M.marks.find(x => x.k === M.sel); $$('#mapSay .is-on').forEach(e => e.classList.remove('is-on'));
  if (m) {
    box.innerHTML = `<div class="map-one"><button class="link map-back">${ms('arrow_back')}All places</button><h3>${esc(m.w.name)}</h3><p class="chart-sub">${esc(String(m.w.location || '').replace(/\s+/g, ' ').trim())}${m.p.rough ? '. Only the country is known, so this is its middle.' : ''}</p><div class="map-nums"><div><b>${nf(m.n)}</b>${m.n === 1 ? 'beer' : 'beers'}</div><div><b>${m.avg == null ? 'n/a' : f1(m.avg)}</b>average score</div></div><div class="dlinks"><button class="btn" data-brew="${esc(m.w.id)}">${ms('factory')}Open brewery</button><button class="btn" data-versus="${esc(m.w.id)}">${ms('compare_arrows')}Compare</button></div><div class="gallery three"></div></div>`;
    keyed($('.gallery', box), byScore(m.l).slice(0, 6), b => b.id, galleryCard); $('.map-back', box).onclick = () => { M.sel = null; mapPaint(); mapSay(); }; return;
  }
  const places = [...groupBy(M.marks, x => x.p.rough ? 'In ' + x.land + ', place not known' : x.p.name + '|' + x.land)].map(([k, l]) => ({ k, n: k.split('|')[0], land: l[0].p.rough ? '' : l[0].p.land, l, beers: new Set(l.flatMap(x => x.l)) })).map(o => ({ ...o, c: o.beers.size, a: avgOf([...o.beers]) })).sort((a, b) => b.c - a.c || a.n.localeCompare(b.n));
  const all = M.allPlaces, show = all ? places : places.slice(0, 12), max = places[0]?.c || 1;
  box.innerHTML = `<h3 class="chart-title">Places</h3><p class="chart-sub">${places.length ? `${many(places.length, 'place')} in ${many(new Set(M.marks.map(x => x.land)).size, 'country', 'countries')}. Pick one to go there.` : 'Nothing here to place.'}</p><div class="map-list">${show.map((o, i) => `<button data-place="${i}" style="--s:${o.c / max}"><span class="t">${esc(o.n)}</span><small>${esc(o.land)}</small><b>${nf(o.c)}</b></button>`).join('')}</div>${places.length > 12 ? `<button class="btn" id="mapAll">${all ? 'Show fewer' : `Show all ${places.length}`}</button>` : ''}`;
  $('.map-list', box).onclick = e => { const b = e.target.closest('[data-place]'); if (b) { const o = show[+b.dataset.place]; mapFocus(o.l, 5200); if (o.l.length === 1) { M.sel = o.l[0].k; } if (innerWidth < 1000) $('#mapBox').scrollIntoView({ block: 'nearest', behavior: motionOff() ? 'auto' : 'smooth' }); } };
  $('#mapAll')?.addEventListener('click', () => { M.allPlaces = !all; mapSay(); $('#mapAll').focus({ preventScroll: true }); });
}
function mapWire() {
  const M = BMAP, cv = M.cv, pts = new Map(); let drag = null, pinch = null, moved = false;
  const xy = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const hold = c => { M.run++; M.cam = mapHold(c); M.to = { ...M.cam }; M.settled = false; for (const d of M.drawn.values()) { d.x = (d.home.x - M.cam.x) * M.cam.s + M.W / 2 + d.dx; d.y = (d.home.y - M.cam.y) * M.cam.s + M.H / 2 + d.dy; } mapPaint(); };
  cv.onpointerdown = e => { hideTip(); pts.set(e.pointerId, xy(e)); moved = false; if (e.pointerType === 'mouse') { cv.setPointerCapture(e.pointerId); drag = { at: xy(e), cam: { ...M.cam } }; } if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], cam: { ...M.cam } }; } };
  cv.onpointermove = e => {
    const p = xy(e);
    if (pinch && pts.has(e.pointerId)) { pts.set(e.pointerId, p); const [a, b] = [...pts.values()]; if (!b) return; moved = true; const d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], c = pinch.cam, s = mapHold({ ...c, s: c.s * d / pinch.d }).s; return hold({ s, x: c.x + (pinch.m[0] - M.W / 2) / c.s - (m[0] - M.W / 2) / s, y: c.y + (pinch.m[1] - M.H / 2) / c.s - (m[1] - M.H / 2) / s }); }
    if (drag) { const dx = p[0] - drag.at[0], dy = p[1] - drag.at[1]; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; cv.classList.add('dragging'); return hold({ s: drag.cam.s, x: drag.cam.x - dx / drag.cam.s, y: drag.cam.y - dy / drag.cam.s }); }
    if (e.pointerType !== 'mouse') return; const h = mapAt(...p, 4), k = h?.k || null; if (k !== M.over) { M.over = k; cv.style.cursor = k ? 'pointer' : ''; if (M.settled) mapPaint(); } if (h) showTip(tipHtml(mapTipText(h.d.m)), e.clientX, e.clientY); else hideTip();
  };
  const end = e => { pts.delete(e.pointerId); if ((drag || pinch) && moved && !pts.size) { cv.classList.remove('dragging'); mapFly(M.cam, 320); } if (!pts.size) { drag = pinch = null; } };
  cv.onpointerup = cv.onpointercancel = end; cv.onpointerleave = e => { if (e.pointerType === 'mouse' && !drag) { hideTip(); if (M.over) { M.over = null; mapPaint(); } } };
  cv.onclick = e => { if (moved) { moved = false; return; } const h = mapAt(...xy(e), touch.matches ? 12 : 4); if (h) { hideTip(); mapPick(h.k); } else if (M.sel) { M.sel = null; mapPaint(); mapSay(); } };
  cv.ondblclick = e => { const p = xy(e); if (!mapAt(...p, 4)) mapZoom(2, ...p); };
  // A trackpad pinch, or Ctrl and the wheel. A plain wheel still scrolls the page.
  cv.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const p = xy(e), c = M.cam, s = mapHold({ ...c, s: c.s * Math.exp(-e.deltaY * .008) }).s, k = 1 / c.s - 1 / s; hold({ s, x: c.x + (p[0] - M.W / 2) * k, y: c.y + (p[1] - M.H / 2) * k }); clearTimeout(M.wheel); M.wheel = setTimeout(() => mapFly(M.cam, 320), 160); }, { passive: false });
  $('#mapViews').onclick = e => { const b = e.target.closest('[data-go]'); if (b) { const was = $('#mapViews .active'); mapFly(mapFit(MAP_BOX[b.dataset.go], M.W, M.H, 14)); M.view = b.dataset.go; $$('#mapViews button').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); }); slideInk(was, b); } };
  $('#mapIn').onclick = () => mapZoom(1.8); $('#mapOut').onclick = () => mapZoom(1 / 1.8);
  new ResizeObserver(() => { const w = M.W; mapSize(); if (M.W && M.W !== w) { holdMotion = true; mapFly(M.view ? mapFit(MAP_BOX[M.view], M.W, M.H, 14) : M.cam, 0); holdMotion = false; } }).observe(cv.parentElement);
}
function mapSize() { const M = BMAP, b = M.cv.parentElement; if (!b.clientWidth) return; M.W = b.clientWidth; M.H = b.clientHeight; M.dpr = Math.min(2, devicePixelRatio || 1); M.cv.width = M.W * M.dpr; M.cv.height = M.H * M.dpr; }
const mapInk = () => ({ land: cssVar('--map-land'), seen: cssVar('--map-seen'), bg: cssVar('--surface'), text: cssVar('--text'), f: cssVar('--f'), tone: [cssVar('--ctx'), ...[1, 2, 3, 4, 5].map(i => cssVar('--mk' + i))] });
function drawMap() {
  const M = BMAP, box = $('#bmap'), S = scoped(), first = !box.dataset.made;
  if (first) {
    box.dataset.made = 1;
    box.innerHTML = `<article class="card map-card"><div class="map-main"><div class="chart-head"><div class="chart-head-text"><h3 class="chart-title">Where your breweries are</h3><p class="chart-sub" id="mapSub"></p></div><div class="ctls"><div class="chart-ctl" id="mapViews" role="group" aria-label="How much of the map">${[['uk', 'UK and Ireland'], ['europe', 'Europe'], ['world', 'World']].map(([k, n]) => `<button data-go="${k}" class="${k === 'uk' ? 'active' : ''}" aria-pressed="${k === 'uk'}">${n}</button>`).join('')}</div></div></div>
      <div class="map-box" id="mapBox"><canvas role="img"></canvas><div class="map-zoom"><button class="icon-btn" id="mapIn" aria-label="Zoom in">${ms('add')}</button><button class="icon-btn" id="mapOut" aria-label="Zoom out">${ms('remove')}</button></div></div>
      <div class="scale" id="mapKey"></div></div><aside class="map-side" id="mapSay" aria-live="polite"></aside></article>`;
    M.cv = $('canvas', box); M.drawn = new Map(); mapSize(); M.born = motionOff() ? 0 : performance.now(); M.cam = mapFit(MAP_BOX.uk, M.W, M.H, 14); M.to = { ...M.cam }; mapWire();
  }
  const { marks, off } = mapMarks(S); M.marks = marks; M.lands = mapByLand(marks); M.off = off; M.seen = mapSeen(new Set(marks.map(m => m.land))); M.ink = mapInk();
  if (M.sel && !marks.some(m => m.k === M.sel)) M.sel = null;
  const home = marks.filter(m => m.land === 'UK' || m.land === 'Ireland' || m.land === 'Isle of Man').length;
  $('#mapSub').textContent = `A square is a brewery: the bigger it is, the more of its beers you have logged. Where they crowd, they are nudged apart. ${touch.matches ? 'Tap one to see it, and use two fingers to move the map.' : 'Click one to see it, and drag to move the map.'}`;
  $('#mapKey').innerHTML = `<span>Average score: under 60 <span class="steps">${[1, 2, 3, 4, 5].map(i => `<i style="background:var(--mk${i})"></i>`).join('')}</span> 85 or more</span><span class="map-note">${pct(home, marks.length)} of these are in the UK and Ireland.${off.length ? ` Not on the map, because Notion has no place for them: ${off.slice(0, 4).map(o => esc(o.w.name)).join(', ')}${off.length > 4 ? ` and ${off.length - 4} more` : ''}.` : ''}</span>`;
  M.cv.setAttribute('aria-label', `Map of ${many(marks.length, 'brewery', 'breweries')}. The list beside it has the same places.`);
  mapFly(M.to, first ? 1300 : 700); mapSay();
}
