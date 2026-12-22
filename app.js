// Online library page for the Meghalaya Philharmonic Society Piano Player.
// Everything is read live from the `library` branch of pianomidi-releases, the same data
// the box reads, so a new album shows here as soon as it is pushed there.
import { Midi } from 'https://cdn.jsdelivr.net/npm/@tonejs/midi@2.0.28/+esm';

const REPO = 'Maxxmeghalayaphilharmonicsociety/pianomidi-releases';
const BASE = `https://raw.githubusercontent.com/${REPO}/library/`;
// Pieces whose licence is "Permission" (shared by their maker for the box) are listed on
// this page but not offered to play or download here. Set to true only if that permission
// also covers sharing them with the public.
const SHARE_PERMISSION_FILES = false;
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
const state = { comp: '', q: '' };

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
function albumCover(a) {
  const c = comp(a.composer);
  if (!c.full && a.cover) return `<img src="${esc(url(I.base + a.path + '/cover.jpg'))}" alt="" style="width:100%;height:100%;object-fit:cover">`;
  return coverSvg({ full: c.full, years: c.years, title: a.album, sub: a.sub || a.genre, cat: a.cat, em: c.portrait ? '' : c.em || 'lyre', img: c.portrait ? url(c.portrait) : '' })
}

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
    }
  } catch (e) { }
}
function creditLine(a) {
  const lic = [...new Set(a.tracks.map(t => t.lic))];
  const c = credits[a.path];
  if (lic.length === 1 && lic[0] === 'Permission') return `Sequenced by ${c && c.by.size ? [...c.by].join(', ') : 'its maker'}, shared with permission for the Piano Player.`;
  const by = c && c.by.size ? `, typeset by ${[...c.by].join(', ')}` : '';
  const lics = lic.map(l => LICURL[l] ? `<a href="${LICURL[l]}" rel="noopener">${esc(LIC[l] || l)}</a>` : esc(LIC[l] || l)).join(', ');
  return `Scores from the Mutopia Project${esc(by)}. Licence: ${lics}.${c ? '' : ' The notes below name the typesetters.'}`
}

