// Online library page for the Meghalaya Philharmonic Society Piano Player.
// Everything is read live from the `library` branch of pianomidi-releases, the same data
// the box reads, so a new album shows here as soon as it is pushed there.
import { Midi } from 'https://cdn.jsdelivr.net/npm/@tonejs/midi@2.0.28/+esm';
import * as Score from './score.js?v=2';

const REPO = 'Maxxmeghalayaphilharmonicsociety/pianomidi-releases';
// ?lib=BRANCH reads the library from another branch, to try a library change before it goes in (test pages only).
const LIB = (b => /^[\w.-]+$/.test(b || '') ? b : 'library')(new URLSearchParams(location.search).get('lib'));
const BASE = `https://raw.githubusercontent.com/${REPO}/${LIB}/`;
// Pieces whose licence is "Permission" (shared by their maker for the box) are listed on
// this page but not offered to play or download here. Set to true only if that permission
// also covers sharing them with the public.
const SHARE_PERMISSION_FILES = true;
const SMPLR = 'https://cdn.jsdelivr.net/npm/smplr@1.3.0/+esm';
const SF2LIB = 'https://cdn.jsdelivr.net/npm/soundfont2@0.5.0/+esm';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const url = p => BASE + String(p).split('/').map(encodeURIComponent).join('/');
const fmt = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}` };
const LIC = { 'CC0-1.0': 'CC0', 'CC-BY-4.0': 'CC BY 4.0', 'CC-BY-SA-4.0': 'CC BY-SA 4.0', 'CC-BY-SA-3.0': 'CC BY-SA 3.0', 'Public Domain': 'Public domain', 'Permission': 'With permission' };
const LICURL = { 'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/', 'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/', 'CC-BY-SA-4.0': 'https://creativecommons.org/licenses/by-sa/4.0/', 'CC-BY-SA-3.0': 'https://creativecommons.org/licenses/by-sa/3.0/' };
const open = t => SHARE_PERMISSION_FILES || t.lic !== 'Permission';

let I = null;            // index.json
let credits = {};        // album path -> {typesetters:Set, lic:Set, mutopia:bool}

/* ---------- album covers (drawn like the box draws them) ---------- */
let cvN = 0;
const CV_EM = { lyre: '♫', rose: '✿', moon: '☾', star: '★' };
const cvEsc = esc;
function cvW(s, px, k) { k = (k || 1) * 1.1; let w = 0; for (const c of s) w += /[ .,·:'’ilIj|()]/.test(c) ? .3 : /[A-Z]/.test(c) ? .72 : /[mwMW]/.test(c) ? .85 : .53; return w * px * k }
function cvFit(s, px, max, min, k) { while (px > min && cvW(s, px, k) > max) px -= .5; return px }
function cvLines(t, px, max) {
  if (cvW(t, px) <= max) return [t]; const w = t.split(' '); let best = null;
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(cvW(a, px), cvW(b, px)); if (!best || m < best.m) best = { a, b, m } }
  return best ? [best.a, best.b] : [t]
}
function coverSvg(m) {
  const n = ++cvN, id = s => s + n, S = 'font-family:var(--cvSerif)', seal = 'seal.png';
  const top = (m.full || '').toUpperCase() + (m.years ? '  ·  ' + m.years : '');
  let tp = cvFit(m.title || '', 42, 404, 34), lines = [m.title || ''];
  if (tp <= 34) { tp = cvFit(m.title || '', 34, 404, 24); lines = cvLines(m.title || '', tp, 404); if (lines.length > 1) tp = Math.min(34, ...lines.map(l => cvFit(l, 34, 404, 22))) }
  const two = lines.length > 1, oy = two ? 186 : 196, ty = two ? [308, 344] : [326], ry = two ? 358 : 340;
  const o = [];
  o.push(`<svg class="cover" viewBox="0 0 480 480" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${cvEsc(m.title)}">`,
    `<defs><linearGradient id="${id('g')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--cvBg2)"/><stop offset="1" style="stop-color:var(--cvBg)"/></linearGradient>`,
    `<clipPath id="${id('c')}"><ellipse cx="240" cy="${oy}" rx="60" ry="73"/></clipPath></defs>`,
    `<rect width="480" height="480" fill="url(#${id('g')})"/>`,
    `<g class="cvb" style="fill:none;stroke:var(--gold)"><rect x="14" y="14" width="452" height="452" stroke-width="2.4"/><rect x="21" y="21" width="438" height="438" stroke-width="1" style="stroke-opacity:.75"/></g>`,
    `<image href="${cvEsc(seal)}" x="222" y="30" width="36" height="36"/>`,
    `<text x="240" y="90" text-anchor="middle" data-w="420" style="${S};fill:var(--gold2);font-size:${cvFit(top, 13, 420, 8.5, 1.12)}px;letter-spacing:1px">${cvEsc(top)}</text>`,
    `<ellipse cx="240" cy="${oy}" rx="64" ry="77" style="fill:var(--cvBg);stroke:var(--gold)" stroke-width="2.4"/>`);
  if (m.img) o.push(`<image href="${cvEsc(m.img)}" x="180" y="${oy - 73}" width="120" height="146" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id('c')})"/>`);
  else o.push(`<text x="240" y="${oy + 27}" text-anchor="middle" style="font-family:'DejaVu Sans','Segoe UI Symbol','Noto Sans Symbols 2','Apple Symbols',sans-serif;fill:var(--gold);font-size:76px">${CV_EM[m.em] || CV_EM.lyre}︎</text>`);
  o.push(`<ellipse cx="240" cy="${oy}" rx="68.5" ry="81.5" style="fill:none;stroke:var(--gold);stroke-opacity:.5" stroke-width="1"/>`);
  lines.forEach((l, i) => o.push(`<text x="240" y="${ty[i]}" text-anchor="middle" data-w="410" style="${S};fill:var(--ink);font-size:${tp}px;font-weight:700">${cvEsc(l)}</text>`));
  o.push(`<line x1="190" y1="${ry}" x2="290" y2="${ry}" style="stroke:var(--gold)" stroke-width="1.2"/>`);
  let y = ry + 26;
  if (m.sub) { o.push(`<text x="240" y="${y}" text-anchor="middle" data-w="420" style="${S};fill:var(--mute);font-size:${cvFit(m.sub, 17, 416, 10)}px;font-style:italic">${cvEsc(m.sub)}</text>`); y += 26 }
  if (m.cat) o.push(`<text x="240" y="${y}" text-anchor="middle" data-w="420" style="${S};fill:var(--mute);font-size:${cvFit(m.cat, 14, 416, 9)}px">${cvEsc(m.cat)}</text>`);
  o.push(`<text x="240" y="447" text-anchor="middle" style="${S};fill:var(--mute);font-size:10.5px;letter-spacing:1.4px;opacity:.85">MEGHALAYA PHILHARMONIC SOCIETY</text></svg>`);
  return o.join('')
}
function cvFix(root) {
  for (const t of (root || document).querySelectorAll('svg.cover text[data-w]')) {
    t.removeAttribute('textLength'); const w = +t.dataset.w;
    try { if (t.getComputedTextLength() > w) { t.setAttribute('textLength', w); t.setAttribute('lengthAdjust', 'spacingAndGlyphs') } } catch (e) { }
  }
}
const comp = name => (I.composers || []).find(c => c.name === name) || { name, full: name };
/* ---------- notes (info.md) ---------- */
function md(src) {
  const out = []; let list = false, para = [];
  const inl = s => esc(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>');
  const flush = () => { if (para.length) out.push('<p>' + para.map(inl).join('<br>') + '</p>'); para = [] };
  for (const raw of String(src).replace(/\r/g, '').split('\n')) {
    const l = raw.trimEnd(); let m;
    if (!l.trim()) { flush(); if (list) { out.push('</ul>'); list = false } continue }
    if ((m = /^(#{1,3})\s+(.*)/.exec(l))) { flush(); if (list) { out.push('</ul>'); list = false } out.push(`<h${m[1].length + 1}>${inl(m[2])}</h${m[1].length + 1}>`); continue }
    if (/^(-{3,}|\*{3,})$/.test(l.trim())) { flush(); out.push('<hr>'); continue }
    if ((m = /^\s*[-*•]\s+(.*)/.exec(l))) { flush(); if (!list) { out.push('<ul>'); list = true } out.push('<li>' + inl(m[1]) + '</li>'); continue }
    para.push(l)
  }
  flush(); if (list) out.push('</ul>'); return out.join('')
}

/* ---------- credits (manifest.csv) ---------- */
function parseCsv(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = '' }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = '' } else if (c !== '\r') f += c
  }
  if (f || row.length) { row.push(f); rows.push(row) }
  return rows
}
async function loadCredits() {
  try {
    const r = await fetch(url('manifest.csv')); if (!r.ok) return;
    const [h, ...rows] = parseCsv(await r.text()); const k = n => h.indexOf(n);
    for (const x of rows) {
      const file = x[k('file')] || ''; const path = file.split('/').slice(0, -1).join('/'); if (!path) continue;
      const c = credits[path] ||= { by: new Set(), mutopia: false };
      if (x[k('typeset by')]) c.by.add(x[k('typeset by')]);
      if ((x[k('source')] || '').includes('Mutopia')) c.mutopia = true;
      if ((x[k('source')] || '').includes('hymnary.org')) c.hymnary = true;
    }
  } catch (e) { }
}
function creditLine(a) {
  const lic = [...new Set(a.tracks.map(t => t.lic))];
  const c = credits[a.path];
  if (lic.length === 1 && lic[0] === 'Permission') return `Sequenced by ${c && c.by.size ? [...c.by].join(', ') : 'its maker'}, shared here with permission.`;
  const by = c && c.by.size ? `, typeset by ${[...c.by].join(', ')}` : '';
  const lics = lic.map(l => LICURL[l] ? `<a href="${LICURL[l]}" rel="noopener">${esc(LIC[l] || l)}</a>` : esc(LIC[l] || l)).join(', ');
  if (a.score && c && c.hymnary) return `Scores from <a href="https://hymnary.org/" rel="noopener">Hymnary.org</a>, with sheet music. Licence: ${lics}.`;
  if (a.score) return `Scores with sheet music. Licence: ${lics}. The notes below name the sources.`;
  return `Scores from the Mutopia Project${esc(by)}. Licence: ${lics}.${c ? '' : ' The notes below name the typesetters.'}`
}

/* ---------- views: tree, home, composer, album and search, in the look of the TobisLibrary player ---------- */
const ERAS = [['Baroque', '1600–1750'], ['Classical', '1750–1820'], ['Romantic', '1820–1900'], ['20th century', 'after 1900'], ['Seasonal', 'Christmas and New Year']];
const ERA_NAME = { Seasonal: 'Seasonal collections' };
let BIO = {};                                   // short composer biographies (assets/composers.json)
const albumTime = a => a.tracks.reduce((s, t) => s + (t.ms || 0), 0) / 1000;
const pieces = n => n + (n === 1 ? ' piece' : ' pieces');
const portrait = c => c.portrait ? url(c.portrait) : '';
function coverImg(a) {             // the album's own cover picture, or the cover drawn the way the box draws it
  if (a.cover) return `<img src="${esc(url(I.base + a.path + '/cover.jpg'))}" alt="" loading="lazy" onerror="this.replaceWith(document.createRange().createContextualFragment(this.dataset.svg||''))" data-svg="${esc(albumCover(a))}">`;
  return albumCover(a);
}
function albumCover(a) {
  const c = comp(a.composer);
  return coverSvg({ full: c.full, years: c.years, title: a.album, sub: a.sub || a.genre, cat: a.cat, em: c.portrait ? '' : c.em || 'lyre', img: portrait(c) })
}
const eraOf = c => (ERAS.find(e => e[0] === c.era) || ['Other', ''])[0];
const go = hash => { if (location.hash === hash) route(); else location.hash = hash };
const onAlbum = a => decodeURIComponent(location.hash.slice(1)) === 'a/' + a.path;
const albumHash = a => '#a/' + encodeURIComponent(a.path);
const view = html => { const v = $('#view'); v.innerHTML = html; v.scrollTop = 0; requestAnimationFrame(() => cvFix(v)) };

// The tree: period › composer › kind of music › album
function drawTree() {
  const out = ['<ul>'];
  for (const [era, when] of ERAS) {
    const cs = I.composers.filter(c => c.era === era && I.albums.some(a => a.composer === c.name)); if (!cs.length) continue;
    const n = cs.reduce((s, c) => s + I.albums.filter(a => a.composer === c.name).length, 0);
    out.push(`<li><button class="l0" aria-expanded="false" data-tg><span class="tw" aria-hidden="true">▸</span><span>${esc(ERA_NAME[era] || era)}<small>${esc(when)} · ${cs.length} ${cs.length === 1 ? 'composer' : 'composers'}</small></span><span class="n">${n}</span></button><ul hidden>`);
    for (const c of cs) {
      const al = I.albums.map((a, i) => [a, i]).filter(([a]) => a.composer === c.name);
      out.push(`<li><button class="l1" aria-expanded="false" data-tg><span class="tw" aria-hidden="true">▸</span><span>${esc(c.full || c.name)}<small>${esc(c.years || '')}</small></span><span class="n">${al.length}</span></button><ul hidden>`);
      if (c.era !== 'Seasonal') out.push(`<li><button class="who" data-c="${esc(c.name)}"><span class="tw" aria-hidden="true"></span><span>About the composer</span></button></li>`);
      const genres = [...new Set(al.map(([a]) => a.genre))];
      const leaf = ([a, i]) => `<li><button class="alb" data-a="${i}"><span class="tw" aria-hidden="true"></span><span>${esc(a.album)}</span><span class="n">${a.tracks.length}</span></button></li>`;
      if (genres.length === 1) out.push(...al.map(leaf));
      else for (const g of genres) { const gl = al.filter(([a]) => a.genre === g); out.push(`<li><button class="l2" aria-expanded="false" data-tg><span class="tw" aria-hidden="true">▸</span><span>${esc(g)}</span><span class="n">${gl.length}</span></button><ul hidden>${gl.map(leaf).join('')}</ul></li>`) }
      out.push('</ul></li>');
    }
    out.push('</ul></li>');
  }
  out.push('</ul>'); $('#tree').innerHTML = out.join('');
}
function toggle(b, want) { const o = b.getAttribute('aria-expanded') === 'true'; if (want === o) return; b.setAttribute('aria-expanded', String(!o)); b.nextElementSibling.hidden = o }
function reveal(i) {
  document.querySelectorAll('#tree .alb.on').forEach(x => x.classList.remove('on'));
  const b = document.querySelector(`#tree .alb[data-a="${i}"]`); if (!b) return;
  for (let u = b.closest('ul'); u && u.id !== 'tree' && u.previousElementSibling; u = u.parentElement.closest('ul')) toggle(u.previousElementSibling, true);
  b.classList.add('on'); b.scrollIntoView({ block: 'nearest' });
}
const closeTree = () => { $('#tree').classList.remove('open'); $('#menu').setAttribute('aria-expanded', 'false') };
const tile = ([a, i]) => `<button data-a="${i}"><div class="cv">${coverImg(a)}</div><b>${esc(a.album)}</b><small>${esc(a.composer)} · ${pieces(a.tracks.length)}</small></button>`;

function home() {
  document.title = 'Online library · Meghalaya Philharmonic Society';
  const n = I.albums.reduce((s, a) => s + a.tracks.length, 0);
  const out = [`<div class="head"><h2>Online library</h2><p>${n} pieces in ${I.albums.length} albums</p></div>
   <p class="intro">Classical MIDI files for the Meghalaya Philharmonic Society Piano Player, free to play and download. Play them here on General MIDI instruments or a grand piano, on your own SoundFont, or on a digital piano or MIDI device. The same library plays on the Piano Player box.</p>`];
  for (const [era, when] of ERAS) {
    const cs = I.composers.filter(c => c.era === era && I.albums.some(a => a.composer === c.name)); if (!cs.length) continue;
    out.push(`<section class="era"><h2>${esc(ERA_NAME[era] || era)}<small>${esc(when)}</small></h2>`);
    for (const c of cs) {
      const al = I.albums.map((a, i) => [a, i]).filter(([a]) => a.composer === c.name);
      out.push(`<div class="comp"><div class="ch"><button data-c="${esc(c.name)}"><span class="pic" ${c.portrait ? `style="background-image:url('${esc(portrait(c))}')"` : ''}>${c.portrait ? '' : CV_EM[c.em] || CV_EM.lyre}</span><h3>${esc(c.full || c.name)}<small>${esc(c.years || '')} · ${al.length} ${al.length === 1 ? 'album' : 'albums'}</small></h3></button></div><div class="grid">${al.map(tile).join('')}</div></div>`);
    }
    out.push('</section>');
  }
  view(out.join(''));
  document.querySelectorAll('#tree .alb.on').forEach(x => x.classList.remove('on'));
}

function showComposer(name) {
  const c = comp(name), b = BIO[name], al = I.albums.map((a, i) => [a, i]).filter(([a]) => a.composer === name);
  if (!al.length) return home();
  document.title = `${c.full || name} · Online library`;
  const F = (k, v) => v && (Array.isArray(v) ? v.length : true) ? `<dt>${esc(k)}</dt><dd>${esc(Array.isArray(v) ? v.join(', ') : v)}</dd>` : '';
  const pic = c.portrait ? `<img src="${esc(portrait(c))}" alt="Portrait of ${esc(c.full || name)}">` : `<div class="em">${CV_EM[c.em] || CV_EM.lyre}</div>`;
  const facts = `<dl>${F('Period', c.era)}${F('Born', b && [b.b, b.bp].filter(Boolean).map(String))}${F('Died', b && [b.d, b.dp].filter(Boolean).map(String))}${F('Work', b && b.o)}${F('Posts', b && b.po)}${F('Worked for', b && b.em)}${F('Teachers', b && b.te)}${F('Students', b && b.st)}${F('In this library', pieces(al.reduce((s, [a]) => s + a.tracks.length, 0)))}</dl>`;
  const bio = b && b.t ? `<h3>Biography</h3>${b.t.map(p => `<p>${esc(p)}</p>`).join('')}` : '';
  const style = b && b.w ? `<h3>Playing style of the period</h3><p>${esc(b.w)}</p>` : '';
  const src = b && b.s ? `<h3>Sources</h3><ul>${b.s.map(([t, u]) => `<li><a href="${esc(u)}" rel="noopener">${esc(t)}</a></li>`).join('')}</ul>` : '';
  view(`<p class="crumb"><button data-home>Online library</button> › ${esc(c.era || '')}</p>
   <div class="about"><figure>${pic}${facts}</figure><div>
    <p class="crumb">About the composer</p><h2 style="font-size:29px">${esc(c.full || name)}</h2><p class="en">${esc(c.years || '')}${c.era ? ' · ' + esc(c.era) : ''}</p>
    ${bio}${style}<h3>Albums in this library</h3><div class="grid">${al.map(tile).join('')}</div>${src}</div></div>`);
}

function trackRow(a, i, t, k, withAlbum) {
  const playable = open(t), dir = I.base + a.path;
  return `<tr data-a="${i}" data-k="${k}"><td class="num">${k + 1}</td>
   <td class="t"><button data-play="${i}:${k}" ${playable ? '' : 'disabled title="Plays on the Piano Player box only"'}>${esc(t.t)}${withAlbum ? `<small>${esc(a.album)} · ${esc(comp(a.composer).full || a.composer)}</small>` : ''}</button></td>
   <td class="time">${t.x && playable ? `<button class="sheetb" data-sheet="${i}:${k}" aria-label="Play ${esc(t.t)} with its sheet music" title="Play with the sheet music">𝄞</button>` : ''}${fmt((t.ms || 0) / 1000)}</td><td class="lic">${esc(LIC[t.lic] || t.lic)}</td>
   <td>${playable ? `<button class="add" data-q="${i}:${k}" aria-label="Add ${esc(t.t)} to the queue" title="Add to the queue">＋</button>` : ''}</td>
   <td>${playable ? `<a class="dl" href="${esc(url(dir + '/' + t.f))}" download="${esc(t.f)}" aria-label="Download ${esc(t.t)}" title="Download the MIDI file">⤓</a>` : ''}</td></tr>`;
}
async function showAlbum(i) {
  const a = I.albums[i]; if (!a) return home();
  const c = comp(a.composer), dir = I.base + a.path, anyOpen = a.tracks.some(open);
  document.title = `${a.album} · Online library`;
  view(`<div class="album"><button class="cover" data-np="${i}" aria-label="Show the album on the full screen" title="Show on the full screen"><div class="cv">${coverImg(a)}</div></button><div>
   <p class="crumb"><button data-home>Online library</button> › ${esc(ERA_NAME[c.era] || c.era || '')} › <button data-c="${esc(a.composer)}">${esc(c.full || a.composer)}</button> › ${esc(a.genre)}</p>
   <h2>${esc(a.album)}</h2><p class="en">${esc(a.sub || a.genre)}${a.cat ? ' · ' + esc(a.cat) : ''}</p>
   <p class="meta">${esc(c.full || a.composer)}${c.years ? ' (' + esc(c.years) + ')' : ''} · ${pieces(a.tracks.length)} · ${fmt(albumTime(a))}</p>
   <p class="credit">${creditLine(a)}</p>
   <div class="act">${anyOpen ? `<button class="primary" data-playall="${i}">▶ Play album</button><button class="plain" data-shuffle="${i}">Shuffle</button><button class="plain" data-qall="${i}">Add to queue</button>` : '<span class="meta">These pieces play on the Piano Player box only.</span>'}
   <a class="plain" href="https://github.com/${REPO}/tree/library/${esc(dir.split('/').map(encodeURIComponent).join('/'))}" rel="noopener">Files on GitHub</a></div>
   <table class="tracks"><thead><tr><th class="num">#</th><th>Title</th><th class="time">Time</th><th class="lic">Licence</th><th></th><th></th></tr></thead>
   <tbody>${a.tracks.map((t, k) => trackRow(a, i, t, k)).join('')}</tbody></table>
   <div class="notes" id="notes"></div></div></div>`);
  reveal(i); markNow();
  if (a.info) { const t = await notesOf(a); if (t && onAlbum(a)) $('#notes').innerHTML = md(t.replace(/^\s*#\s+.*\n/, '')) }
}
const NOTES = new Map();
async function notesOf(a) {
  if (!a.info) return ''; if (NOTES.has(a.path)) return NOTES.get(a.path);
  try { const r = await fetch(url(I.base + a.path + '/info.md')); const t = r.ok ? await r.text() : ''; NOTES.set(a.path, t); return t } catch (e) { return '' }
}

// Search: whole numbers match whole numbers; accents and case do not matter
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
function showSearch(q) {
  const w = norm(q).split(' ').filter(Boolean); if (!w.length) return home();
  const hit = (s, x) => /^\d+$/.test(x) ? new RegExp('(^| )' + x + '(?!\\d)').test(s) : s.includes(x);
  const albums = [], tracks = [];
  I.albums.forEach((a, i) => {
    const c = comp(a.composer), as = norm([a.album, a.composer, c.full, a.genre, a.sub, a.cat, c.era].join(' '));
    if (w.every(x => hit(as, x))) albums.push([a, i]);
    a.tracks.forEach((t, k) => { if (w.every(x => hit(norm(t.t) + ' ' + as, x)) && w.some(x => hit(norm(t.t), x))) tracks.push([a, i, t, k]) });
  });
  document.title = `${q} · Online library`;
  view(`<div class="head"><h2>Search: ${esc(q)}</h2><p>${albums.length} ${albums.length === 1 ? 'album' : 'albums'}, ${pieces(tracks.length)}</p></div>
   ${albums.length ? `<div class="grid">${albums.slice(0, 60).map(tile).join('')}</div>` : ''}
   ${tracks.length ? `<table class="tracks"><thead><tr><th class="num">#</th><th>Piece</th><th class="time">Time</th><th class="lic">Licence</th><th></th><th></th></tr></thead><tbody>${tracks.slice(0, 200).map(([a, i, t, k]) => trackRow(a, i, t, k, true)).join('')}</tbody></table>` : ''}
   ${albums.length || tracks.length ? '' : '<p class="empty">Nothing matches that search.</p>'}`);
  markNow();
}
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith('a/')) { const i = I.albums.findIndex(a => a.path === h.slice(2)); if (i >= 0) return showAlbum(i) }
  if (h.startsWith('c/')) return showComposer(h.slice(2));
  if (h.startsWith('q=')) { $('#q').value = h.slice(2); return showSearch(h.slice(2)) }
  if (!h.startsWith('room/') || !$('#view').querySelector('.head,.album,.about')) home();
}

/* ---------- now playing, queue, tracks and piano roll ---------- */
function nowShow() {
  const it = P.queue[P.qi]; const a = it && I.albums[it.a], t = a && a.tracks[it.k];
  const ri = !t && hooks.info();   // tuned in to a room that plays its keyboard or a box piece
  if (ri) { $('#nowTitle').textContent = ri.title; $('#nowSub').textContent = ri.sub; $('#nowOpen').innerHTML = `<div class="cv" style="width:100%;height:100%">${ri.cover}</div>`; if ($('#np').open) npFill(); return }
  $('#nowTitle').textContent = t ? t.t : 'Nothing playing';
  $('#nowSub').textContent = a ? `${a.album} · ${comp(a.composer).full || a.composer}` : 'Choose a piece from the library';
  $('#nowOpen').innerHTML = a ? `<div class="cv" style="width:100%;height:100%">${coverImg(a)}</div>` : '';
  if ($('#np').open) npFill();
  sheetButtons();
}
// Sheet music: a Score tab in the panel and a Sheet music button on the full screen, for pieces that have one.
function sheetButtons() {
  const on = !!Score.current();
  document.querySelectorAll('[data-tab="score"]').forEach(b => { b.hidden = !on });
  $('#npSheetB').hidden = !on;
  if (!on) { if (tab === 'score') showTab('score'); if ($('#np').classList.contains('sheet')) npSheet(false) }
  else { if (tab === 'score') Score.show($('#dScore')); if ($('#np').classList.contains('sheet')) Score.show($('#npScore'), true) }
}
function npSheet(want) {
  const np = $('#np'), on = want ?? !np.classList.contains('sheet');
  np.classList.toggle('sheet', on); $('#npSheetB').setAttribute('aria-pressed', String(on)); $('#npScore').hidden = !on;
  if (on) Score.show($('#npScore'), true);
}
function seekTo(sec) {
  if (!P.song || hooks.manual('seek')) return;
  sec = Math.max(0, Math.min(P.song.dur, sec));
  if (P.playing) startAt(sec); else { P.pos = sec; showTime(sec); hooks.change('seek') }
}
function npFill() {
  const it = P.queue[P.qi]; const a = it && I.albums[it.a], t = a && a.tracks[it.k];
  const ri = !t && hooks.info();
  if (ri) { $('#npCover').innerHTML = ri.cover; $('#npTitle').textContent = ri.title; $('#npSub').textContent = ri.sub; $('#npInfo').hidden = true; requestAnimationFrame(() => cvFix($('#np'))); return }
  $('#npCover').innerHTML = a ? coverImg(a) : ''; $('#npTitle').textContent = t ? t.t : 'Nothing playing';
  $('#npSub').textContent = a ? `${a.album} · ${comp(a.composer).full || a.composer}` : '';
  $('#npInfo').hidden = true; requestAnimationFrame(() => cvFix($('#np')));
}
async function npNotes() {
  const box = $('#npInfo'); if (!box.hidden) { box.hidden = true; return }
  const it = P.queue[P.qi], a = it && I.albums[it.a]; if (!a) return;
  box.innerHTML = '<p>Loading the notes…</p>'; box.hidden = false; box.focus();
  const t = await notesOf(a); box.innerHTML = t ? md(t) : '<p>This album has no notes.</p>';
}
let tab = '';
function showTab(t) {
  tab = tab === t ? '' : t; $('#drawer').hidden = !tab;
  document.querySelectorAll('[data-tab]').forEach(b => { if (b.getAttribute('role') === 'tab') b.setAttribute('aria-selected', String(b.dataset.tab === tab)); else b.setAttribute('aria-pressed', String(b.dataset.tab === tab)) });
  $('#dQueue').hidden = tab !== 'queue'; $('#dTracks').hidden = tab !== 'tracks'; $('#dRoll').hidden = tab !== 'roll'; $('#dScore').hidden = tab !== 'score';
  if (tab === 'queue') drawQueue(); if (tab === 'tracks') drawTracks(); if (tab === 'roll') rollLoop(); if (tab === 'score') Score.show($('#dScore'));
}
function drawQueue() {
  $('#qCount').textContent = P.queue.length;
  if (tab !== 'queue') return;
  $('#dQueue').innerHTML = `<div class="qtools"><span class="meta">${pieces(P.queue.length)} · ${fmt(P.queue.reduce((s, x) => s + (x.t.ms || 0), 0) / 1000)}</span>${P.queue.length ? '<button class="chip" data-qclear>Clear the queue</button>' : ''}</div>` +
    (P.queue.length ? P.queue.map((x, n) => { const a = I.albums[x.a]; return `<div class="qrow${n === P.qi ? ' on' : ''}"><span class="n">${n === P.qi && P.playing ? '▶' : n + 1}</span><button class="go" data-qi="${n}">${esc(x.t.t)}<small>${esc(a.album)} · ${esc(a.composer)}</small></button><span class="meta">${fmt((x.t.ms || 0) / 1000)}</span><button class="x" data-qx="${n}" aria-label="Remove from the queue">✕</button></div>` }).join('')
      : '<p class="meta">The queue is empty. Play an album or press ＋ beside a piece.</p>');
}
const audible = ch => P.solo.size ? P.solo.has(ch) : !P.muted.has(ch);
function drawTracks() {
  if (tab !== 'tracks') return;
  const s = P.song; if (!s) { $('#dTracks').innerHTML = '<p class="meta">Play a piece to see its parts.</p>'; return }
  const chans = [...new Set(s.notes.map(n => n.ch))].sort((x, y) => x - y);
  $('#dTracks').innerHTML = '<p class="meta" style="margin-bottom:6px">Mute a part to play it yourself, or play one part alone.</p>' + chans.map(ch => {
    const ns = s.notes.filter(n => n.ch === ch), pr = ns[0].prog, name = ch === 9 ? 'Drums' : (GM[pr] || '').replace(/_/g, ' ');
    const lo = Math.min(...ns.map(n => n.n)), hi = Math.max(...ns.map(n => n.n));
    return `<div class="trow"><span class="n">${ch + 1}</span><span>${esc(name.charAt(0).toUpperCase() + name.slice(1))}<small>${ns.length} notes · ${noteName(lo)}–${noteName(hi)}</small></span><button class="chip" data-tmute="${ch}" aria-pressed="${P.muted.has(ch)}">Mute</button><button class="chip" data-tsolo="${ch}" aria-pressed="${P.solo.has(ch)}">Solo</button></div>`
  }).join('');
}
const NN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const noteName = n => NN[n % 12] + (Math.floor(n / 12) - 1);
const COLS = ['#c9a34a', '#b5485a', '#5f8fbf', '#6ea76a', '#a678c4', '#d0844a', '#4aa8a0', '#c46a9a'];
let rollRaf = 0;
function rollLoop() { cancelAnimationFrame(rollRaf); const f = () => { if (tab !== 'roll') return; drawRoll($('#roll'), $('#keysC')); rollRaf = requestAnimationFrame(f) }; f() }
// The full screen has its own piano roll, under the cover; it runs while the full screen is open.
let npRaf = 0;
function npRollLoop() { cancelAnimationFrame(npRaf); const f = () => { if (!$('#np').open) return; const w = $('#npRoll'), show = !!(P.song || hooks.live()); if (w.hidden === show) w.hidden = !show; if (show) drawRoll($('#npRollC'), $('#npKeysC')); npRaf = requestAnimationFrame(f) }; f() }
// Where a key sits on the 88-key keyboard, as a share of its width: [left, width].
function keySpan(n) {
  const isB = m => [1, 3, 6, 8, 10].includes(m % 12); let wi = 0; for (let m = 21; m < n; m++) if (!isB(m)) wi++;
  const ww = 1 / 52; return isB(n) ? [(wi - 1) * ww + ww * .65, ww * .7] : [wi * ww, ww];
}
function drawLiveRoll(cv, kc, g, cs, W, H, lv) {
  const span = 4, now = performance.now() / 1000, y = t => H - (now - t) / span * H, lit = new Map();
  g.fillStyle = cs.getPropertyValue('--line');
  for (let n = 24; n <= 108; n += 12) { const [l] = keySpan(n); g.fillRect(l * W, 0, 1, H) }   // a faint line at each C
  for (const b of lv.trail) {
    const y0 = y(b.t1 == null ? now : b.t1); if (y0 < 0) continue;
    const y1 = Math.min(H, y(b.t0)), [l, w] = keySpan(b.n + KEY());
    g.globalAlpha = .9; g.fillStyle = b.c; g.fillRect(l * W + 1, y0, Math.max(2, w * W - 2), Math.max(2, y1 - y0));
  }
  g.globalAlpha = 1;
  for (const [n, c] of lv.lit) lit.set(n + KEY(), c);
  const d = devicePixelRatio || 1, k = kc.getContext('2d'), KW = kc.clientWidth, KH = kc.clientHeight; k.setTransform(d, 0, 0, d, 0, 0); k.clearRect(0, 0, KW, KH);
  const white = []; for (let n = 21; n <= 108; n++) if (![1, 3, 6, 8, 10].includes(n % 12)) white.push(n);
  const ww = KW / white.length;
  white.forEach((n, i) => { k.fillStyle = lit.get(n) || '#fbf6ea'; k.fillRect(i * ww, 0, ww - 1, KH) });
  white.forEach((n, i) => { const b = n + 1; if (b <= 108 && [1, 3, 6, 8, 10].includes(b % 12)) { k.fillStyle = lit.get(b) || '#241014'; k.fillRect(i * ww + ww * .65, 0, ww * .7, KH * .6) } });
}
function drawRoll(cv, kc) {
  const d = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
  if (cv.width !== W * d || cv.height !== H * d) { cv.width = W * d; cv.height = H * d }
  if (kc.width !== kc.clientWidth * d || kc.height !== kc.clientHeight * d) { kc.width = kc.clientWidth * d; kc.height = kc.clientHeight * d }
  const g = cv.getContext('2d'), cs = getComputedStyle(document.documentElement);
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
  // A piece shows what is coming on the right of the line; live keys have no future, so the line sits at the right
  // edge and the whole roll shows what was just played.
  const s = P.song, cur = songNow(), lv = hooks.live(), back = s ? 1.5 : 7, ahead = s ? 6 : .25;
  // Only live keys: notes rise from the keyboard, each bar straight above its own key, so the roll lines up with
  // the keys being played and uses the whole width.
  if (!s && lv) return drawLiveRoll(cv, kc, g, cs, W, H, lv);
  const full = lv && lv.trail.length;   // keys played live: the whole keyboard, so none falls outside a piece's range
  const lo = s && !full ? Math.max(21, Math.min(...s.notes.map(n => n.n)) - 2) : lv ? 21 : 48, hi = s && !full ? Math.min(108, Math.max(...s.notes.map(n => n.n)) + 2) : lv ? 108 : 84;
  const rows = hi - lo + 1, rh = H / rows, x = t => (t - cur + back) / (back + ahead) * W;
  // Nothing to show yet (waiting for a room's host, or nothing playing): an empty roll, with no guide lines or play line.
  const empty = !s && !lv;
  g.fillStyle = cs.getPropertyValue('--line'); if (!empty) for (let n = lo; n <= hi; n++) if (n % 12 === 0) g.fillRect(0, H - (n - lo + 1) * rh, W, 1);
  const on = new Set();
  if (s) for (const n of s.notes) {
    if (n.t > cur + ahead) break; if (n.t + n.d < cur - back) continue;
    const x0 = x(n.t), x1 = x(n.t + n.d), y = H - (n.n - lo + 1) * rh;
    const a = n.t <= cur && cur < n.t + n.d; if (a && audible(n.ch)) on.add(n.n + KEY());
    g.globalAlpha = audible(n.ch) ? (a ? 1 : .75) : .2; g.fillStyle = COLS[n.ch % COLS.length]; g.fillRect(x0, y, Math.max(2, x1 - x0 - 1), Math.max(2, rh - 1));
  }
  // keys played live in the room: drawn as they sound, moving left from the line
  const lit = new Map();
  if (lv) {
    const now = performance.now() / 1000, xw = t => (t - now + back) / (back + ahead) * W;
    for (const b of lv.trail) {
      const x1 = xw(b.t1 == null ? now : b.t1); if (x1 < 0) continue;
      const x0 = Math.max(0, xw(b.t0)), n = b.n; if (n < lo || n > hi) continue;
      g.globalAlpha = .9; g.fillStyle = b.c; g.fillRect(x0, H - (n - lo + 1) * rh, Math.max(2, x1 - x0), Math.max(2, rh - 1));
    }
    for (const [n, c] of lv.lit) lit.set(n + KEY(), c);
  }
  g.globalAlpha = 1; g.fillStyle = cs.getPropertyValue('--link'); if (!empty) g.fillRect(x(cur), 0, 2, H);
  // the keyboard: lit keys are sounding now
  const k = kc.getContext('2d'), KW = kc.clientWidth, KH = kc.clientHeight; k.setTransform(d, 0, 0, d, 0, 0); k.clearRect(0, 0, KW, KH);
  const white = []; for (let n = 21; n <= 108; n++) if (![1, 3, 6, 8, 10].includes(n % 12)) white.push(n);
  const ww = KW / white.length, gold = cs.getPropertyValue('--gold');
  white.forEach((n, i) => { k.fillStyle = lit.get(n) || (on.has(n) ? gold : '#fbf6ea'); k.fillRect(i * ww, 0, ww - 1, KH) });
  white.forEach((n, i) => { const b = n + 1; if (b <= 108 && [1, 3, 6, 8, 10].includes(b % 12)) { k.fillStyle = lit.get(b) || (on.has(b) ? gold : '#241014'); k.fillRect(i * ww + ww * .65, 0, ww * .7, KH * .6) } });
}

/* ---------- player ---------- */
const GM = 'acoustic_grand_piano bright_acoustic_piano electric_grand_piano honkytonk_piano electric_piano_1 electric_piano_2 harpsichord clavinet celesta glockenspiel music_box vibraphone marimba xylophone tubular_bells dulcimer drawbar_organ percussive_organ rock_organ church_organ reed_organ accordion harmonica tango_accordion acoustic_guitar_nylon acoustic_guitar_steel electric_guitar_jazz electric_guitar_clean electric_guitar_muted overdriven_guitar distortion_guitar guitar_harmonics acoustic_bass electric_bass_finger electric_bass_pick fretless_bass slap_bass_1 slap_bass_2 synth_bass_1 synth_bass_2 violin viola cello contrabass tremolo_strings pizzicato_strings orchestral_harp timpani string_ensemble_1 string_ensemble_2 synth_strings_1 synth_strings_2 choir_aahs voice_oohs synth_choir orchestra_hit trumpet trombone tuba muted_trumpet french_horn brass_section synth_brass_1 synth_brass_2 soprano_sax alto_sax tenor_sax baritone_sax oboe english_horn bassoon clarinet piccolo flute recorder pan_flute blown_bottle shakuhachi whistle ocarina lead_1_square lead_2_sawtooth lead_3_calliope lead_4_chiff lead_5_charang lead_6_voice lead_7_fifths lead_8_bass__lead pad_1_new_age pad_2_warm pad_3_polysynth pad_4_choir pad_5_bowed pad_6_metallic pad_7_halo pad_8_sweep fx_1_rain fx_2_soundtrack fx_3_crystal fx_4_atmosphere fx_5_brightness fx_6_goblins fx_7_echoes fx_8_scifi sitar banjo shamisen koto kalimba bagpipe fiddle shanai tinkle_bell agogo steel_drums woodblock taiko_drum melodic_tom synth_drum reverse_cymbal guitar_fret_noise breath_noise seashore bird_tweet telephone_ring helicopter applause gunshot'.split(' ');

const P = {
  queue: [], qi: -1, song: null, playing: false, pos: 0,   // pos: song seconds when paused
  pos0: 0, wall0: 0, speed: 1, key: 0, hkey: 0, lock: -1, vol: .8, ni: 0, ri: 0, timer: null, loadId: 0,
  out: 'gm', muted: new Set(), solo: new Set(), shuffle: false, repeat: 'off', ctx: null, gain: null, smplr: null, piano: null, gm: new Map(), sf2: null, midi: null, midiOut: null,
};
// The live room (room.js) listens to the player through these hooks.
// The live room fills these: what to show when the room plays something that isn't a library piece,
// and the keys being played live (lit on the full-screen keyboard and drawn on its piano roll).
const hooks = { change() { }, manual() { }, ended() { }, info() { return null }, live() { return null } };
// While tuned in to a room, the host's key change and instrument lock apply on top of your own key.
const KEY = () => P.key + (P.follow ? P.hkey : 0);
const LOCK = () => P.follow && P.lock >= 0 ? P.lock : -1;
const progsNow = () => LOCK() >= 0 ? [LOCK()] : P.song.progs;
async function hostSound(ky, lk) {
  ky = Math.max(-12, Math.min(12, ky | 0)); lk = lk >= 0 && lk <= 127 ? lk | 0 : -1;
  if (ky === P.hkey && lk === P.lock) return;
  const lockCh = lk !== P.lock; P.hkey = ky; P.lock = lk;
  if (!P.follow || !P.playing || !P.song) return;
  if (lockCh && !(await readySound())) return;
  if (P.playing) startAt(songNow());
}
const store = () => { try { return 'caches' in window ? new P.smplr.CacheStorage() : undefined } catch (e) { return undefined } };
const say = t => { $('#status').textContent = t || '' };
// Any tap or key on the page lets paused sound start (browsers allow sound only after one).
for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, () => { if (P.ctx && P.ctx.state !== 'running') P.ctx.resume().catch(() => { }) }, true);

// One piece, ready to schedule: notes (for the in-browser sounds) and raw MIDI messages.
function prepare(midi) {
  const notes = [], raw = [];
  for (const tr of midi.tracks) {
    const ch = tr.channel ?? 0, prog = tr.instrument ? tr.instrument.number : 0;
    raw.push({ t: 0, pc: true, d: [0xC0 | ch, prog & 127] });
    for (const [num, list] of Object.entries(tr.controlChanges || {})) for (const c of list) raw.push({ t: c.time, cc: true, d: [0xB0 | ch, +num & 127, Math.round(c.value * 127)] });
    // Pedal-down spans on this channel, to hold notes in the browser sounds.
    const ped = []; let down = null;
    for (const c of (tr.controlChanges || {})[64] || []) { if (c.value >= .5 && down === null) down = c.time; else if (c.value < .5 && down !== null) { ped.push([down, c.time]); down = null } }
    if (down !== null) ped.push([down, Infinity]);
    for (const n of tr.notes) {
      let end = n.time + n.duration; for (const [a, b] of ped) if (end >= a && end < b) { end = Math.min(b, end + 8); break }
      const o = { t: n.time, d: Math.max(.03, end - n.time), n: n.midi, v: Math.max(1, Math.round(n.velocity * 127)), ch, prog };
      notes.push(o);
      raw.push({ t: n.time, on: o }, { t: n.time + n.duration, off: o });
    }
  }
  notes.sort((a, b) => a.t - b.t);
  raw.sort((a, b) => a.t - b.t || (a.off ? -1 : 0) - (b.off ? -1 : 0));
  const dur = Math.max(midi.duration || 0, ...notes.map(n => n.t + n.d).slice(-200), 0);
  return { notes, raw, dur, progs: [...new Set(notes.filter(n => n.ch !== 9).map(n => n.prog))] };
}

async function audio() {
  if (!P.ctx) { P.ctx = new AudioContext(); P.gain = P.ctx.createGain(); P.gain.connect(P.ctx.destination); P.gain.gain.value = P.vol }
  // Before the first tap a browser keeps the sound paused, and resume() can wait for ever. Don't wait on it:
  // the sounds still load, and the tap below starts them.
  if (P.ctx.state !== 'running') await Promise.race([P.ctx.resume().catch(() => { }), new Promise(r => setTimeout(r, 400))]);
  if (!P.smplr) { say('Loading the sound engine…'); P.smplr = await import(SMPLR) }
  return P.ctx
}
const progress = what => p => say(`Loading ${what}… ${p && p.total ? Math.round(100 * p.loaded / p.total) + '%' : ''}`);
async function readySound() {
  if (P.out.startsWith('midi:')) return true;
  await audio(); const S = P.smplr;
  if (P.out === 'piano') {
    if (!P.piano) { P.piano = S.SplendidGrandPiano(P.ctx, { destination: P.gain, storage: store(), onLoadProgress: progress('the grand piano') }); }
    await P.piano.load;
  } else if (P.out === 'gm') {
    for (const pr of progsNow()) if (!P.gm.has(pr)) {
      const inst = S.Soundfont(P.ctx, { instrument: GM[pr] || GM[0], kit: 'FluidR3_GM', destination: P.gain, storage: store(), onLoadProgress: progress(GM[pr].replace(/_/g, ' ')) });
      P.gm.set(pr, inst);
    }
    await Promise.all(progsNow().map(pr => P.gm.get(pr).load));
  } else if (P.out === 'sf2') {
    if (!P.sf2) { say('Choose a SoundFont (.sf2) file in Sound.'); return false }
  }
  say(''); return true
}
const instFor = n => P.out === 'piano' ? P.piano : P.out === 'sf2' ? P.sf2 : P.gm.get(LOCK() >= 0 ? LOCK() : n.prog);

function songNow() {
  if (!P.playing) return P.pos;
  const now = P.out.startsWith('midi:') ? performance.now() / 1000 : P.ctx.currentTime;
  return P.pos0 + (now - P.wall0) * P.speed
}
function silence() {
  if (P.midiOut) {
    try { P.midiOut.clear && P.midiOut.clear() } catch (e) { }
    for (let c = 0; c < 16; c++) P.midiOut.send([0xB0 | c, 64, 0]), P.midiOut.send([0xB0 | c, 123, 0]), P.midiOut.send([0xB0 | c, 120, 0]);
  }
  for (const i of [P.piano, P.sf2, ...P.gm.values()]) try { i && i.stop() } catch (e) { }
}
function tick() {
  const s = P.song; if (!s || !P.playing) return;
  const ahead = .35, cur = songNow(), until = cur + ahead * P.speed;
  if (P.out.startsWith('midi:')) {
    const o = P.midiOut, nowMs = performance.now();
    while (P.ri < s.raw.length && s.raw[P.ri].t < until) {
      const e = s.raw[P.ri++], at = Math.max(nowMs, (P.wall0 + (e.t - P.pos0) / P.speed) * 1000);
      if (e.on) { if (!audible(e.on.ch)) continue; const n = Math.min(127, Math.max(0, e.on.n + KEY())); e.on.sent = n; o.send([0x90 | e.on.ch, n, Math.max(1, Math.round(e.on.v * P.vol))], at) }
      else if (e.off) o.send([0x80 | e.off.ch, e.off.sent ?? Math.min(127, Math.max(0, e.off.n + KEY())), 0], at);
      else if (e.t >= P.pos0) o.send(e.pc && LOCK() >= 0 && (e.d[0] & 15) !== 9 ? [e.d[0], LOCK()] : e.d, at);
    }
  } else {
    const now = P.ctx.currentTime;
    while (P.ni < s.notes.length && s.notes[P.ni].t < until) {
      const n = s.notes[P.ni++]; if (n.ch === 9 && P.out !== 'sf2' || !audible(n.ch)) continue;
      const inst = instFor(n); if (!inst) continue;
      const when = P.wall0 + (n.t - P.pos0) / P.speed; if (when < now - .08) continue;
      inst.start({ note: Math.min(127, Math.max(0, n.n + KEY())), velocity: n.v, time: Math.max(now, when), duration: n.d / P.speed });
    }
  }
  showTime(cur);
  if (cur > s.dur + .8) { if (P.follow) { P.playing = false; P.pos = s.dur; setPP(); hooks.ended(); return } next(true); return }
  P.timer = setTimeout(tick, 60);
}
// Move the playing piece a little earlier or later without stopping it: notes already sounding carry on, and only
// the notes still to come shift. Used to keep a listener in step with the host.
function nudge(sec) { if (P.song && P.playing) P.wall0 -= sec / P.speed }
function startAt(pos) {
  const s = P.song; clearTimeout(P.timer); silence();
  P.pos0 = pos; P.wall0 = P.out.startsWith('midi:') ? performance.now() / 1000 + .05 : P.ctx.currentTime + .05;
  P.ni = s.notes.findIndex(n => n.t >= pos); if (P.ni < 0) P.ni = s.notes.length;
  P.ri = 0;
  if (P.out.startsWith('midi:')) {
    // Bring the device to the state the piece has at this point: instruments and controllers.
    const last = new Map();
    while (P.ri < s.raw.length && s.raw[P.ri].t < pos) { const e = s.raw[P.ri++]; if (e.pc || e.cc) last.set(e.d[0] + ':' + (e.pc ? 'p' : e.d[1]), e.d) }
    for (const d of last.values()) P.midiOut.send(d[0] >> 4 === 0xC && LOCK() >= 0 && (d[0] & 15) !== 9 ? [d[0], LOCK()] : d);
  }
  P.playing = true; setPP(); tick(); hooks.change('start');
}
async function playItem(qi, pos = 0) {
  const it = P.queue[qi]; if (!it) return stop();
  const id = ++P.loadId; P.qi = qi; P.playing = false; clearTimeout(P.timer); silence(); setPP();
  const a = I.albums[it.a], t = a.tracks[it.k];
  nowShow(); markNow(); drawQueue(); say('Loading the piece…');
  try {
    if (!P.out.startsWith('midi:')) await audio();
    const r = await fetch(url(I.base + a.path + '/' + t.f)); if (!r.ok) throw Error('HTTP ' + r.status);
    const song = prepare(new Midi(await r.arrayBuffer())); if (id !== P.loadId) return;
    P.song = song; $('#tDur').textContent = fmt(song.dur / P.speed); drawTracks();
    if (!(await readySound()) || id !== P.loadId) return;
    say(''); startAt(typeof pos === 'function' ? pos() : pos); media(a, t);
  } catch (e) { if (id === P.loadId) say('Could not play this piece: ' + e.message) }
}
// A whole MIDI file a room host sent (a picked file on the Piano Player box, 2.3.61): played like a library
// piece, with the room saying what it is.
async function playBytes(buf, pos = 0) {
  const id = ++P.loadId; P.queue = []; P.qi = -1; P.playing = false; clearTimeout(P.timer); silence(); setPP();
  try {
    if (!P.out.startsWith('midi:')) await audio();
    const song = prepare(new Midi(buf)); if (id !== P.loadId) return;
    P.song = song; $('#tDur').textContent = fmt(song.dur / P.speed); drawTracks();
    if (!(await readySound()) || id !== P.loadId) return;
    say(''); startAt(typeof pos === 'function' ? pos() : pos); nowShow(); return true;
  } catch (e) { if (id === P.loadId) say('Could not play this piece: ' + (e && e.message || e)); return false }
}
function pause() { if (!P.playing) return; P.pos = songNow(); P.playing = false; clearTimeout(P.timer); silence(); setPP(); hooks.change('pause') }
async function resume() {
  if (!P.song) { if (P.queue.length) playItem(Math.max(0, P.qi)); return }
  if (!P.out.startsWith('midi:')) await audio();
  if (!(await readySound())) return; startAt(P.pos)
}
function stop() { P.loadId++; P.playing = false; P.pos = 0; clearTimeout(P.timer); silence(); setPP(); showTime(0); hooks.change('stop') }
function next(auto) {
  if (auto && P.repeat === 'one') return playItem(P.qi);
  if (P.qi + 1 < P.queue.length) playItem(P.qi + 1); else if (P.repeat === 'all' && P.queue.length) playItem(0); else if (auto) { stop(); P.song = null; markNow(); drawQueue() }
}
function prev() { if (songNow() > 3 || P.qi <= 0) { if (P.song) P.playing ? startAt(0) : (P.pos = 0, showTime(0)) } else playItem(P.qi - 1) }
function playAlbum(i, k, shuffle) {
  const a = I.albums[i]; let q = a.tracks.map((t, kk) => ({ a: i, k: kk, t })).filter(x => open(x.t));
  let start = Math.max(0, q.findIndex(x => x.k === k));
  if (shuffle) { for (let j = q.length - 1; j > 0; j--) { const r = Math.floor(Math.random() * (j + 1));[q[j], q[r]] = [q[r], q[j]] } start = 0 }
  if (P.shuffle && !shuffle) { const cur = q.splice(start, 1)[0]; for (let j = q.length - 1; j > 0; j--) { const r = Math.floor(Math.random() * (j + 1));[q[j], q[r]] = [q[r], q[j]] } q.unshift(cur); start = 0 }
  P.queue = q; P.pos = 0; playItem(start);
}
function setPP() { for (const b of [$('#pp'), $('#npPP')]) { b.textContent = P.playing ? '⏸\uFE0E' : '▶\uFE0E'; b.setAttribute('aria-label', P.playing ? 'Pause' : 'Play') } if (tab === 'queue') drawQueue() }
function showTime(cur) {
  const d = P.song ? P.song.dur : 0;
  $('#tNow').textContent = fmt(cur / P.speed); $('#tDur').textContent = fmt(d / P.speed);
  if (!seeking) $('#seek').value = d ? Math.round(Math.min(1, cur / d) * 1000) : 0;
}
function markNow() {
  const it = P.queue[P.qi];
  document.querySelectorAll('.tracks tr.on').forEach(r => r.classList.remove('on'));
  if (!it || !P.song && !P.playing) return;
  const r = document.querySelector(`.tracks tr[data-a="${it.a}"][data-k="${it.k}"]`); if (r) r.classList.add('on');
}
function media(a, t) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: t.t, artist: comp(a.composer).full || a.composer, album: a.album });
  navigator.mediaSession.setActionHandler('play', resume); navigator.mediaSession.setActionHandler('pause', pause);
  navigator.mediaSession.setActionHandler('nexttrack', () => next()); navigator.mediaSession.setActionHandler('previoustrack', prev);
}

/* ---------- sound outputs ---------- */
function fillOutputs() {
  const s = $('#out'), cur = P.out;
  const outs = P.midi ? [...P.midi.outputs.values()] : [];
  s.innerHTML = `<optgroup label="In this browser"><option value="gm">General MIDI instruments</option><option value="piano">Grand piano (piano only)</option><option value="sf2">My SoundFont (.sf2)…</option></optgroup>` +
    `<optgroup label="MIDI devices">${outs.map(o => `<option value="midi:${esc(o.id)}">${esc(o.name || 'MIDI output')}</option>`).join('')}<option value="scan">${P.midi ? (outs.length ? 'Look again for devices' : 'No devices found. Look again') : 'Find MIDI devices…'}</option></optgroup>`;
  s.value = [...s.options].some(o => o.value === cur) ? cur : 'gm';
}
async function findMidi() {
  if (!navigator.requestMIDIAccess) { say('This browser has no MIDI device access. Chrome, Edge, Opera and Firefox on a computer, and Chrome on Android, have it; Safari, iPhone and iPad do not.'); return }
  try {
    P.midi = await navigator.requestMIDIAccess({ sysex: false });
    P.midi.onstatechange = () => { fillOutputs(); if (P.out.startsWith('midi:') && !P.midi.outputs.get(P.out.slice(5))) { pause(); say('The MIDI device was disconnected.') } };
    const n = P.midi.outputs.size;
    say(n ? `Found ${n} MIDI ${n === 1 ? 'device' : 'devices'}. Network MIDI (RTP-MIDI) sessions show here once your computer has joined them.` : 'No MIDI devices yet. Plug one in, or join a network MIDI (RTP-MIDI) session on your computer, then look again.');
  } catch (e) { say('MIDI access was not allowed, so only the sounds in this browser can play.') }
  fillOutputs();
}
async function setOutput(v) {
  // Looking for devices or picking a file does not stop what is playing.
  if (v === 'scan') { $('#out').value = P.out; say('Looking for MIDI devices… allow MIDI access if the browser asks.'); await findMidi(); $('#out').value = P.out; return }
  if (v === 'sf2' && !P.sf2) { $('#out').value = P.out; $('#sfFile').click(); return }
  const was = P.playing, pos = songNow(); pause(); P.pos = pos;
  P.midiOut = v.startsWith('midi:') ? P.midi.outputs.get(v.slice(5)) : null;
  if (P.midiOut && P.midiOut.open) try { await P.midiOut.open() } catch (e) { }
  P.out = v; $('#sfWrap').hidden = v !== 'sf2';
  try { localStorage.setItem('ppOut', v) } catch (e) { }
  if (was && P.song) resume();
}
async function loadSf2(file) {
  try {
    await audio(); say('Reading the SoundFont…');
    const m = await import(SF2LIB), SoundFont2 = m.SoundFont2 || (m.default && m.default.SoundFont2);
    const sf = P.smplr.Soundfont2(P.ctx, { url: URL.createObjectURL(file), createSoundfont: d => new SoundFont2(d), destination: P.gain });
    await sf.load;
    const names = sf.instrumentNames || []; if (!names.length) throw Error('no instruments in it');
    const pick = names.find(n => /grand|piano/i.test(n)) || names[0];
    await sf.loadInstrument(pick);
    P.sf2 = sf;
    $('#sfInst').innerHTML = names.map(n => `<option${n === pick ? ' selected' : ''}>${esc(n)}</option>`).join('');
    say(`${file.name}: ${names.length} instruments.`);
    $('#out').value = 'sf2'; await setOutput('sf2');
  } catch (e) { say('That SoundFont could not be read: ' + e.message) }
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || t.disabled || t.closest('#roomBar,#roomDlg')) return; const d = t.dataset;
  if (d.tg !== undefined) { toggle(t); return }
  if (d.a !== undefined && !d.play) { closeTree(); go(albumHash(I.albums[+d.a])) }
  else if (d.c !== undefined) { closeTree(); go('#c/' + encodeURIComponent(d.c)) }
  else if (d.home !== undefined) { $('#q').value = ''; go('#') }
  else if (d.playall) { hooks.manual(); playAlbum(+d.playall, 0) }
  else if (d.shuffle) { hooks.manual(); setShuffle(true); playAlbum(+d.shuffle, 0, true) }
  else if (d.play) { hooks.manual(); const [i, k] = d.play.split(':').map(Number); playAlbum(i, k) }
  else if (d.sheet) { hooks.manual(); const [i, k] = d.sheet.split(':').map(Number); playAlbum(i, k); openNP(); npSheet(true) }
  else if (d.q) { const [i, k] = d.q.split(':').map(Number); enqueue([{ a: i, k, t: I.albums[i].tracks[k] }]) }
  else if (d.qall) { const i = +d.qall; enqueue(I.albums[i].tracks.map((t, k) => ({ a: i, k, t })).filter(x => open(x.t))) }
  else if (d.qi !== undefined) { hooks.manual(); playItem(+d.qi) }
  else if (d.qx !== undefined) { const n = +d.qx; P.queue.splice(n, 1); if (n < P.qi) P.qi--; else if (n === P.qi) { if (P.playing) stop(); P.qi = Math.min(P.qi, P.queue.length - 1) } drawQueue() }
  else if (d.qclear !== undefined) { if (P.playing) stop(); P.queue = []; P.qi = -1; P.song = null; nowShow(); drawQueue() }
  else if (d.tmute !== undefined) { const c = +d.tmute; P.muted.has(c) ? P.muted.delete(c) : P.muted.add(c); partsChanged() }
  else if (d.tsolo !== undefined) { const c = +d.tsolo; P.solo.has(c) ? P.solo.delete(c) : P.solo.add(c); partsChanged() }
  else if (d.tab) showTab(d.tab)
  else if (d.np !== undefined) openNP(+d.np)
});
function enqueue(list) { if (!list.length) return; const was = P.queue.length; P.queue.push(...list); say(`${pieces(list.length)} added to the queue.`); setTimeout(() => say(''), 2500); drawQueue(); if (!was && !P.song) { P.qi = 0; nowShow() } }
function partsChanged() { drawTracks(); if (P.playing) startAt(songNow()) }
function setShuffle(on) { P.shuffle = on; $('#shuf').setAttribute('aria-pressed', String(on)) }
function setRepeat(r) { P.repeat = r; const b = $('#rep'); b.setAttribute('aria-pressed', String(r !== 'off')); b.setAttribute('aria-label', 'Repeat: ' + (r === 'one' ? 'this piece' : r)); b.textContent = r === 'one' ? '↻1' : '↻' }
function openNP(i) {
  const it = P.queue[P.qi];
  if (i !== undefined && (!it || it.a !== i)) { const a = I.albums[i]; $('#npCover').innerHTML = coverImg(a); $('#npTitle').textContent = a.album; $('#npSub').textContent = comp(a.composer).full || a.composer; $('#npInfo').hidden = true; $('#np').dataset.a = i }
  else { delete $('#np').dataset.a; npFill() }
  if (i !== undefined && (!it || it.a !== i)) npSheet(false); sheetButtons();
  $('#npRoll').hidden = !(P.song || hooks.live());
  if (!$('#np').open) $('#np').showModal(); requestAnimationFrame(() => cvFix($('#np'))); npRollLoop();
}
$('#menu').onclick = () => $('#menu').setAttribute('aria-expanded', String($('#tree').classList.toggle('open')));
$('#homeLink').onclick = e => { e.preventDefault(); $('#q').value = ''; go('#') };
let qT = 0;
$('#q').addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => { const v = e.target.value.trim(); history.replaceState(null, '', v ? '#q=' + encodeURIComponent(v) : location.pathname + location.search); v ? showSearch(v) : home() }, 200) });
addEventListener('keydown', e => {
  if (e.target.matches('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey || $('#roomDlg').open) { if (e.key === 'Escape' && e.target.id === 'q') { e.target.value = ''; go('#') } return }
  if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); $('#pp').click() }
  else if (e.key === 'ArrowRight' && !e.target.matches('button')) $('#next').click();
  else if (e.key === 'ArrowLeft' && !e.target.matches('button')) $('#prev').click();
  else if (e.key === '/') { e.preventDefault(); $('#q').focus() }
});
$('#themeBtn').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('pp.theme', t) } catch (e) { } };
$('#pp').onclick = () => { if (hooks.manual('pp')) return; P.playing ? pause() : resume() };
$('#npPP').onclick = () => $('#pp').click();
$('#stopB').onclick = () => { if (hooks.manual('pp')) return; stop() };
$('#next').onclick = $('#npNext').onclick = () => { hooks.manual(); next() };
$('#prev').onclick = $('#npPrev').onclick = () => { hooks.manual(); prev() };
$('#shuf').onclick = () => { setShuffle(!P.shuffle); if (P.shuffle && P.queue.length > 1) { const cur = P.queue.splice(Math.max(0, P.qi), 1)[0], rest = P.queue; for (let j = rest.length - 1; j > 0; j--) { const r = Math.floor(Math.random() * (j + 1));[rest[j], rest[r]] = [rest[r], rest[j]] } P.queue = [cur, ...rest]; P.qi = 0; drawQueue() } };
$('#rep').onclick = () => setRepeat(P.repeat === 'off' ? 'all' : P.repeat === 'all' ? 'one' : 'off');
$('#dClose').onclick = () => showTab(tab);
$('#moreBtn').onclick = () => $('#moreBtn').setAttribute('aria-pressed', String($('#bar').classList.toggle('open')));
$('#nowTitle').onclick = () => { const it = P.queue[P.qi]; if (it) go(albumHash(I.albums[it.a])) };
$('#nowOpen').onclick = () => { if (P.queue[P.qi] || hooks.info()) openNP() };
$('#npX').onclick = () => $('#np').close();
$('#npCover').onclick = async () => { const i = $('#np').dataset.a; if (i === undefined) return npNotes(); const box = $('#npInfo'); if (!box.hidden) { box.hidden = true; return } box.hidden = false; box.innerHTML = '<p>Loading the notes…</p>'; const t = await notesOf(I.albums[+i]); box.innerHTML = t ? md(t) : '<p>This album has no notes.</p>' };
$('#out').onchange = e => setOutput(e.target.value);
$('#sfFile').onchange = e => { const f = e.target.files[0]; if (f) loadSf2(f); e.target.value = '' };
$('#sfInst').onchange = async e => { if (!P.sf2) return; const was = P.playing, pos = songNow(); pause(); P.pos = pos; say('Loading ' + e.target.value + '…'); await P.sf2.loadInstrument(e.target.value); say(''); if (was) resume() };
function setSpeed(v) { if (P.playing) { P.pos0 = songNow(); P.wall0 = P.out.startsWith('midi:') ? performance.now() / 1000 : P.ctx.currentTime } P.speed = v; $('#speed').value = Math.round(v * 100); $('#speedV').textContent = Math.round(v * 100) + '%'; showTime(songNow()) }
$('#speed').oninput = e => { if (hooks.manual('speed')) { $('#speed').value = Math.round(P.speed * 100); return } setSpeed(+e.target.value / 100); hooks.change('speed') };
$('#speed').ondblclick = () => { if (!hooks.manual('speed')) { setSpeed(1); hooks.change('speed') } };
$('#key').innerHTML = Array.from({ length: 13 }, (_, i) => i - 6).map(k => `<option value="${k}"${k ? '' : ' selected'}>${k > 0 ? '+' + k : k || 'Original key'}${k ? (Math.abs(k) === 1 ? ' semitone' : ' semitones') : ''}</option>`).join('');
$('#key').onchange = e => { P.key = +e.target.value; if (P.playing) startAt(songNow()); Score.refresh() };
$('#npSheetB').onclick = () => npSheet();
let rsT = 0; addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(Score.refresh, 300) });
$('#vol').oninput = e => { P.vol = +e.target.value / 100; $('#volV').textContent = e.target.value + '%'; if (P.gain) P.gain.gain.value = P.vol };
let seeking = false;
$('#seek').addEventListener('pointerdown', () => { seeking = true });
$('#seek').addEventListener('input', e => { if (P.song) $('#tNow').textContent = fmt(+e.target.value / 1000 * P.song.dur / P.speed) });
$('#seek').addEventListener('change', e => {
  seeking = false; if (!P.song || hooks.manual('seek')) { showTime(songNow()); return }
  const p = +e.target.value / 1000 * P.song.dur; if (P.playing) startAt(p); else { P.pos = p; showTime(p); hooks.change('seek') }
});
addEventListener('hashchange', () => { if (I) route() });

/* ---------- start ---------- */
(async () => {
  try { const v = localStorage.getItem('ppOut'); if (v === 'gm' || v === 'piano') P.out = v } catch (e) { }
  fillOutputs(); setRepeat('off');
  Score.init({ P, get I() { return I }, url, esc, songNow, seek: seekTo, key: () => KEY(), els: [$('#dScore'), $('#npScore')] });
  try {
    const r = await fetch(url('index.json'), { cache: 'no-cache' }); if (!r.ok) throw Error('HTTP ' + r.status);
    I = await r.json();
  } catch (e) { $('#view').innerHTML = `<p class="empty">The library could not be loaded (${esc(e.message)}). Please try again later.</p>`; return }
  try { const r = await fetch('assets/composers.json'); if (r.ok) BIO = await r.json() } catch (e) { }
  const n = I.albums.reduce((s, a) => s + a.tracks.length, 0);
  $('#totals').textContent = `${n} MIDI pieces in ${I.albums.length} albums, ${I.composers.filter(c => I.albums.some(a => a.composer === c.name)).length} composers and collections`;
  drawTree(); route();
  import('./room.js?v=20').then(m => m.init({ P, I, hooks, open, comp, url, esc, say, playItem, playBytes, pause, stop, startAt, nudge, songNow, setSpeed, hostSound, audio, readySound, findMidi, markNow, showTime, GM, store, coverImg, albumCover, creditLine, showAlbum, nowShow, openNP })).catch(e => console.warn('Live room not available', e));
  await loadCredits();
  if (location.hash.startsWith('#a/')) route();
})();
