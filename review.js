/* A year in review: a set of cards that play as a story and save as pictures for Instagram.
 *
 * Loaded by index.html when the Review tab is opened, and on the Summary in December and
 * January. It shares that page's script, so $, esc, D, brewStats and the rest are the page's
 * own; the map on one card comes from map.js. The idea, the player and the way a figure
 * rises into place are the Fitness Tracker's.
 *
 * Every card is drawn into the same 1080 by 1350 box. A post is that box and a story has it
 * in the middle of 1080 by 1920. The colours are fixed, because a picture has no dark mode.
 */
'use strict';
const RW = 1080, RB = 1350, RP = 84, RC = RW - 2 * RP, RFMT = { post: 1350, story: 1920 };
const RINK = '#121214', RPAPER = '#f7f7f5', RYEL = '#FFEE58', RAMB = '#e79a00', RBRN = '#4a2900';
const RSTYLE = { IPA: '#d18a00', 'Pale Ale': '#2f7d32', 'Sour & Fruit': '#d6336c', 'Lager & Pilsner': '#16a0b8', 'Stout & Porter': '#0a46b9', 'Alcohol-free': '#b180fc', rest: '#9aa1ab' };
const RMON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], RDOW = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const RSEC = 5.6, RDONE = 1e6;       // how long a card holds in the story, and a time by which everything has arrived
const rClamp = v => v < 0 ? 0 : v > 1 ? 1 : v, rOut = v => 1 - (1 - rClamp(v)) ** 3, rInk = bg => inkOn(bg) === '#ffffff' ? '#ffffff' : RINK;
const rDay = (t, y) => { const d = new Date(t); return `${d.getDate()} ${RMON[d.getMonth()]}${y ? ' ' + d.getFullYear() : ''}`; };
const rStill = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ── PHOTOS ──
 * Cut to the frame they go in, once, so a three-megabyte photo is not kept for a small square. */
const rShots = new Map();
function rImage(src) {
  return new Promise(ok => { const i = new Image(), end = v => { clearTimeout(late); ok(v); }, late = setTimeout(() => end(null), 15000); i.decoding = 'async'; i.onload = () => end(i); i.onerror = () => end(null); i.src = src; });
}
function rShot(b, w, h, { small, grey } = {}) {
  if (!b?.img) return Promise.resolve(null); const key = [b.id, w, h, small, grey].join();
  if (!rShots.has(key)) rShots.set(key, rImage(b.img + (small && b.img.startsWith('/img/') ? '?small' : '')).then(i => {
    if (!i) { rShots.delete(key); return null; }
    // The preview a camera keeps is 4:3 with a black strip along two sides of the 3:2 photo.
    let iw = i.naturalWidth || 300, ih = i.naturalHeight || 300, ox = 0, oy = 0; const tiny = Math.max(iw, ih) === 160 && Math.min(iw, ih) === 120;
    if (tiny) { if (iw > ih) { oy = 8; ih -= 16; } else { ox = 8; iw -= 16; } }
    const s = Math.max(w / iw, h / ih), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: !!grey }); c.imageSmoothingQuality = 'high';
    c.drawImage(i, ox + (iw - w / s) / 2, oy + (ih - h / s) / 2, w / s, h / s, 0, 0, w, h);
    if (grey) try { const d = c.getImageData(0, 0, w, h), p = d.data; for (let k = 0; k < p.length; k += 4) p[k] = p[k + 1] = p[k + 2] = p[k] * .3 + p[k + 1] * .59 + p[k + 2] * .11; c.putImageData(d, 0, 0); } catch (e) {}
    return cv;
  }));
  return rShots.get(key);
}

/* ── THE PEN ── t is how many seconds the card has been up. */
function rPen(c, t, ink) {
  const p = { c, t, ink, at: (s, d = .6) => rOut((t - s) / d), raw: (s, d = .6) => rClamp((t - s) / d) };
  p.font = (size, w = 500, fig) => { c.font = `${w} ${size}px ${fig ? "'Sora'" : "'Plus Jakarta Sans'"},-apple-system,BlinkMacSystemFont,sans-serif`; };
  // One line, shrunk to `max` rather than cut, and cut only below 62% of its size.
  p.text = (s, x, y, o = {}) => {
    s = String(s ?? ''); let size = o.size || 34; const k = o.k == null ? 1 : o.k; if (k <= 0 || !s) return 0;
    p.font(size, o.w, o.fig); let w = c.measureText(s).width;
    if (o.max && w > o.max) { size = Math.max(size * .62, size * o.max / w); p.font(size, o.w, o.fig); w = c.measureText(s).width; if (w > o.max) { while (s.length > 1 && c.measureText(s + '…').width > o.max) s = [...s].slice(0, -1).join(''); s = s.trimEnd() + '…'; w = c.measureText(s).width; } }
    c.save(); c.globalAlpha *= (o.a ?? 1) * k; c.fillStyle = o.c || ink; c.textAlign = o.align || 'left'; c.textBaseline = 'alphabetic'; c.fillText(s, x, y + (1 - k) * (o.rise ?? 18)); c.restore(); return w;
  };
  p.wrap = (s, size, w, max, fig) => { p.font(size, w, fig); const out = ['']; String(s).split(/\s+/).forEach(q => { const l = out.at(-1), n = l ? l + ' ' + q : q; if (l && c.measureText(n).width > max) out.push(q); else out[out.length - 1] = n; }); return out; };
  // As many lines as allowed; a long name gets smaller before it gets cut. Returns the last baseline.
  p.lines = (s, x, y, o) => {
    let size = o.size, out = p.wrap(s, size, o.w, o.max, o.fig); const n = o.lines || 3; while (out.length > n && size > o.size * .62) { size *= .93; out = p.wrap(s, size, o.w, o.max, o.fig); }
    const keep = out.slice(0, n); if (out.length > n) keep[n - 1] += '…'; const lh = (o.lh || o.size * 1.18) * size / o.size;
    keep.forEach((l, i) => p.text(l, x, y + i * lh, { ...o, size, k: o.k == null ? 1 : rClamp(o.k * 1.3 - i * .15) })); return y + (keep.length - 1) * lh;
  };
  // A figure whose digits rise into place one behind the other, as they do on the page.
  p.fig = (s, x, y, o = {}) => {
    s = String(s); let size = o.size || 240; p.font(size, o.w || 400, true); const tr = () => -size * .045, width = () => sum([...s].map(ch => c.measureText(ch).width + tr())) - tr();
    if (o.max && width() > o.max) { size = Math.floor(size * o.max / width()); p.font(size, o.w || 400, true); }
    const w = width(), n = s.length, k = o.k == null ? 1 : o.k; let cx = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
    c.save(); c.fillStyle = o.c || ink; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.beginPath(); c.rect(-RW, y - size * .86, RW * 3, size * 1.08); c.clip();
    [...s].forEach((ch, i) => { const q = rOut(k * (1 + .09 * n) - .09 * i); if (q > 0) c.fillText(ch, cx, y + (1 - q) * size * 1.05); cx += c.measureText(ch).width + tr(); }); c.restore(); return { w, size };
  };
  p.rect = (x, y, w, h, col, a) => { if (w <= 0 || h <= 0) return; c.save(); if (a != null) c.globalAlpha *= a; c.fillStyle = col || ink; c.fillRect(x, y, w, h); c.restore(); };
  p.line = (x, y, x2, y2, a = .22, w = 2) => { c.save(); c.globalAlpha *= a; c.strokeStyle = ink; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke(); c.restore(); };
  // A photo uncovered from the bottom up, settling back as it arrives. No photo: a square of the beer's style.
  p.photo = (cv, b, x, y, w, h, k = 1) => {
    if (k <= 0) return; const e = rOut(k), hh = h * e; c.save(); c.beginPath(); c.rect(x, y + h - hh, w, hh); c.clip();
    if (cv) { const s = 1.12 - .12 * e; c.imageSmoothingQuality = 'high'; c.drawImage(cv, x - w * (s - 1) / 2, y - h * (s - 1) / 2, w * s, h * s); }
    else { const col = RSTYLE[b.g], on = rInk(col); p.rect(x, y, w, h, col); if (w > 200) { p.lines(b.name, x + 32, y + 84, { size: 52, w: 700, max: w - 64, lines: 4, c: on }); p.text('No photo', x + 32, y + h - 36, { size: 28, c: on, a: .8 }); } }
    c.restore();
  };
  return p;
}