/* ---------- views ---------- */
function chips() {
  const counts = {}; for (const a of I.albums) counts[a.composer] = (counts[a.composer] || 0) + 1;
  const list = I.composers.filter(c => counts[c.name]);
  $('#chips').innerHTML = `<button class="chip all${state.comp ? '' : ' on'}" data-c="">All composers</button>` +
    list.map(c => `<button class="chip${state.comp === c.name ? ' on' : ''}" data-c="${esc(c.name)}"><span class="pic" ${c.portrait ? `style="background-image:url('${esc(url(c.portrait))}')"` : ''}>${c.portrait ? '' : CV_EM[c.em] || CV_EM.lyre}</span>${esc(c.name)}</button>`).join('');
}
function albumsMatching() {
  const q = state.q.toLowerCase().trim();
  return I.albums.map((a, i) => [a, i]).filter(([a]) => (!state.comp || a.composer === state.comp) &&
    (!q || (a.album + ' ' + a.composer + ' ' + comp(a.composer).full + ' ' + a.genre + ' ' + a.sub + ' ' + a.cat + ' ' + a.tracks.map(t => t.t).join(' ')).toLowerCase().includes(q)));
}
function renderGrid() {
  const list = albumsMatching();
  const c = state.comp && comp(state.comp);
  const pieces = list.reduce((n, [a]) => n + a.tracks.length, 0);
  const head = c ? `<h2>${esc(c.full)}</h2><span class="meta">${esc(c.years || '')}${c.era ? ' · ' + esc(c.era) : ''}</span>` : `<h2>${state.q ? 'Search results' : 'All albums'}</h2>`;
  $('#main').innerHTML = `<div class="sect">${head}<span class="meta">${list.length} albums · ${pieces} pieces</span></div>` +
    (list.length ? '<div class="grid">' + list.map(([a, i]) => `<button class="alb" data-a="${i}"><div class="cv">${albumCover(a)}</div><div><b>${esc(a.album)}</b><span class="meta">${esc(a.composer)} · ${a.tracks.length} ${a.tracks.length === 1 ? 'piece' : 'pieces'}</span></div></button>`).join('') + '</div>'
      : '<div class="empty">Nothing matches that search.</div>');
  requestAnimationFrame(() => cvFix());
}
async function renderAlbum(i) {
  const a = I.albums[i]; if (!a) return renderGrid();
  const c = comp(a.composer), dir = I.base + a.path;
  const total = a.tracks.reduce((s, t) => s + (t.ms || 0), 0) / 1000;
  const anyOpen = a.tracks.some(open);
  document.title = `${a.album} · Online library`;
  $('#main').innerHTML = `<div class="crumbs"><button data-home>Online library</button> › <button data-c="${esc(a.composer)}">${esc(c.full || a.composer)}</button></div>
  <div class="ahead"><div class="cv">${albumCover(a)}</div><div>
   <h2>${esc(a.album)}</h2>
   <div class="meta">${esc(c.full || a.composer)}${c.years ? ' (' + esc(c.years) + ')' : ''} · ${esc(a.sub || a.genre)}${a.cat ? ' · ' + esc(a.cat) : ''}</div>
   <div class="meta">${a.tracks.length} ${a.tracks.length === 1 ? 'piece' : 'pieces'} · ${fmt(total)}</div>
   <p class="credit">${creditLine(a)}</p>
   <div class="acts">${anyOpen ? `<button class="b pri" data-playall="${i}">▶ Play album</button><button class="b" data-shuffle="${i}">Shuffle</button>` : '<span class="meta">These pieces play on the Piano Player box only.</span>'}
   <a class="b" href="https://github.com/${REPO}/tree/library/${esc(dir.split('/').map(encodeURIComponent).join('/'))}" rel="noopener">Files on GitHub</a></div>
  </div></div>
  <ol class="tracks">${a.tracks.map((t, k) => `<li data-k="${k}"><button class="pl" data-play="${i}:${k}" aria-label="Play ${esc(t.t)}" ${open(t) ? '' : 'disabled title="Plays on the Piano Player box only"'}>▶</button>
   <span class="tt">${esc(t.t)}<small>${fmt((t.ms || 0) / 1000)}</small></span>
   <span class="tag">${esc(LIC[t.lic] || t.lic)}</span>
   ${open(t) ? `<a class="dl" href="${esc(url(dir + '/' + t.f))}" download="${esc(t.f)}" aria-label="Download ${esc(t.t)}" title="Download the MIDI file">⤓</a>` : '<span class="dl" aria-hidden="true"></span>'}</li>`).join('')}</ol>
  <div class="notes" id="notes"></div>`;
  requestAnimationFrame(() => cvFix());
  markNow();
  if (a.info) {
    try { const r = await fetch(url(dir + '/info.md')); if (r.ok && onAlbum(a)) $('#notes').innerHTML = md((await r.text()).replace(/^\s*#\s+.*\n/, '')) } catch (e) { }
  }
}
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith('a/')) { const i = I.albums.findIndex(a => a.path === h.slice(2)); if (i >= 0) { state.comp = I.albums[i].composer; chips(); renderAlbum(i); scrollTo(0, 0); return } }
  document.title = 'Online library · Meghalaya Philharmonic Society Piano Player';
  if (h.startsWith('c/')) state.comp = h.slice(2); else if (!h) state.comp = '';
  chips(); renderGrid();
}
const onAlbum = a => decodeURIComponent(location.hash.slice(1)) === 'a/' + a.path;
const go = hash => { if (location.hash === hash) route(); else location.hash = hash };

/* ---------- player ---------- */
const GM = 'acoustic_grand_piano bright_acoustic_piano electric_grand_piano honkytonk_piano electric_piano_1 electric_piano_2 harpsichord clavinet celesta glockenspiel music_box vibraphone marimba xylophone tubular_bells dulcimer drawbar_organ percussive_organ rock_organ church_organ reed_organ accordion harmonica tango_accordion acoustic_guitar_nylon acoustic_guitar_steel electric_guitar_jazz electric_guitar_clean electric_guitar_muted overdriven_guitar distortion_guitar guitar_harmonics acoustic_bass electric_bass_finger electric_bass_pick fretless_bass slap_bass_1 slap_bass_2 synth_bass_1 synth_bass_2 violin viola cello contrabass tremolo_strings pizzicato_strings orchestral_harp timpani string_ensemble_1 string_ensemble_2 synth_strings_1 synth_strings_2 choir_aahs voice_oohs synth_choir orchestra_hit trumpet trombone tuba muted_trumpet french_horn brass_section synth_brass_1 synth_brass_2 soprano_sax alto_sax tenor_sax baritone_sax oboe english_horn bassoon clarinet piccolo flute recorder pan_flute blown_bottle shakuhachi whistle ocarina lead_1_square lead_2_sawtooth lead_3_calliope lead_4_chiff lead_5_charang lead_6_voice lead_7_fifths lead_8_bass__lead pad_1_new_age pad_2_warm pad_3_polysynth pad_4_choir pad_5_bowed pad_6_metallic pad_7_halo pad_8_sweep fx_1_rain fx_2_soundtrack fx_3_crystal fx_4_atmosphere fx_5_brightness fx_6_goblins fx_7_echoes fx_8_scifi sitar banjo shamisen koto kalimba bagpipe fiddle shanai tinkle_bell agogo steel_drums woodblock taiko_drum melodic_tom synth_drum reverse_cymbal guitar_fret_noise breath_noise seashore bird_tweet telephone_ring helicopter applause gunshot'.split(' ');

const P = {
  queue: [], qi: -1, song: null, playing: false, pos: 0,   // pos: song seconds when paused
  pos0: 0, wall0: 0, speed: 1, key: 0, vol: .8, ni: 0, ri: 0, timer: null, loadId: 0,
  out: 'piano', ctx: null, gain: null, smplr: null, piano: null, gm: new Map(), sf2: null, midi: null, midiOut: null,
};
// The live room (room.js) listens to the player through these hooks.
const hooks = { change() { }, manual() { }, ended() { } };
const store = () => { try { return 'caches' in window ? new P.smplr.CacheStorage() : undefined } catch (e) { return undefined } };
const say = t => { $('#status').textContent = t || '' };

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
  if (P.ctx.state !== 'running') await P.ctx.resume();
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
    for (const pr of P.song.progs) if (!P.gm.has(pr)) {
      const inst = S.Soundfont(P.ctx, { instrument: GM[pr] || GM[0], kit: 'FluidR3_GM', destination: P.gain, storage: store(), onLoadProgress: progress(GM[pr].replace(/_/g, ' ')) });
      P.gm.set(pr, inst);
    }
    await Promise.all(P.song.progs.map(pr => P.gm.get(pr).load));
  } else if (P.out === 'sf2') {
    if (!P.sf2) { say('Choose a SoundFont (.sf2) file in Sound.'); return false }
  }
  say(''); return true
}
const instFor = n => P.out === 'piano' ? P.piano : P.out === 'sf2' ? P.sf2 : P.gm.get(n.prog);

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
      if (e.on) { const n = Math.min(127, Math.max(0, e.on.n + P.key)); e.on.sent = n; o.send([0x90 | e.on.ch, n, Math.max(1, Math.round(e.on.v * P.vol))], at) }
      else if (e.off) o.send([0x80 | e.off.ch, e.off.sent ?? Math.min(127, Math.max(0, e.off.n + P.key)), 0], at);
      else if (e.t >= P.pos0) o.send(e.d, at);
    }
  } else {
    const now = P.ctx.currentTime;
    while (P.ni < s.notes.length && s.notes[P.ni].t < until) {
      const n = s.notes[P.ni++]; if (n.ch === 9 && P.out !== 'sf2') continue;
      const inst = instFor(n); if (!inst) continue;
      const when = P.wall0 + (n.t - P.pos0) / P.speed; if (when < now - .08) continue;
      inst.start({ note: Math.min(127, Math.max(0, n.n + P.key)), velocity: n.v, time: Math.max(now, when), duration: n.d / P.speed });
    }
  }
  showTime(cur);
  if (cur > s.dur + .8) { if (P.follow) { P.playing = false; P.pos = s.dur; setPP(); hooks.ended(); return } next(true); return }
  P.timer = setTimeout(tick, 60);
}
function startAt(pos) {
  const s = P.song; clearTimeout(P.timer); silence();
  P.pos0 = pos; P.wall0 = P.out.startsWith('midi:') ? performance.now() / 1000 + .05 : P.ctx.currentTime + .05;
  P.ni = s.notes.findIndex(n => n.t >= pos); if (P.ni < 0) P.ni = s.notes.length;
  P.ri = 0;
  if (P.out.startsWith('midi:')) {
    // Bring the device to the state the piece has at this point: instruments and controllers.
    const last = new Map();
    while (P.ri < s.raw.length && s.raw[P.ri].t < pos) { const e = s.raw[P.ri++]; if (e.pc || e.cc) last.set(e.d[0] + ':' + (e.pc ? 'p' : e.d[1]), e.d) }
    for (const d of last.values()) P.midiOut.send(d);
  }
  P.playing = true; setPP(); tick(); hooks.change('start');
}
async function playItem(qi, pos = 0) {
  const it = P.queue[qi]; if (!it) return stop();
  const id = ++P.loadId; P.qi = qi; P.playing = false; clearTimeout(P.timer); silence(); setPP();
  const a = I.albums[it.a], t = a.tracks[it.k];
  $('#npT').textContent = t.t; $('#npA').textContent = `${a.album} · ${comp(a.composer).full || a.composer}`;
  markNow(); say('Loading the piece…');
  try {
    if (!P.out.startsWith('midi:')) await audio();
    const r = await fetch(url(I.base + a.path + '/' + t.f)); if (!r.ok) throw Error('HTTP ' + r.status);
    const song = prepare(new Midi(await r.arrayBuffer())); if (id !== P.loadId) return;
    P.song = song; $('#tDur').textContent = fmt(song.dur / P.speed);
    if (!(await readySound()) || id !== P.loadId) return;
    say(''); startAt(typeof pos === 'function' ? pos() : pos); media(a, t);
  } catch (e) { if (id === P.loadId) say('Could not play this piece: ' + e.message) }
}
function pause() { if (!P.playing) return; P.pos = songNow(); P.playing = false; clearTimeout(P.timer); silence(); setPP(); hooks.change('pause') }
async function resume() {
  if (!P.song) { if (P.queue.length) playItem(Math.max(0, P.qi)); return }
  if (!P.out.startsWith('midi:')) await audio();
  if (!(await readySound())) return; startAt(P.pos)
}
function stop() { P.loadId++; P.playing = false; P.pos = 0; clearTimeout(P.timer); silence(); setPP(); showTime(0); hooks.change('stop') }
function next(auto) { if (P.qi + 1 < P.queue.length) playItem(P.qi + 1); else if (auto) { stop(); P.song = null; markNow() } }
function prev() { if (songNow() > 3 || P.qi <= 0) { if (P.song) P.playing ? startAt(0) : (P.pos = 0, showTime(0)) } else playItem(P.qi - 1) }
function playAlbum(i, k, shuffle) {
  const a = I.albums[i]; let q = a.tracks.map((t, kk) => ({ a: i, k: kk, t })).filter(x => open(x.t));
  let start = Math.max(0, q.findIndex(x => x.k === k));
  if (shuffle) { for (let j = q.length - 1; j > 0; j--) { const r = Math.floor(Math.random() * (j + 1));[q[j], q[r]] = [q[r], q[j]] } start = 0 }
  P.queue = q; P.pos = 0; playItem(start);
}
function setPP() { const b = $('#pp'); b.textContent = P.playing ? '⏸' : '▶'; b.setAttribute('aria-label', P.playing ? 'Pause' : 'Play') }
function showTime(cur) {
  const d = P.song ? P.song.dur : 0;
  $('#tNow').textContent = fmt(cur / P.speed); $('#tDur').textContent = fmt(d / P.speed);
  $('#seek i').style.width = d ? Math.min(100, 100 * cur / d) + '%' : '0';
}
function markNow() {
  const it = P.queue[P.qi];
  document.querySelectorAll('.tracks li').forEach(li => li.classList.remove('now'));
  if (!it || !P.song && !P.playing) return;
  if (onAlbum(I.albums[it.a])) { const li = document.querySelector(`.tracks li[data-k="${it.k}"]`); if (li) li.classList.add('now') }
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
  s.innerHTML = `<optgroup label="In this browser"><option value="piano">Grand piano</option><option value="gm">General MIDI instruments</option><option value="sf2">My SoundFont (.sf2)…</option></optgroup>` +
    `<optgroup label="MIDI devices">${outs.map(o => `<option value="midi:${esc(o.id)}">${esc(o.name || 'MIDI output')}</option>`).join('')}<option value="scan">${P.midi ? (outs.length ? 'Look again for devices' : 'No devices found. Look again') : 'Find MIDI devices…'}</option></optgroup>`;
  s.value = [...s.options].some(o => o.value === cur) ? cur : 'piano';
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
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.a) go('#a/' + encodeURIComponent(I.albums[+t.dataset.a].path));
  else if (t.dataset.c !== undefined && t.classList.contains('chip')) { state.comp = t.dataset.c; go(t.dataset.c ? '#c/' + encodeURIComponent(t.dataset.c) : '#'); }
  else if (t.dataset.c !== undefined) go('#c/' + encodeURIComponent(t.dataset.c));
  else if (t.dataset.home !== undefined) { state.comp = ''; go('#') }
  else if (t.dataset.playall) { hooks.manual(); playAlbum(+t.dataset.playall, 0) }
  else if (t.dataset.shuffle) { hooks.manual(); playAlbum(+t.dataset.shuffle, 0, true) }
  else if (t.dataset.play) { hooks.manual(); const [i, k] = t.dataset.play.split(':').map(Number); playAlbum(i, k) }
});
$('#q').addEventListener('input', e => { state.q = e.target.value; if (location.hash.startsWith('#a/')) { history.replaceState(null, '', state.comp ? '#c/' + encodeURIComponent(state.comp) : '#'); chips() } renderGrid() });
$('#pp').onclick = () => { if (hooks.manual('pp')) return; P.playing ? pause() : resume() };
$('#next').onclick = () => { hooks.manual(); next() };
$('#prev').onclick = () => { hooks.manual(); prev() };
$('#optBtn').onclick = () => $('#player').classList.toggle('open');
$('#out').onchange = e => setOutput(e.target.value);
$('#sfFile').onchange = e => { const f = e.target.files[0]; if (f) loadSf2(f); e.target.value = '' };
$('#sfInst').onchange = async e => { if (!P.sf2) return; const was = P.playing, pos = songNow(); pause(); P.pos = pos; say('Loading ' + e.target.value + '…'); await P.sf2.loadInstrument(e.target.value); say(''); if (was) resume() };
function setSpeed(v) { if (P.playing) { P.pos0 = songNow(); P.wall0 = P.out.startsWith('midi:') ? performance.now() / 1000 : P.ctx.currentTime } P.speed = v; $('#speed').value = Math.round(v * 100); $('#speedV').textContent = Math.round(v * 100) + '%' }
$('#speed').oninput = e => { if (hooks.manual('speed')) { $('#speed').value = Math.round(P.speed * 100); return } setSpeed(+e.target.value / 100); hooks.change('speed') };
$('#key').innerHTML = Array.from({ length: 13 }, (_, i) => i - 6).map(k => `<option value="${k}"${k ? '' : ' selected'}>${k > 0 ? '+' + k : k || 'Original'}</option>`).join('');
$('#key').onchange = e => { P.key = +e.target.value; if (P.playing) startAt(songNow()) };
$('#vol').oninput = e => { P.vol = +e.target.value / 100; if (P.gain) P.gain.gain.value = P.vol };
const seekTo = x => { if (!P.song || hooks.manual('seek')) return; const r = $('#seek').getBoundingClientRect(); const p = Math.min(1, Math.max(0, (x - r.left) / r.width)) * P.song.dur; if (P.playing) startAt(p); else { P.pos = p; showTime(p); hooks.change('seek') } };
$('#seek').addEventListener('pointerdown', e => seekTo(e.clientX));
$('#seek').addEventListener('keydown', e => { if (!P.song) return; const d = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0; if (!d) return; e.preventDefault(); if (hooks.manual('seek')) return; const p = Math.max(0, Math.min(P.song.dur, songNow() + d)); if (P.playing) startAt(p); else { P.pos = p; showTime(p) } });
addEventListener('hashchange', () => { if (I) route() });

/* ---------- start ---------- */
(async () => {
  fillOutputs();
  try { const v = localStorage.getItem('ppOut'); if (v === 'gm') { P.out = v; $('#out').value = v } } catch (e) { }
  try {
    const r = await fetch(url('index.json'), { cache: 'no-cache' }); if (!r.ok) throw Error('HTTP ' + r.status);
    I = await r.json();
  } catch (e) { $('#main').innerHTML = `<p class="empty">The library could not be loaded (${esc(e.message)}). Please try again later.</p>`; return }
  const pieces = I.albums.reduce((n, a) => n + a.tracks.length, 0);
  $('#sub').textContent = `${pieces} classical MIDI pieces in ${I.albums.length} albums, free to play and download. The same library the Piano Player box plays.`;
  route();
  import('./room.js').then(m => m.init({ P, I, hooks, open, comp, url, esc, say, playItem, pause, stop, startAt, songNow, setSpeed, audio, readySound, findMidi, markNow, showTime, GM, store })).catch(e => console.warn('Live room not available', e));
  await loadCredits();
  if (location.hash.startsWith('#a/')) route();
})();