/* ── THE FIGURES ── for one year, or for all of them. */
function rYears() { return [...D.years]; }
function rSums(y) {
  const all = y === 'all', now = new Date(), L = all ? D.beers : D.beers.filter(b => b.y === +y); if (!L.length) return null;
  const real = L.filter(b => b.day !== D.importDay), typed = L.length - real.length, live = all || +y === now.getFullYear();
  // The diary began part of the way through its first year, so that one is counted from there.
  const opened = +y === D.years[0], start = all || opened ? +new Date(L.at(-1).day + 'T00:00') : +new Date(+y, 0, 1), end = live ? Date.now() : +new Date(+y + 1, 0, 1), dayN = Math.max(1, Math.round((end - start) / DAY));
  const S = L.filter(b => b.score != null), avg = avgOf(L), days = groupBy(real, b => b.day), ranked = byScore(S), top = S.length ? ranked.filter(b => b.score === ranked[0].score) : [], lows = S.length ? ranked.filter(b => b.score === ranked.at(-1).score) : [];
  const pick = l => l.find(b => b.img) || l[0], before = +y - 1, cut = live && !all ? (() => { const d = new Date(); d.setFullYear(before); return +d; })() : Infinity;
  const pl = all || before === D.years[0] && new Date(D.beers.at(-1).t).getMonth() ? [] : D.beers.filter(b => b.y === before && b.t <= cut), prev = pl.length > 5 ? { n: pl.length, avg: avgOf(pl), real: pl.filter(b => b.day !== D.importDay).length } : null;
  const brews = brewStats(L).sort((a, b) => b.n - a.n || (b.avg ?? 0) - (a.avg ?? 0)), first = groupBy(L.filter(b => b.newBrew).flatMap(b => b.brews), w => w.id), firstSeen = new Set(); if (!all) { const was = new Set(D.beers.filter(b => b.y < +y).flatMap(b => b.breweryIds || [])); for (const id of first.keys()) if (!was.has(id)) firstSeen.add(id); }
  const lands = [...groupBy(L.flatMap(b => b.lands), x => x)].map(([k, l]) => ({ k, n: l.length })).sort((a, b) => b.n - a.n);
  const wd = [0, 0, 0, 0, 0, 0, 0]; real.forEach(b => wd[(new Date(b.t).getDay() + 6) % 7]++);
  const months = RMON.map((n, m) => real.filter(b => new Date(b.t).getMonth() === m)), abv = L.filter(b => b.abvp != null).sort((a, b) => b.abvp - a.abvp);
  const per = D.years.map(k => { const l = D.beers.filter(b => b.y === k); return { y: k, n: l.length, avg: avgOf(l) }; });
  const r = { y: String(y), all, live: live && !all, L, S, real, typed, start, end, dayN, avg, days, ranked, top, best: pick(top), five: ranked.slice(0, 5), worst: lows.length && ranked.length > 5 ? pick(lows) : null, lows: lows.length, prev, before, brews, opened, fresh: firstSeen.size, lands, wd, months, abv, per, n: L.length, left: live && !all ? Math.round((+new Date(+y + 1, 0, 1) - +new Date(now.getFullYear(), now.getMonth(), now.getDate())) / DAY) - 1 : 0, from: D.years[0], to: D.years.at(-1) };
  r.five = [r.best, ...ranked.filter(b => b !== r.best)].filter(Boolean).slice(0, 5);
  // The first of these that is true is the line under the year.
  const others = per.filter(o => o.y !== +y && o.n > 30), so = r.live ? ' so far' : '';
  r.head = all ? `Every beer since ${RMON[new Date(start).getMonth()]} ${D.years[0]}` : others.length && r.n > Math.max(...others.map(o => o.n)) ? 'The busiest year yet' : top[0]?.score === 100 ? `The year of ${top.length > 1 ? many(top.length, 'perfect score') : 'a perfect score'}` : prev && r.n > prev.n * 1.1 ? `${pct(r.n - prev.n, prev.n)} more beer than ${before}${r.live ? ' at this point' : ''}` : firstSeen.size ? `${nf(r.n)} beers${so}, and ${many(firstSeen.size, 'new brewery', 'new breweries')}` : `${nf(r.n)} beers${so}`;
  return r;
}

/* ── THE CARDS ── each has a ground, a line of words for anybody who cannot see it, the photos
 * it needs, and how it is drawn. */
function rCover(r) {
  // The best forty-eight with a photo, in the order they were drunk.
  const n = Math.min(48, Math.floor(r.L.filter(b => b.img).length / 8) * 8), set = new Set(byScore(r.L.filter(b => b.img)).slice(0, n)), wall = r.L.filter(b => set.has(b)).reverse(), shots = [];
  return { key: 'cover', name: 'Cover', bg: RINK, alt: `${r.all ? 'All years' : r.y} in review. ${r.head}.`, get: () => wall.map((b, i) => rShot(b, 135, 135, { small: true }).then(c => { shots[i] = c; })), draw(p) {
    const s = 135, rows = wall.length / 8, y0 = 142 + Math.max(0, 6 - rows) * s / 2;
    wall.forEach((b, i) => { const x = i % 8, y = Math.floor(i / 8), k = p.at(.1 + ((i * 29) % wall.length) / wall.length * 1.1, .7); if (k <= 0) return; const q = s * (.3 + .7 * k); p.c.save(); p.c.globalAlpha *= k; if (shots[i]) p.c.drawImage(shots[i], x * s + (s - q) / 2, y0 + y * s + (s - q) / 2, q, q); else p.rect(x * s + (s - q) / 2, y0 + y * s + (s - q) / 2, q, q, RSTYLE[b.g]); p.c.restore(); });
    const at = wall.indexOf(r.best); if (at >= 0 && p.t > 1.5) { const k = p.at(1.5, .5); p.c.save(); p.c.strokeStyle = RYEL; p.c.lineWidth = 9 * k; p.c.strokeRect(at % 8 * s + 4.5, y0 + Math.floor(at / 8) * s + 4.5, s - 9, s - 9); p.c.restore(); }
    p.fig(r.all ? `${r.from}–${String(r.to).slice(2)}` : r.y, RP - 12, 1184, { size: 300, max: RC + 24, k: p.raw(.6, 1.1) });
    p.lines(r.head, RP, 1264, { size: 48, w: 600, max: RC, lines: 1, k: p.at(1.4, .7) });
  } };
}
function rCards(r) {
  const cards = [rCover(r)], add = c => c && cards.push(c), so = r.live ? ' so far' : '', year = r.all ? 'all this time' : r.y, at = r.live ? ' at this point' : '';
  const shots = new Map(), want = (b, w, h, o) => rShot(b, w, h, o).then(c => { shots.set(b, c); });
  const by = b => [b.brew, b.tag, b.abvp == null ? '' : abvText(b)].filter(Boolean);

  { const bars = r.all ? r.per.map(o => ({ l: String(o.y), n: o.n })) : r.months.map((l, i) => ({ l: RMON[i][0], n: l.length })), peak = Math.max(1, ...bars.map(b => b.n)), bi = bars.findIndex(b => b.n === peak), gap = 16, w = (RC - gap * (bars.length - 1)) / bars.length, unit = r.all ? 0 : [1, 2, 3, 4, 5, 6].find(u => Math.ceil(peak / u) * w / u <= 440) || 7, cell = unit ? w / unit : 0;
    const d = r.prev ? Math.round((r.real.length - r.prev.real) / r.prev.real * 100) : null, wk = r.real.length / Math.max(1, r.dayN / 7);
    add({ key: 'beers', name: 'Beers', bg: RYEL, alt: `${nf(r.n)} beers${so}.`, draw(p) {
      p.fig(nf(r.n), RP - 10, 400, { size: 330, max: RC + 16, k: p.raw(.1, 1.1) }); p.text('beers' + so, RP, 512, { size: 58, w: 700, k: p.at(.7) });
      p.text(r.typed ? `${r.typed} of them typed in on ${rDay(new Date(D.importDay + 'T12:00'))}, from before` : `That is ${f1(wk)} a week`, RP, 574, { size: 38, max: RC, k: p.at(.9) });
      const base = 1130; bars.forEach((b, i) => { const x = RP + i * (w + gap); if (unit) for (let j = 0; j < b.n; j++) { const k = p.at(.8 + i * .06 + j * .02, .35); if (k > 0) p.rect(x + j % unit * cell, base - (Math.floor(j / unit) + 1) * cell + (1 - k) * -26, cell - 3, cell - 3, i === bi ? '#ffffff' : RINK, k); } else { const h = b.n / peak * 420 * p.at(.8 + i * .08, .8); p.rect(x, base - h, w, h, i === bi ? '#ffffff' : RINK); p.text(nf(b.n), x + w / 2, base - h - 18, { size: 34, w: 700, align: 'center', k: p.at(1.2 + i * .08) }); } p.text(b.l, x + w / 2, base + 48, { size: 30, w: 600, align: 'center', a: r.live && i > new Date().getMonth() ? .35 : 1 }); });
      p.lines(r.all ? `${bars[bi].l} was the biggest, with ${nf(peak)}` : `${RMON[bi]} was the busiest, with ${many(peak, 'beer')}${d != null && Math.abs(d) < 400 ? `. ${d ? `${Math.abs(d)}% ${d > 0 ? 'up on' : 'down on'}` : 'Level with'} ${r.before}${at}` : ''}`, RP, 1246, { size: 36, w: 600, max: RC, lines: 2, lh: 44, k: p.at(2) });
    } }); }

  if (r.best) { const b = r.best, bg = RSTYLE[b.g] === RSTYLE.rest ? '#3b3f46' : RSTYLE[b.g]; add({ key: 'best', name: r.all ? 'The best of all' : 'Beer of the year', bg, alt: `${r.all ? 'The best of all' : 'Beer of the year' + so}: ${b.name} by ${b.brew}, ${b.score} out of 100.`, get: () => [want(b, 560, 760)], draw(p) {
    p.photo(shots.get(b), b, RP, 150, 560, 760, p.raw(.1, .9)); const x = RP + 560 + 34, w = RW - 60 - x;
    p.fig(b.score, x - 8, 900, { size: 250, max: w + 10, k: p.raw(.7, 1) }); p.text('out of 100', x, 700, { size: 32, w: 600, a: .85, k: p.at(1) });
    const y = p.lines(b.name, RP, 1020, { size: 84, w: 700, max: RC, lines: 2, lh: 92, k: p.at(.9, .7) });
    p.text(by(b).join('  ·  '), RP, y + 66, { size: 38, w: 500, max: RC, k: p.at(1.3) });
    p.text(r.top.length === 2 ? `Level on ${b.score} with ${r.top.find(x => x !== b).name}` : r.top.length > 2 ? `One of ${r.top.length} to score ${b.score}` : r.five[1] ? `${b.score - r.five[1].score} ahead of anything else` : '', RP, 1268, { size: 34, w: 600, max: RC, a: .85, k: p.at(1.7) });
  } }); }

  if (r.five.length === 5) add({ key: 'five', name: 'Top five', bg: RPAPER, alt: `The top five: ${r.five.map(b => `${b.name}, ${b.score}`).join('; ')}.`, get: () => r.five.map(b => want(b, 186, 186)), draw(p) {
    r.five.forEach((b, i) => { const y = 150 + i * 218, k = p.raw(.1 + i * .22, .7), e = p.at(.35 + i * .22); p.photo(shots.get(b), b, RP, y, 186, 186, k); const x = RP + 186 + 34, w = RC - 186 - 34 - 150;
      const l = p.wrap(b.name, 44, 700, w).length > 1; p.lines(b.name, x, y + (l ? 58 : 82), { size: 44, w: 700, max: w, lines: 2, lh: 50, k: e }); p.text(b.brew || b.tag, x, y + (l ? 156 : 132), { size: 32, a: .65, max: w, k: e });
      p.fig(b.score, RW - RP, y + 126, { size: 92, align: 'right', k: p.raw(.45 + i * .22, .8), max: 150 }); if (i) p.line(RP, y - 16, RW - RP, y - 16, .16 * rClamp(e)); });
  } });

  { const W = (r.all ? D.years.map(k => [String(k), D.beers.filter(b => b.y === k)]) : r.months.map((l, m) => [RMON[m], l])).map(([n, l]) => ({ n, b: byScore(l.filter(b => b.score != null))[0] })).filter(o => o.b), title = r.all ? 'Year by year, the best' : 'Month by month', cols = W.length > 6 ? 3 : 2, w = (RC - 18 * (cols - 1)) / cols, H = Math.min(384, 1140 / Math.ceil(W.length / cols)), ph = Math.round(H - 88);
    if (W.length > 3) add({ key: 'months', name: title, bg: RPAPER, alt: `${title}: ${W.map(o => `${o.n}, ${o.b.name}, ${o.b.score}`).join('; ')}.`, get: () => W.map(o => want(o.b, Math.round(w), ph)), draw(p) {
      W.forEach((o, i) => { const x = RP + i % cols * (w + 18), y = 140 + Math.floor(i / cols) * H, k = .1 + i * .08; if (shots.get(o.b)) p.photo(shots.get(o.b), o.b, x, y, w, ph, p.raw(k, .7)); else p.rect(x, y, w, ph, RSTYLE[o.b.g], p.at(k));
        p.text(o.n, x, y + ph + 36, { size: 30, w: 800, k: p.at(k + .2) }); p.text(o.b.score, x + w, y + ph + 36, { size: 30, w: 800, align: 'right', k: p.at(k + .2) }); p.text(o.b.name, x, y + ph + 68, { size: 26, max: w, k: p.at(k + .3) }); });
    } }); }

  { const g = [...groupBy(r.L, b => b.g)].map(([k, l]) => ({ k, n: l.length, avg: avgOf(l) })).sort((a, b) => b.n - a.n); if (g.length > 1) { const H = 900, tiles = squarify(g, RC + 6, H + 6), most = g.find(o => o.k !== 'rest'), low = k => k === 'IPA' ? 'IPA' : groupName(k).toLowerCase().replace(' & ', ' and '), love = g.filter(o => o.n >= 5 && o.k !== 'rest' && o.avg != null).sort((a, b) => b.avg - a.avg)[0];
    add({ key: 'styles', name: 'By style', bg: RINK, alt: `By style: ${g.map(o => `${groupName(o.k)} ${pct(o.n, r.n)}`).join(', ')}.`, draw(p) {
      tiles.forEach((q, i) => { const k = p.at(.15 + i * .13, 1), x = RP + q.x, y = 142 + q.y, w = q.w - 6, h = q.h - 6, col = RSTYLE[q.k], on = rInk(col); if (k <= 0) return; p.c.save(); p.c.beginPath(); p.c.rect(x, y + h * (1 - k), w, h * k); p.c.clip(); p.rect(x, y, w, h, col);
        // A head on every pour, which settles.
        p.rect(x, y + h * (1 - k), w, Math.min(26, h * .12) * (1 - p.at(1 + i * .13, .9)), '#fff7d6');
        const m = Math.min(26, w * .1); if (w > 130 && h > 60) { const s = Math.max(26, Math.min(38, w / 7.5, h / 4)); p.lines(groupName(q.k), x + m, y + m + s * .8, { size: s, w: 700, c: on, max: w - m * 2, lines: h > 160 ? 2 : 1 }); if (h > 130) p.fig(pct(q.n, r.n), x + m - 3, y + h - m - (h > 260 && w > 300 ? 48 : 6), { size: Math.min(150, w * .32, h * .36), c: on, max: w - m * 2 }); if (h > 260 && w > 300) p.text(`${nf(q.n)} beers, average ${f1(q.avg)}`, x + m, y + h - m, { size: 28, w: 500, c: on, max: w - m * 2 }); }
        // Too narrow to read across, so it reads up.
        if (w <= 130 && w > 34 && h > 120) { p.c.save(); p.c.translate(x + w / 2 + 9, y + h - 18); p.c.rotate(-Math.PI / 2); p.text(`${groupName(q.k)}  ${pct(q.n, r.n)}`, 0, 0, { size: 26, w: 700, c: on, max: h - 36 }); p.c.restore(); }
        p.c.restore(); });
      p.lines(`More ${low(most.k)} than anything else${!love ? '' : love === most ? `, and it scored highest too, at ${f1(love.avg)}` : `. Highest scored: ${low(love.k)}, averaging ${f1(love.avg)}`}.`, RP, 1160, { size: 44, w: 600, max: RC, lines: 3, lh: 54, k: p.at(1.6) });
    } }); } }

  { const t = [...groupBy(r.S, b => b.tag)].map(([k, l]) => ({ k, n: l.length, avg: avgOf(l), g: l[0].g })).filter(o => o.n > 1).sort((a, b) => b.avg - a.avg || b.n - a.n), top = t.slice(0, 12), tried = new Set(r.L.map(b => b.tag)).size;
    if (top.length > 4) add({ key: 'league', name: 'Style league', bg: RINK, alt: `${tried} styles. By average score: ${top.map(o => `${o.k} ${f1(o.avg)} from ${o.n}`).join('; ')}.`, draw(p) {
      const f = p.fig(tried, RP - 8, 270, { size: 170, k: p.raw(.1, 1) }); p.text('styles tried', RP + f.w + 22, 220, { size: 46, w: 700, k: p.at(.5) }); p.text('ranked by average score, two beers or more', RP + f.w + 22, 266, { size: 30, a: .75, max: RC - f.w - 22, k: p.at(.6) });
      top.forEach((o, i) => { const y = 348 + i * 76, k = .5 + i * .07; p.text(o.k, RP, y, { size: 32, w: 700, max: 520, k: p.at(k) }); p.text(many(o.n, 'beer'), RW - RP - 130, y, { size: 28, a: .7, align: 'right', k: p.at(k) }); p.text(f1(o.avg), RW - RP, y, { size: 36, w: 800, align: 'right', k: p.at(k) });
        p.rect(RP, y + 16, RC * o.avg / 100 * p.at(k, .8), 12, RSTYLE[o.g]); });
    } }); }

  if (r.S.length > 11) { const lo = Math.floor(r.ranked.at(-1).score / 5), nb = 20 - lo, col = RC / nb, bins = Array.from({ length: nb }, () => []); [...r.ranked].reverse().forEach(b => bins[Math.min(19, Math.floor(b.score / 5)) - lo].push(b)); const order = GROUPS.map(g => g.k); bins.forEach(l => l.sort((a, b) => order.indexOf(a.g) - order.indexOf(b.g)));
    const inner = col - 7, most = Math.max(...bins.map(l => l.length)); let a = 1; while (a < 14 && Math.ceil(most / a) * (inner / a) > 620) a++; const u = inner / a, d = r.prev?.avg != null ? r.avg - r.prev.avg : null, hi = r.S.filter(b => b.score >= 90).length, X = s => RP + (s - lo * 5) / (nb * 5) * RC;
    add({ key: 'scores', name: 'Every score', bg: RPAPER, alt: `Every score, one square for each beer. The average is ${f1(r.avg)}.`, draw(p) {
      const f = p.fig(f1(r.avg), RP - 8, 320, { size: 210, k: p.raw(.1, 1) }); p.text('average score', RP + f.w + 20, 262, { size: 44, w: 700, max: RC - f.w - 20, k: p.at(.6) }); p.text(d == null ? `over ${many(r.S.length, 'beer')}` : Math.abs(d) < .05 ? `level with ${r.before}` : `${f1(Math.abs(d))} ${d > 0 ? 'higher' : 'lower'} than ${r.before}${at}`, RP + f.w + 20, 314, { size: 34, a: .65, max: RC - f.w - 20, k: p.at(.7) });
      const base = 1078; bins.forEach((l, i) => { l.forEach((b, j) => { const k = p.at(.5 + i * .05 + Math.floor(j / a) * .03, .4); if (k > 0) p.rect(RP + i * col + 3.5 + j % a * u, base - (Math.floor(j / a) + 1) * u - (1 - k) * 60, u - Math.max(1, u * .12), u - Math.max(1, u * .12), RSTYLE[b.g], k); }); if ((i + lo) % 2 === 0) p.text((i + lo) * 5, RP + i * col, base + 42, { size: 26, a: .6 }); }); p.text('100', RW - RP, base + 42, { size: 26, a: .6, align: 'right' });
      const up = (Math.ceil(most / a) * u + 46) * p.at(1.6, .7); p.rect(X(r.avg) - 2, base - up, 4, up, RINK); p.rect(RP, base + 4, RC, 3, RINK, .25);
      let x = RP, y = 1172; GROUPS.filter(g => r.S.some(b => b.g === g.k)).forEach(g => { p.font(26); const w = p.c.measureText(groupName(g.k)).width + 60; if (x + w > RW - RP + 30) { x = RP; y += 40; } p.rect(x, y - 19, 21, 21, RSTYLE[g.k]); p.text(groupName(g.k), x + 31, y, { size: 26 }); x += w; });
      p.text(hi ? `${many(hi, 'beer')} scored 90 or more` : `Nothing reached 90`, RP, 1282, { size: 36, w: 600, k: p.at(2) });
    } }); }

  { const l = r.ranked.filter(b => b.score >= 90);
    if (l.length > 5) { const cols = Math.max(3, Math.ceil(Math.sqrt(l.length * .85))), w = RC / cols, h = Math.min(w * 1.25, 940 / Math.ceil(l.length / cols));
      add({ key: 'ninety', name: 'The 90 club', bg: RINK, alt: `${many(l.length, 'beer')} scored 90 or more: ${l.map(b => `${b.name} ${b.score}`).join(', ')}.`, get: () => l.map(b => want(b, Math.round(w), Math.round(h))), draw(p) {
        const f = p.fig(l.length, RP - 8, 270, { size: 170, k: p.raw(.1, 1), c: RYEL }); p.text('scored 90 or more', RP + f.w + 22, 220, { size: 44, w: 700, max: RC - f.w - 22, k: p.at(.5) }); p.text(`${pct(l.length, r.S.length)} of everything scored`, RP + f.w + 22, 266, { size: 30, a: .75, k: p.at(.6) });
        l.forEach((b, i) => { const x = RP + i % cols * w, y = 320 + Math.floor(i / cols) * h, k = .4 + i * .04; p.photo(shots.get(b), b, x + 3, y + 3, w - 6, h - 6, p.raw(k, .6)); const q = p.at(k + .3); if (q > 0) { p.rect(x + 3, y + h - 45, 62, 42, RYEL, q); p.text(b.score, x + 34, y + h - 14, { size: 28, w: 800, c: RINK, align: 'center', rise: 0, k: q }); } });
      } }); } }

  { const t = r.brews.slice(0, 7), max = t[0]?.n || 1; if (t.length > 2) add({ key: 'breweries', name: 'Breweries', bg: RAMB, alt: `${many(r.brews.length, 'brewery', 'breweries')}${r.fresh ? `, ${r.fresh} of them for the first time` : ''}. Most often ${t[0].w.name}, with ${t[0].n}.`, draw(p) {
    const f = p.fig(nf(r.brews.length), RP - 8, 330, { size: 240, k: p.raw(.1, 1) }); p.text('breweries', RP + f.w + 22, 268, { size: 50, w: 700, max: RC - f.w - 22, k: p.at(.6) }); p.text(r.all ? 'in ' + many(new Set(r.lands.map(l => MAP_UK.has(l.k) ? 'UK' : l.k)).size, 'country', 'countries') : r.fresh === r.brews.length ? 'all for the first time' : `${nf(r.fresh)} for the first time`, RP + f.w + 22, 324, { size: 36, max: RC - f.w - 22, k: p.at(.7) });
    t.forEach((o, i) => { const y = 440 + i * 108, e = p.at(.5 + i * .1), nw = !r.all && r.fresh < r.brews.length && !D.beers.some(b => b.y < +r.y && (b.breweryIds || []).includes(o.w.id)); const w = p.text(o.w.name, RP, y + 30, { size: 40, w: 700, max: 620, k: e }); if (nw && e > .5) { p.rect(RP + w + 18, y + 2, 72, 34, RINK); p.text('new', RP + w + 54, y + 27, { size: 24, w: 700, c: RYEL, align: 'center' }); }
      p.text(o.avg == null ? '' : 'average ' + f1(o.avg), RW - RP - 110, y + 30, { size: 30, align: 'right', k: e, a: .8 }); p.text(o.n, RW - RP, y + 30, { size: 42, w: 800, align: 'right', k: e }); p.rect(RP, y + 50, RC * o.n / max * p.at(.6 + i * .1, .9), 22, RINK); });
    p.text(`${pct(t[0].n, r.n)} of everything ${r.all ? 'since ' + D.years[0] : 'this year'} came from ${t[0].w.name}`.replace('this year', r.live ? 'this year' : 'in ' + r.y), RP, 1270, { size: 34, w: 600, max: RC, k: p.at(1.8) });
  } }); }

  { const { marks } = mapMarks(r.L), uk = marks.filter(m => m.land === 'UK' || m.land === 'Ireland' || m.land === 'Isle of Man'), away = new Set(marks.map(m => m.land).filter(l => l !== 'UK')).size; if (marks.length > 4) { const W = RW, H = 940, home = uk.length > 4, cam = home ? { ...mapFit([-8.4, 49.8, 2, 58.8], W, H, 0) } : mapFit(MAP_BOX.world, W, H, 20), list = home ? uk : mapByLand(marks), biggest = Math.max(...list.map(m => m.n)), k = Math.min(15, 92 / Math.sqrt(biggest), Math.sqrt(.055 * W * H / sum(list.map(m => m.n)))), side = m => Math.max(10, k * Math.sqrt(m.n)), pos = mapSpread(list, cam, W, H, side, 3), px = []; mapPixels(cam, W, H, 15, new Set(['United Kingdom', 'Ireland', 'Isle of Man']), (x, y, a, s) => px.push([x, y, 13 * (.35 + .65 * a), s, Math.hypot(x - W / 2, y - H / 2)]));
      const dots = list.map(m => { const o = pos.get(m.k); return { m, x: (m.x - cam.x) * cam.s + W / 2 + o.dx, y: (m.y - cam.y) * cam.s + H / 2 + o.dy, r: o.r }; }).sort((a, b) => a.y - b.y), tone = ['#9aa1ab', '#6d4d00', '#a87400', '#dc9a0a', '#ffc933', '#fff3a6'], L = r.lands.filter(l => l.k !== 'UK, place not given'), rest = L.slice(3), n = new Set(L.map(l => MAP_UK.has(l.k) ? 'UK' : l.k)).size;
      add({ key: 'map', name: 'Where they came from', bg: RINK, alt: `Where they came from: ${L.slice(0, 5).map(l => `${l.k} ${l.n}`).join(', ')}.`, draw(p) {
        const y0 = 118, t = p.t; p.c.save(); p.c.beginPath(); p.c.rect(0, y0, W, H); p.c.clip(); for (const s of [0, 1]) { p.c.fillStyle = s ? '#3a3a41' : '#232327'; p.c.beginPath(); for (const [x, y, q, on, d] of px) { if (on !== !!s) continue; const e = rClamp((t * 1100 - d) / 160), z = q * e; if (z > .5) p.c.rect(x + (15 - z) / 2, y0 + y + (15 - z) / 2, z, z); } p.c.fill(); }
        dots.forEach((d, i) => { const e = p.at(.7 + i / dots.length * 1.1, .45), z = d.r * e; if (z > .4) p.rect(d.x - z, y0 + d.y - z, z * 2, z * 2, tone[mapTone(d.m.avg)]); }); p.c.restore();
        L.slice(0, 3).forEach((l, i) => { const x = RP + i * (RC / 3); p.fig(nf(l.n), x - 3, 1164, { size: 84, k: p.raw(1.1 + i * .15, .8) }); p.text(l.k, x, 1204, { size: 30, w: 600, max: RC / 3 - 20, k: p.at(1.3 + i * .15) }); });
        p.lines(rest.length ? `And ${rest.slice(0, 5).map(l => `${l.n} from ${l.k}`).join(', ')}${rest.length > 5 ? `, and ${rest.length - 5} more places` : ''}` : `All of it from ${L.map(l => l.k).join(' and ')}`, RP, 1258, { size: 29, a: .75, max: RC, lines: 2, lh: 38, k: p.at(1.9) });
      } }); } }

  if (!r.all && r.days.size > 5) { const Y = +r.y, ramp = ['#ffe78a', '#fcc93a', '#e79a00', '#a96300', '#5f3400'], ks = [...r.days.keys()].sort(), T = ks.map(k => +new Date(k + 'T12:00')); let run = 1, best = 1, bEnd = T[0], gap = 0, gEnd = 0; for (let i = 1; i < T.length; i++) { const d = Math.round((T[i] - T[i - 1]) / DAY); run = d === 1 ? run + 1 : 1; if (run > best) { best = run; bEnd = T[i]; } if (d - 1 > gap) { gap = d - 1; gEnd = T[i]; } }
    add({ key: 'days', name: 'Days', bg: RPAPER, alt: `Beers logged on ${many(r.days.size, 'day')}. The longest run is ${many(best, 'day')} and the longest gap ${many(gap, 'day')}.`, draw(p) {
      const f = p.fig(r.days.size, RP - 8, 310, { size: 210, k: p.raw(.1, 1) }); p.text('days with a beer logged', RP + f.w + 20, 250, { size: 44, w: 700, max: RC - f.w - 20, k: p.at(.6) }); p.text(r.opened ? `out of ${r.dayN}, from ${rDay(r.start)}` : `out of ${r.dayN}${so}`, RP + f.w + 20, 302, { size: 34, a: .65, k: p.at(.7) });
      const lx = 76, cw = (RC - lx) / 31, ch = 58, through = r.live ? r.dayN : 999; let n = 0; for (let m = 0; m < 12; m++) { const N = new Date(Y, m + 1, 0).getDate(), y = 400 + m * ch; p.text(RMON[m].slice(0, 3), RP, y + 35, { size: 28, w: 600, a: .7 }); for (let d = 1; d <= N; d++, n++) { const x = RP + lx + (d - 1) * cw, l = r.days.get(`${Y}-${p2(m + 1)}-${p2(d)}`), k = p.at(.4 + n * .0042, .4); p.rect(x, y, cw - 4, ch - 9, '#e6e6e4', n < through ? 1 : .4); if (l && k > 0) p.rect(x, y + (ch - 9) * (1 - k), cw - 4, (ch - 9) * k, ramp[Math.min(4, l.length - 1)]); } }
      p.text('One beer', RP, 1152, { size: 26, a: .7 }); ramp.forEach((c, i) => p.rect(RP + 124 + i * 30, 1131, 26, 26, c)); p.text('five or more', RP + 284, 1152, { size: 26, a: .7 });
      p.lines(`${best > 1 ? `The longest run was ${many(best, 'day')}, up to ${rDay(bEnd)}. ` : ''}${gap > 6 ? `The longest gap was ${many(gap, 'day')}, until ${rDay(gEnd)}.` : ''}`, RP, 1232, { size: 36, w: 600, max: RC, lines: 2, lh: 46, k: p.at(2) });
    } }); }

  if (r.abv.length > 11) { const st_ = r.abv[0], v = r.abv.map(b => b.abvp).sort(asc), mid = quant(v, .5), W = [[0, .6, '0.5 or less'], [.6, 4, 'under 4'], [4, 5, '4s'], [5, 6, '5s'], [6, 7, '6s'], [7, 9, '7s and 8s'], [9, 99, '9 and up']].map(([a, b, n]) => ({ n, c: v.filter(x => x >= a && x < b).length })), max = Math.max(...W.map(o => o.c)), weak = v.filter(x => x <= .5).length, tone = ['#fff3a6', '#ffe15c', '#fcc02a', '#f0a000', '#d98200', '#b96600', '#8f4a00'];
    add({ key: 'strength', name: 'Strength', bg: '#2c1800', ink: '#fff7e6', alt: `The usual strength was ${f1(mid)}%. The strongest was ${st_.name} at ${abvText(st_)}.`, get: () => [want(st_, 250, 330)], draw(p) {
      p.fig(f1(mid) + '%', RP - 8, 330, { size: 240, k: p.raw(.1, 1), max: RC }); p.text('the usual strength', RP, 410, { size: 46, w: 700, k: p.at(.6) });
      W.forEach((o, i) => { const y = 480 + i * 62, k = p.at(.5 + i * .09, .9); p.text(o.n, RP, y + 34, { size: 30, w: 600, a: .85 }); p.rect(RP + 200, y, Math.max(o.c ? 4 : 0, (RC - 290) * o.c / max) * k, 48, tone[i]); p.text(o.c, RP + 200 + (RC - 290) * o.c / max * k + 16, y + 35, { size: 30, w: 700, k: p.at(1 + i * .09) }); });
      const y = 950; p.photo(shots.get(st_), st_, RP, y, 250, 330, p.raw(1.1, .8)); const x = RP + 284, w = RC - 284; p.text('The strongest', x, y + 40, { size: 30, w: 600, a: .75, k: p.at(1.4) }); const e = p.lines(st_.name, x, y + 98, { size: 48, w: 700, max: w, lines: 2, lh: 54, k: p.at(1.5) }); p.text(`${st_.brew ? st_.brew + '  ·  ' : ''}${abvText(st_)}`, x, e + 48, { size: 32, max: w, k: p.at(1.6) }); p.lines(weak ? `${many(weak, 'beer')} had next to no alcohol` : '', x, y + 316, { size: 32, w: 600, max: w, lines: 1, k: p.at(1.9) });
    } }); }

  if (r.real.length > 11) { const m = Math.max(...r.wd), di = r.wd.indexOf(m), [bd, bl] = [...r.days].sort((a, b) => b[1].length - a[1].length)[0], bdT = new Date(bd + 'T12:00'), top = byScore(bl)[0], n = sum(r.wd);
    add({ key: 'when', name: 'When', bg: RYEL, alt: `${RDOW[di]} was the day: ${pct(m, n)} of beers. The most logged in one day was ${bl.length}, on ${rDay(bdT, r.all)}.`, draw(p) {
      p.lines(RDOW[di] + 's', RP - 4, 300, { size: 170, w: 400, fig: true, max: RC + 10, lines: 1, k: p.at(.1, .8) }); p.text(`${pct(m, n)} of the beers, more than any other day`, RP, 376, { size: 38, w: 600, max: RC, k: p.at(.6) });
      const cw = (RC + 14) / 7, base = 900, u = 420; r.wd.forEach((c, i) => { const h = c / m * u * p.at(.5 + i * .07, .9), x = RP + i * cw; p.rect(x, base - h, cw - 14, h, i === di ? '#ffffff' : RINK); p.text(c, x + (cw - 14) / 2, base - h - 16, { size: 32, w: 700, align: 'center', k: p.at(1.1 + i * .07) }); p.text(RDOW[i].slice(0, 3), x + (cw - 14) / 2, base + 44, { size: 30, w: 600, align: 'center' }); });
      p.line(RP, 1000, RW - RP, 1000, .3); const f = p.fig(bl.length, RP - 5, 1150, { size: 150, k: p.raw(1.3, .8) }); p.text('logged in one day', RP + f.w + 24, 1096, { size: 42, w: 700, max: RC - f.w - 24, k: p.at(1.5) }); p.text(`${RDOW[(bdT.getDay() + 6) % 7]} ${rDay(bdT, r.all)}`, RP + f.w + 24, 1146, { size: 34, k: p.at(1.6) }); p.text(`The best of them was ${top.name}${top.score == null ? '' : `, at ${top.score}`}`, RP, 1240, { size: 34, w: 600, max: RC, k: p.at(1.9) });
    } }); }

  { const t = r.brews.filter(o => o.s.length > 2).sort((a, b) => b.avg - a.avg || b.n - a.n).slice(0, 6), fresh = r.ranked.find(b => b.newBrew);
    if (t.length > 2) add({ key: 'bestbrew', name: 'Best breweries', bg: RAMB, alt: `The best breweries by average score, three beers or more: ${t.map(o => `${o.w.name} ${f1(o.avg)}`).join(', ')}.`, get: () => fresh && !r.all ? [want(fresh, 210, 270)] : [], draw(p) {
      p.text('Best breweries', RP, 210, { size: 76, w: 800, k: p.at(.1) }); p.text('average score, three beers or more', RP, 260, { size: 32, k: p.at(.3) });
      t.forEach((o, i) => { const y = 356 + i * 100, k = .4 + i * .1; p.text(o.w.name, RP, y, { size: 42, w: 700, max: 600, k: p.at(k) }); p.text(many(o.n, 'beer'), RW - RP - 170, y, { size: 30, a: .75, align: 'right', k: p.at(k) }); p.text(f1(o.avg), RW - RP, y, { size: 48, w: 800, align: 'right', k: p.at(k) }); p.rect(RP, y + 22, RC * p.at(k, .8), 3, RINK, .25); });
      if (fresh && !r.all) { const y = 990; p.photo(shots.get(fresh), fresh, RP, y, 210, 270, p.raw(1.1, .8)); const x = RP + 244; p.text('Best from a brewery new to you', x, y + 60, { size: 30, w: 600, max: RC - 244, k: p.at(1.3) }); const e = p.lines(fresh.name, x, y + 122, { size: 46, w: 800, max: RC - 244, lines: 2, k: p.at(1.4) }); p.text(`${fresh.brew}  ·  ${fresh.score}`, x, e + 52, { size: 32, max: RC - 244, k: p.at(1.6) }); }
    } }); }

  if (r.worst) { const b = r.worst; add({ key: 'worst', name: 'One to forget', bg: '#2a2b2f', alt: `One to forget: ${b.name} by ${b.brew}, ${b.score} out of 100.`, get: () => [want(b, 470, 590, { grey: true })], draw(p) {
    // It slips off the straight, as it should.
    const k = p.raw(.1, .8), tip = p.at(1.1, .5) * .06; p.c.save(); p.c.translate(RP + 60 + 235, 160 + 590); p.c.rotate(-tip); p.photo(shots.get(b), b, -235, -590, 470, 590, k); p.c.restore();
    p.fig(b.score, RW - RP, 746, { size: 240, align: 'right', k: p.raw(.7, 1), max: 330 }); p.text('out of 100', RW - RP, 520, { size: 32, a: .75, align: 'right', k: p.at(1) });
    const y = p.lines(b.name, RP, 930, { size: 78, w: 700, max: RC, lines: 2, lh: 86, k: p.at(.9) }); p.text(by(b).join('  ·  '), RP, y + 62, { size: 36, a: .85, max: RC, k: p.at(1.2) });
    p.lines(r.avg != null ? `${Math.round(r.avg - b.score)} points under the average${r.lows > 1 ? `, and not alone: ${r.lows} beers scored ${b.score}` : ''}.` : '', RP, 1230, { size: 36, w: 600, max: RC, lines: 2, lh: 46, k: p.at(1.6) });
  } }); }

  { const a = r.real.at(-1), z = r.real[0]; if (!r.all && a && z && a !== z) add({ key: 'ends', name: 'First and last', bg: RPAPER, alt: `The first was ${a.name} on ${rDay(a.t)}. The latest was ${z.name} on ${rDay(z.t)}.`, get: () => [want(a, 440, 580), want(z, 440, 580)], draw(p) {
    [[a, 'The first'], [z, r.live ? 'The latest' : 'The last']].forEach(([b, t], i) => { const x = RP + i * (440 + 32), s = .1 + i * .5; p.photo(shots.get(b), b, x, 150, 440, 580, p.raw(s, .9)); p.text(t, x, 794, { size: 32, w: 600, a: .65, k: p.at(s + .4) }); p.text(rDay(b.t), x, 850, { size: 50, w: 700, max: 440, k: p.at(s + .5) }); const y = p.lines(b.name, x, 916, { size: 38, w: 600, max: 430, lines: 3, lh: 46, k: p.at(s + .6) }); p.text(b.brew, x, y + 46, { size: 30, a: .7, max: 430, k: p.at(s + .7) }); if (b.score != null) p.fig(b.score, x - 4, y + 156, { size: 100, k: p.raw(s + .8, .8) }); });
    p.text(`${many(r.real.length - 2, 'more beer')} in between`, RP, 1282, { size: 36, w: 600, k: p.at(1.9) });
  } }); }

  if (!r.all && r.prev) { const cut = r.live ? new Date(new Date().setFullYear(r.before)).getTime() : Infinity, P = D.beers.filter(b => b.y === r.before && b.t <= cut && b.day !== D.importDay), Q = r.real;
    const sums = l => { const a = l.map(b => b.abvp).filter(v => v != null).sort(asc), sc = l.filter(b => b.score != null); return [l.length, avgOf(l), new Set(l.flatMap(b => b.breweryIds || [])).size, sum(l.map(b => b.firsts)), new Set(l.map(b => b.tag)).size, sc.filter(b => b.score >= 90).length, quant(a, .5)]; };
    const was = sums(P), is = sums(Q), names = ['Beers', 'Average score', 'Breweries', 'New breweries', 'Styles', 'Scored 90 or more', 'Usual strength'], show = (v, i) => v == null ? 'n/a' : i === 1 ? f1(v) : i === 6 ? f1(v) + '%' : nf(v);
    if (P.length > 5) add({ key: 'versus', name: `Against ${r.before}`, bg: RPAPER, alt: `${r.y} against ${r.before}: ${names.map((n, i) => `${n}, ${show(is[i], i)} against ${show(was[i], i)}`).join('; ')}.`, draw(p) {
      p.text(`${r.y} against ${r.before}`, RP, 210, { size: 76, w: 800, max: RC, k: p.at(.1) }); p.text(String(r.before), RW - RP - 230, 300, { size: 34, w: 700, a: .55, align: 'right', k: p.at(.3) }); p.text(r.y, RW - RP, 300, { size: 34, w: 800, align: 'right', k: p.at(.3) });
      names.forEach((n, i) => { const y = 420 + i * 122, k = .4 + i * .1; p.line(RP, y - 78, RW - RP, y - 78, .16 * p.at(k)); p.text(n, RP, y, { size: 36, w: 600, max: 380, k: p.at(k) }); p.text(show(was[i], i), RW - RP - 230, y, { size: 48, a: .55, align: 'right', k: p.at(k) }); p.text(show(is[i], i), RW - RP, y, { size: 62, w: 800, align: 'right', k: p.at(k + .1) }); });
    } }); }

  if (r.per.length > 1) { const P = r.per, mx = Math.max(...P.map(o => o.n)), as = P.map(o => o.avg).filter(v => v != null), lo = Math.floor(Math.min(...as)) - 1, hi = Math.ceil(Math.max(...as)) + 1, w = (RC + 20) / P.length, me = o => r.all || o.y === +r.y, bestA = [...P].filter(o => o.avg != null).sort((a, b) => b.avg - a.avg)[0];
    add({ key: 'years', name: 'Year by year', bg: RAMB, alt: `Year by year: ${P.map(o => `${o.y}, ${nf(o.n)} beers, average ${f1(o.avg)}`).join('; ')}.`, draw(p) {
      p.text('Beers', RP, 200, { size: 44, w: 700, k: p.at(.1) }); P.forEach((o, i) => { const h = o.n / mx * 330 * p.at(.3 + i * .1, .9), x = RP + i * w; p.rect(x, 620 - h, w - 20, h, me(o) ? RINK : '#fff', me(o) ? 1 : .55); p.text(nf(o.n), x + (w - 20) / 2, 620 - h - 16, { size: 36, w: 700, align: 'center', k: p.at(.8 + i * .1) }); p.text(o.y, x + (w - 20) / 2, 668, { size: 32, w: me(o) ? 800 : 500, align: 'center' }); });
      p.text('Average score', RP, 800, { size: 44, w: 700, k: p.at(.6) }); p.text(`from ${lo} to ${hi}`, RW - RP, 800, { size: 28, a: .75, align: 'right', k: p.at(.7) }); const Y = v => 1130 - (v - lo) / (hi - lo) * 230, pt = P.map((o, i) => [RP + i * w + (w - 20) / 2, o.avg == null ? null : Y(o.avg), o]).filter(q => q[1] != null), K = p.at(.9, 1.2) * (pt.length - 1); p.c.save(); p.c.strokeStyle = RINK; p.c.lineWidth = 5; p.c.beginPath(); pt.forEach((q, i) => { if (!i) return p.c.moveTo(q[0], q[1]); const f = rClamp(K - i + 1); if (f > 0) p.c.lineTo(pt[i - 1][0] + (q[0] - pt[i - 1][0]) * f, pt[i - 1][1] + (q[1] - pt[i - 1][1]) * f); }); p.c.stroke(); p.c.restore();
      pt.forEach(([x, y, o], i) => { const e = p.at(.9 + i * .22, .4), z = (me(o) ? 16 : 12) * e; p.rect(x - z, y - z, z * 2, z * 2, RINK); if (!me(o)) p.rect(x - z + 5, y - z + 5, z * 2 - 10, z * 2 - 10, '#fff'); p.text(f1(o.avg), x, y - 34, { size: 36, w: 700, align: 'center', k: p.at(1.1 + i * .22) }); });
      p.lines(r.live && r.left ? `${r.y} still has ${many(r.left, 'day')} to go` : 'Marking has risen over time, so years do not compare fairly', RP, 1262, { size: 36, w: 600, max: RC, lines: 1, k: p.at(2) });
    } }); }

  add(rFinale(r)); return cards;
}
/* The whole of it on one page: six figures, and a barcode whose bars are the days. */
function rFinale(r) {
  const F = [[nf(r.n), 'beers'], [r.avg == null ? 'n/a' : f1(r.avg), 'average score'], [nf(r.brews.length), 'breweries'], r.all ? [nf(D.years.length), 'years'] : [nf(r.fresh), 'new breweries'], [nf(new Set(r.lands.map(l => MAP_UK.has(l.k) ? 'UK' : l.k)).size), 'countries'], [r.best ? String(r.best.score) : 'n/a', 'top score']];
  const N = 95, bars = Array.from({ length: N }, () => 0); r.real.forEach(b => { bars[Math.min(N - 1, Math.floor((b.t - r.start) / Math.max(1, (r.all ? r.end : +new Date(+r.y + 1, 0, 1)) - r.start) * N))]++; }); const m = Math.max(1, ...bars);
  return { key: 'all', name: 'All of it', bg: RYEL, alt: `${r.all ? 'All years' : r.y}: ${F.map(f => f.join(' ')).join(', ')}.`, draw(p) {
    p.fig(r.all ? `${r.from}–${String(r.to).slice(2)}` : r.y, RP - 10, 370, { size: 290, max: RC + 20, k: p.raw(.05, 1) }); p.lines(r.head, RP, 452, { size: 42, w: 600, max: RC, lines: 1, k: p.at(.5) });
    F.forEach(([v, n], i) => { const x = RP + i % 2 * (RC / 2 + 12), y = 530 + Math.floor(i / 2) * 176, k = .4 + i * .1; p.rect(x, y, (RC / 2 - 12) * p.at(k, .7), 4, RINK); p.fig(v, x - 4, y + 104, { size: 100, k: p.raw(k + .1, .8), max: RC / 2 - 30 }); p.text(n, x, y + 146, { size: 32, w: 600, k: p.at(k + .3) }); });
    const w = RC / N, y = 1084, h = 130; bars.forEach((b, i) => { const k = p.at(1 + i * .008, .4); if (b) p.rect(RP + i * w, y + h * (1 - k), Math.max(1.5, w * (.22 + .78 * b / m)), h * k, RINK); });
    p.text('ipaokay.co.uk', RP, 1268, { size: 38, w: 700, k: p.at(1.7) }); p.text(r.best ? r.best.name : '', RW - RP, 1268, { size: 32, align: 'right', max: 520, k: p.at(1.8) });
  } };
}
function rDraw(c, card, t, fmt, r) {
  const H = RFMT[fmt], ink = card.ink || rInk(card.bg); c.save(); c.fillStyle = card.bg; c.fillRect(0, 0, RW, H); c.translate(0, (H - RB) / 2);
  const p = rPen(c, t, ink); p.rect(RP, 62, 26, 26, card.bg === RYEL ? RINK : ink === RINK ? RINK : RYEL); p.rect(RP + 14, 76, 8, 8, card.bg === RYEL ? RYEL : ink === RINK ? RYEL : RINK);
  p.text(card.key === 'cover' ? 'Year in review' : card.name, RP + 44, 87, { size: 32, w: 600 }); p.text(r.all ? `${r.from} to ${r.to}` : r.live ? `${r.y}, to ${rDay(Date.now())}` : r.y, RW - RP, 87, { size: 32, a: .75, align: 'right' });
  card.draw(p); c.restore();
}

/* ── PUTTING ONE TOGETHER ── */
const rMade = new Map();
const rFonts = () => document.fonts?.load ? Promise.race([Promise.all(['400 40px Sora', '500 40px "Plus Jakarta Sans"', '600 40px "Plus Jakarta Sans"', '700 40px "Plus Jakarta Sans"', '800 40px "Plus Jakarta Sans"'].map(f => document.fonts.load(f, '0123 Year').catch(() => null))), new Promise(ok => setTimeout(ok, 2500))]) : Promise.resolve();
/* A card's photos are fetched when it is first wanted, so looking at a page of them does not
   wait for the last. `card.set` settles when the card can be drawn as it is meant to be. */
const rSet = card => card.set ||= Promise.all([rFonts(), ...(card.get?.() || [])]).then(() => { card.done = true; });
async function rReview(y, coverOnly) {
  const key = [y, D.syncedAt, dayKey(new Date()), !!coverOnly].join('|'); if (rMade.has(key)) return rMade.get(key); if (rMade.size > 8) { rMade.clear(); rShots.clear(); }
  if (!coverOnly) await mapFiles(); const r = rSums(y); if (!r) return null; const made = { r, cards: coverOnly ? [rCover(r)] : rCards(r) }; rMade.set(key, made); return made;
}
function rPaint(cv, made, i, t, fmt) { const c = cv.getContext('2d'), s = cv.width / RW; c.setTransform(s, 0, 0, s, 0, 0); rDraw(c, made.cards[i], t, fmt, made.r); }
/* Draw a card as it arrives, once, and leave it finished. */
function rArrive(cv, made, i, fmt, w, quiet) {
  cv.width = w; cv.height = Math.round(w * RFMT[fmt] / RW); const c = cv.getContext('2d'); c.fillStyle = made.cards[i].bg; c.fillRect(0, 0, cv.width, cv.height);
  return rSet(made.cards[i]).then(() => { if (quiet || rStill()) return rPaint(cv, made, i, RDONE, fmt); const t0 = performance.now(), go = now => { if (!cv.isConnected) return; const t = (now - t0) / 1000; rPaint(cv, made, i, t > 3.4 ? RDONE : t, fmt); if (t <= 3.4) requestAnimationFrame(go); }; requestAnimationFrame(go); });
}

/* ── SAVING ── a phone gets its own share sheet, which is where Instagram is; a computer gets files. */
async function rFile(made, i, fmt) {
  await rSet(made.cards[i]); const cv = document.createElement('canvas'); cv.width = RW; cv.height = RFMT[fmt]; rPaint(cv, made, i, RDONE, fmt);
  const b = await new Promise((ok, no) => cv.toBlob(x => x ? ok(x) : no(new Error('The picture could not be made.')), 'image/jpeg', .94)); return new File([b], `ipaokay-${made.r.all ? 'all-years' : made.r.y}-${p2(i + 1)}-${made.cards[i].key}-${fmt}.jpg`, { type: 'image/jpeg' });
}
const rCanShare = files => { try { return touch.matches && !!navigator.canShare?.({ files }); } catch (e) { return false; } };
let rReady = null;       // pictures already made, waiting for the tap that sharing needs
async function rSave(btn, made, idx, fmt) {
  const say = s => { btn.dataset.was ||= btn.textContent; btn.textContent = s; }, back = () => { if (btn.dataset.was) { btn.textContent = btn.dataset.was; delete btn.dataset.was; } }, key = made.r.y + fmt + idx.join();
  if (btn.dataset.busy) return; btn.dataset.busy = 1;
  try {
    let files = rReady?.key === key ? rReady.files : null; if (!files) { say(idx.length > 1 ? 'Making the pictures…' : 'Making it…'); files = []; for (const i of idx) files.push(await rFile(made, i, fmt)); } rReady = null;
    if (rCanShare(files)) try { await navigator.share({ files }); back(); return; } catch (e) {
      if (e.name === 'AbortError') { back(); return; }
      // The pictures took longer than the tap was good for: they are ready now, so ask for another.
      if (e.name === 'NotAllowedError') { rReady = { key, files }; say(`Ready: share ${many(files.length, 'picture')}`); return; }
    }
    for (const f of files) { const u = URL.createObjectURL(f), a = document.createElement('a'); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); if (files.length > 1) await new Promise(ok => setTimeout(ok, 260)); }
    say('Saved'); setTimeout(back, 1600);
  } catch (e) { console.warn('Could not save the picture:', e); say('Could not save it'); setTimeout(back, 2400); } finally { delete btn.dataset.busy; }
}

/* ── THE STORY ── */
let rPlaying = null;
function rOpen(made, from = 0) {
  rClose(true); hideTip(); overHistory(); const el = document.createElement('div'); el.className = 'rv-play'; el.tabIndex = -1; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', `${made.r.all ? 'All years' : made.r.y} in review`);
  el.innerHTML = `<div class="rv-stage"><canvas class="rv-canvas" width="1080" height="1920" aria-hidden="true"></canvas><div class="rv-segs" aria-hidden="true">${made.cards.map(() => '<i><b></b></i>').join('')}</div><div class="sr-only" role="status"></div><button class="rv-x" aria-label="Close">${ms('close')}</button><div class="rv-bar"><button class="rv-btn" data-rv="prev" aria-label="Previous">${ms('chevron_left')}</button><button class="rv-btn" data-rv="pause"></button><button class="rv-btn" data-rv="next" aria-label="Next">${ms('chevron_right')}</button><span class="rv-gap"></span><button class="rv-btn" data-rv="story">Save story</button><button class="rv-btn" data-rv="post">Save post</button></div></div>`;
  document.body.append(el); lock(); const cv = $('canvas', el), s = rPlaying = { el, i: 0, t: 0, last: 0, paused: rStill(), held: false, back: document.activeElement };
  const card = () => made.cards[s.i], paint = () => { if (card().done) rPaint(cv, made, s.i, rStill() ? RDONE : s.t, 'story'); else { const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = card().bg; c.fillRect(0, 0, cv.width, cv.height); } };
  const marks = () => $$('.rv-segs b', el).forEach((b, j) => { b.style.transform = `scaleX(${j < s.i ? 1 : j > s.i ? 0 : rStill() ? 1 : rClamp(s.t / RSEC)})`; });
  const icon = () => { const b = $('[data-rv=pause]', el); b.setAttribute('aria-label', s.paused ? 'Play' : 'Pause'); b.innerHTML = ms(s.paused ? 'play_arrow' : 'pause'); };
  const fit = () => { const w = Math.round(Math.min(RW, $('.rv-stage', el).clientWidth * Math.min(2, devicePixelRatio || 1))); if (cv.width !== w) { cv.width = w; cv.height = Math.round(w * 16 / 9); } paint(); };
  const go = i => {
    if (i >= made.cards.length) { s.i = made.cards.length - 1; s.t = RSEC; s.paused = true; icon(); paint(); return marks(); }
    s.i = Math.max(0, i); s.t = 0; const c = card(); el.style.background = c.bg; el.dataset.ink = (c.ink || rInk(c.bg)) === RINK ? 'dark' : 'light'; $(".sr-only", el).textContent = `${s.i + 1} of ${made.cards.length}. ${c.alt}`;
    [i, i + 1, i + 2].forEach(j => made.cards[j] && rSet(made.cards[j]).then(() => { if (rPlaying === s && s.i === j && !s.t) paint(); })); paint(); marks();
  };
  const step = now => { if (rPlaying !== s) return; const dt = s.last ? Math.min(.1, (now - s.last) / 1000) : 0; s.last = now; if (!s.paused && !s.held && !document.hidden && card().done) { s.t += dt; if (s.t >= RSEC && s.i < made.cards.length - 1) go(s.i + 1); else { if (s.t < 3.6) paint(); marks(); } } s.raf = requestAnimationFrame(step); };
  const toggle = () => { s.paused = !s.paused; icon(); };
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) { if (s.swallow) { s.swallow = false; return; } const q = cv.getBoundingClientRect(); return go(e.clientX < q.left + q.width * .33 ? s.i - 1 : s.i + 1); }
    if (b.classList.contains('rv-x')) return rClose(); const w = b.dataset.rv; if (w === 'prev') go(s.i - 1); else if (w === 'next') go(s.i + 1); else if (w === 'pause') toggle(); else { if (!s.paused) toggle(); rSave(b, made, [s.i], w); }
  });
  // Hold to read, as every story works, and a hold is not then a tap. Pull down to leave.
  let down = 0, y0 = 0; cv.onpointerdown = e => { down = performance.now(); y0 = e.clientY; s.held = true; }; cv.onpointercancel = cv.onpointerleave = () => { s.held = false; };
  cv.onpointerup = e => { if (!s.held) return; s.held = false; s.swallow = performance.now() - down > 350; if (e.clientY - y0 > 90 && e.pointerType !== 'mouse') { s.swallow = true; rClose(); } };
  // The page's own shortcuts wait while this is open.
  s.key = e => {
    if (e.key === 'Escape') rClose(); else if (e.key === 'ArrowRight') go(s.i + 1); else if (e.key === 'ArrowLeft') go(s.i - 1); else if (e.key === ' ' && !e.target.closest?.('button')) toggle();
    else if (e.key === 'Tab') { const f = $$('button', el), i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) f[e.shiftKey ? f.length - 1 : 0].focus(); else { e.stopPropagation(); return; } } else { e.stopPropagation(); return; }
    e.preventDefault(); e.stopPropagation();
  };
  s.fit = fit; addEventListener('keydown', s.key, true); addEventListener('resize', fit); icon(); go(from); fit(); el.focus({ preventScroll: true }); s.raf = requestAnimationFrame(step); s.go = go;
}
function rClose(gone) {   // gone: the history step has already been dealt with
  const s = rPlaying; if (!s) return; if (!gone && history.state?.over) history.back(); rPlaying = null; cancelAnimationFrame(s.raf); removeEventListener('keydown', s.key, true); removeEventListener('resize', s.fit); unlock(); s.el.classList.add('closing'); setTimeout(() => s.el.remove(), rStill() ? 0 : 180); s.back?.isConnected && s.back.focus({ preventScroll: true });
}

/* Every beer of the year, a month to a fold, under the cards. Each row opens the beer, as rows do elsewhere. */
function rEvery(r) {
  const M = [...groupBy(r.L, b => b.ym)].sort((a, b) => a[0] < b[0] ? -1 : 1);
  return `<section class="rv-every-beer"><h3 class="rv-head">Every beer of ${r.y}</h3>${M.map(([, l]) => { const a = avgOf(l); return `<details><summary><b>${RMON[new Date(l[0].t).getMonth()]}</b><span>${many(l.length, 'beer')}${a == null ? '' : `, average ${f1(a)}`}</span></summary><div class="list">${[...l].reverse().map(beerItem).join('')}</div></details>`; }).join('')}</section>`;
}

/* ── WHAT YOUR SCORES SAY ── the Insights tab: all years together, or one of them. Scores have risen
 * over the years, even for the same style from the same brewery, so beers are held against their
 * own year before they are held against each other. */
function rFair() {
  const by = new Map(D.years.map(y => { const s = D.beers.filter(b => b.y === y && b.score != null).map(b => b.score), a = mean(s); return [y, { s, a, sd: Math.sqrt(mean(s.map(v => (v - a) ** 2))) || 1, min: Math.min(...s) }]; }));
  return D.beers.filter(b => b.score != null).map(b => { const o = by.get(b.y); return { b, z: (b.score - o.a) / o.sd, rel: b.score - o.a, q: (o.s.filter(v => v < b.score).length + o.s.filter(v => v === b.score).length / 2) / o.s.length }; }).map(x => (x.fav = x.q >= .8, x));
}
const rHue = g => `var(${GROUPS.find(o => o.k === g).v})`;
const rBar = (w, c, val) => `<span class="rv-bar-row"><i style="width:${Math.max(1, Math.min(100, w)) * .5}%;--c:${c}"></i><em>${val}</em></span>`;
const rPick = (why, b) => `<div class="rv-pick"><p class="rv-why">${why}</p><div class="list">${beerItem(b)}</div></div>`;
function rSays(y) {
  const all = y === 'all', every = rFair(), F = all ? every : every.filter(x => x.b.y === +y), least = all ? 15 : 5; if (F.length < 10) return '<p class="rv-p">Not enough scored beers yet.</p>';
  const block = (title, note, body) => `<div class="rv-say"><h4>${title}</h4><p class="rv-p">${note}</p>${body}</div>`;

  const low = l => Math.min(...l.map(x => x.b.score)), span = all ? D.years.map(k => [String(k), every.filter(x => x.b.y === k)]) : RMON.map((n, m) => [n, F.filter(x => x.b.day !== D.importDay && new Date(x.b.t).getMonth() === m)]);
  const drift = block(all ? 'Your marking has risen' : 'Month by month', all ? 'Average score each year, and the lowest given. This is why everything below compares a beer with its own year first.' : 'Average score each month, and the lowest given.',
    span.filter(([, l]) => l.length).map(([n, l]) => { const a = mean(l.map(x => x.b.score)); return `<div class="rv-fig"><b>${n}</b>${rBar(a, 'var(--text)', `${f1(a)}, lowest ${low(l)}`)}</div>`; }).join(''));

  const favs = F.filter(x => x.fav).length, tags = [...groupBy(F, x => x.b.tag)].filter(([, l]) => l.length >= least).map(([k, l]) => ({ k, l, g: l[0].b.g, drink: l.length / F.length * 100, love: l.filter(x => x.fav).length / favs * 100 })).sort((a, b) => b.drink - a.drink).slice(0, 10);
  const top = Math.max(...tags.flatMap(t => [t.drink, t.love]));
  const loved = block('What you drink, what you love', 'The top bar is each style’s share of your beers. The bottom bar is its share of your favourites, meaning the top fifth of their year.',
    tags.map(t => `<div class="rv-fig rv-two"><b>${esc(t.k)}</b><div>${rBar(t.drink / top * 100, 'var(--border-strong)', `${Math.round(t.drink)}% drunk`)}${rBar(t.love / top * 100, rHue(t.g), `${Math.round(t.love)}% of favourites`)}</div></div>`).join(''));

  const best = [...F].sort((a, b) => b.z - a.z || b.b.t - a.b.t).slice(0, 10);
  const fair = block(all ? 'The fairest top ten' : 'The top ten', all ? 'Ranked by how far each stood above the rest of its year.' : 'The highest scores of the year.',
    best.map((x, i) => rPick(`${i + 1}. ${all ? `${x.b.y}, ` : ''}above ${Math.round(x.q * 100)}% of that year`, x.b)).join(''));

  const styles = [...groupBy(F, x => x.b.tag)].filter(([, l]) => l.length >= least).map(([k, l]) => { const usual = mean(l.map(x => x.rel)), x = [...l].sort((a, b) => b.rel - a.rel)[0]; return { k, n: l.length, x, up: x.rel - usual }; }).sort((a, b) => b.n - a.n);
  const beat = block('Best of its kind', 'The beer that most outscored what you usually give its style.',
    styles.map(s => rPick(`${esc(s.k)}: ${Math.round(s.up)} points above your usual${all ? `, ${s.x.b.y}` : ''}`, s.x.b)).join(''));

  const twice = [...groupBy(every, x => `${plain(x.b.name)}|${[...(x.b.breweryIds || [])].sort().join()}`).values()].map(l => [...l].sort((a, b) => a.b.t - b.b.t)).filter(l => l.length > 1 && l[0].b.day !== l.at(-1).b.day && (all || l.some(x => x.b.y === +y)));
  const again = twice.length ? block('Then and now', 'Beers logged twice. A recipe or vintage may have changed between the two.',
    twice.sort((a, b) => b.at(-1).b.t - a.at(-1).b.t).map(l => rPick(`${l.map(x => `${x.b.score} in ${x.b.y}`).join(', then ')}`, l.at(-1).b)).join('')) : '';

  const bands = [['Alcohol-free', 0, .6], ['Under 4%', .6, 4], ['4 to 5%', 4, 5], ['5 to 6%', 5, 6], ['6 to 7%', 6, 7], ['7% and up', 7, 99]].map(([n, lo, hi]) => { const l = F.filter(x => x.b.abvp != null && x.b.abvp >= lo && x.b.abvp < hi); return { n, c: l.length, p: l.length ? l.filter(x => x.fav).length / l.length * 100 : 0 }; }).filter(o => o.c >= (all ? 6 : 3));
  const strength = block('Strength', 'How often a beer of each strength was a favourite.',
    bands.map(o => `<div class="rv-fig"><b>${o.n}</b>${rBar(o.p * 2, 'var(--text)', `${Math.round(o.p)}% of ${o.c}`)}</div>`).join(''));

  return `<section class="rv-says"><h3 class="rv-head">What your scores say${all ? '' : ` about ${y}`}</h3>${drift}${loved}${strength}${fair}${beat}${again}</section>`;
}

function drawInsights() {
  const el = $('#tab-insights'), ys = D.years; let y = st.insights.y; if (y !== 'all' && !ys.includes(+y)) y = st.insights.y = 'all'; save();
  el.$made = true;
  el.innerHTML = `<div class="rv-shelf" role="group" aria-label="Pick a year">${['all', ...[...ys].reverse().map(String)].map(k => `<button class="rv-year${k === y ? ' active' : ''}" aria-pressed="${k === y}" data-iy="${k}">${k === 'all' ? 'All years' : k}</button>`).join('')}</div>${rSays(y)}`;
}
$('#tab-insights').addEventListener('click', e => { const b = e.target.closest('[data-iy]'); if (b) { st.insights.y = b.dataset.iy; drawInsights(); $(`[data-iy="${b.dataset.iy}"]`)?.focus({ preventScroll: true }); } });

/* ── THE TAB ── */
let rAsk = 0, rSeen = '', rIo = null;
async function drawReview() {
  const el = $('#tab-review'), ask = ++rAsk, ys = rYears(), many_ = ys.length > 1, t = new Date();
  // January looks back; the rest of the year looks at itself.
  let y = st.review.y; if (y !== 'all' && !ys.includes(+y)) { const want = t.getMonth() ? t.getFullYear() : t.getFullYear() - 1; y = st.review.y = String(ys.includes(want) ? want : ys.at(-1)); } save();
  const n = Object.fromEntries(ys.map(k => [k, D.beers.filter(b => b.y === k).length])), top = Math.max(...Object.values(n)), h = k => Math.max(4, Math.round(n[k] / top * 100));
  const shelf = `<div class="rv-shelf" role="group" aria-label="Pick a year">${many_ ? `<button class="rv-year rv-every${y === 'all' ? ' active' : ''}" aria-pressed="${y === 'all'}" data-ry="all"><i>${ys.map(k => `<b style="height:${h(k)}%"></b>`).join('')}</i>All years</button>` : ''}${[...ys].reverse().map(k => `<button class="rv-year${String(k) === y ? ' active' : ''}" aria-pressed="${String(k) === y}" data-ry="${k}"><i><b style="height:${h(k)}%"></b></i>${k}</button>`).join('')}</div>`;
  if (!el.$made) el.innerHTML = shelf + '<div class="rv-wait" role="status">Putting the year together…</div>';
  const made = await rReview(y); if (ask !== rAsk || st.tab !== 'review') return; const { r, cards } = made, name = r.all ? 'all years' : r.y, fmt = st.review.fmt, focus = document.activeElement?.dataset?.ry;
  el.$made = made; el.innerHTML = shelf + `<div class="rv-hero"><button class="rv-poster" data-rv-open="0" aria-label="Play ${name} in review"><canvas width="1080" height="1350" data-card="0"></canvas><span class="rv-go">${ms('play_arrow')}</span></button><div><span class="lbl">${r.all ? `${r.from} to ${r.to}` : r.live ? `${r.y} so far` : `${r.y} in review`}</span><h2 class="rv-head">${esc(r.head)}</h2>
    <p class="rv-p">${nf(r.n)} beers from ${many(r.brews.length, 'brewery', 'breweries')}, told in ${cards.length} cards.${r.live ? r.left ? ` There ${r.left === 1 ? 'is 1 day' : `are ${r.left} days`} left, so the figures will move until 31 December.` : ' It is the last day of the year.' : ''}</p>
    <div class="rv-acts"><button class="rv-main" data-rv-open="0">Play ${name}</button><button class="btn" data-rv-says>See the insights</button><button class="btn" data-share-tab>${ms('ios_share')}Share the link</button></div>
    <div class="rv-save"><span class="lbl">Pictures for Instagram</span><div class="chart-ctl" role="group" aria-label="Picture size">${[['story', 'Story 9:16'], ['post', 'Post 4:5']].map(([k, l]) => `<button data-rf="${k}" class="${k === fmt ? 'active' : ''}" aria-pressed="${k === fmt}">${l}</button>`).join('')}</div><button class="btn" data-rv-all="story">All ${cards.length} as stories</button><button class="btn" data-rv-all="post">All ${cards.length} as posts</button></div></div></div>
    <div class="rv-grid">${cards.map((c, i) => `<figure class="rv-card"><button class="rv-thumb" data-rv-open="${i}" aria-label="${esc(c.alt)}"><canvas data-card="${i}"></canvas></button><figcaption><span>${esc(c.name)}</span><div class="rv-dl">${ms('download')}<button data-rv-one="${i}" data-size="story" aria-label="Download ${esc(c.name)} as a story, 9:16">Story</button><button data-rv-one="${i}" data-size="post" aria-label="Download ${esc(c.name)} as a post, 4:5">Post</button></div></figcaption></figure>`).join('')}</div>${r.all ? '' : rEvery(r)}`;
  if (focus) $(`[data-ry="${focus}"]`, el)?.focus({ preventScroll: true }); const quiet = rSeen === r.y; rSeen = r.y; rThumbs(el, made, quiet);
}
/* Each card draws itself as it comes into view, once, and is then a still picture. */
function rThumbs(el, made, quiet) {
  rIo?.disconnect(); rIo = new IntersectionObserver((es, o) => es.forEach(e => { if (!e.isIntersecting) return; o.unobserve(e.target); const hero = !!e.target.closest('.rv-poster'); rArrive(e.target, made, +e.target.dataset.card, hero ? 'post' : st.review.fmt, hero ? 720 : 480, quiet); }), { rootMargin: '60px' });
  $$('canvas[data-card]', el).forEach(cv => { const hero = cv.closest('.rv-poster'), c = made.cards[+cv.dataset.card]; cv.width = 48; cv.height = Math.round(48 * RFMT[hero ? 'post' : st.review.fmt] / RW); const x = cv.getContext('2d'); x.fillStyle = c.bg; x.fillRect(0, 0, 48, 99); rIo.observe(cv); });
}
$('#tab-review').addEventListener('click', e => {
  const b = e.target.closest('button'), m = $('#tab-review').$made; if (!b) return; const d = b.dataset;
  if (d.ry) { st.review.y = d.ry; drawReview(); } else if (d.rvSays != null) { st.insights.y = st.review.y; stale.add('insights'); goTab('insights'); } else if (!m) return; else if (d.rvOpen) rOpen(m, +d.rvOpen); else if (d.rvOne) rSave(b, m, [+d.rvOne], d.size); else if (d.rvAll != null) rSave(b, m, m.cards.map((c, i) => i), d.rvAll);
  else if (d.rf) { st.review.fmt = d.rf; save(); $$('[data-rf]', $('#tab-review')).forEach(x => { const o = x.dataset.rf === d.rf; x.classList.toggle('active', o); x.setAttribute('aria-pressed', o); }); rThumbs($('#tab-review'), m, true); }
});
