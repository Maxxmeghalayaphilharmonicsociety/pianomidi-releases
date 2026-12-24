// Sheet music for pieces that have a MusicXML score beside their MIDI file (the "x" field of a track in
// index.json). Verovio (https://www.verovio.org, LGPL) draws the score with the words under the notes. The
// MIDI file the box and this page play was made by Verovio from the same MusicXML, so the score's own timing
// matches what sounds, and each note lights up as it plays (also while tuned in to a room, since the room
// plays library pieces through the same player).
const VRV = 'https://cdn.jsdelivr.net/npm/verovio@6.5.0/dist/';

let A = null;          // what app.js hands over
let tkP = null;        // the Verovio toolkit, loaded the first time a score is shown
const XML = new Map(); // score url -> MusicXML text
const views = new Map(); // container element -> view state

function toolkit() {
  if (!tkP) tkP = (async () => {
    const [{ default: createVerovioModule }, { VerovioToolkit }] = await Promise.all([import(VRV + 'verovio-module.mjs'), import(VRV + 'verovio.mjs')]);
    return new VerovioToolkit(await createVerovioModule());
  })();
  return tkP;
}
async function xmlOf(u) {
  if (XML.has(u)) return XML.get(u);
  const r = await fetch(u); if (!r.ok) throw Error('HTTP ' + r.status);
  const t = await r.text(); XML.set(u, t); return t;
}

// The piece now in the player, if it has a score.
export function current() {
  const P = A.P, it = P.queue[P.qi]; const a = it && A.I.albums[it.a], t = a && a.tracks[it.k];
  return t && t.x ? { a, t, u: A.url(A.I.base + a.path + '/' + t.x) } : null;
}
export const has = t => !!(t && t.x);

// Draw the current piece's score into el (a scrolling box). big: the full-screen view, with larger notes.
export async function show(el, big) {
  const c = current(), v = views.get(el) || { el, big, key: '', on: [], sys: null, raf: 0 };
  views.set(el, v); v.big = big;
  if (!c) { v.key = ''; el.innerHTML = '<p class="meta" style="padding:12px">This piece has no sheet music.</p>'; return }
  const w = Math.max(320, Math.floor((el.clientWidth - 8) / 40) * 40),   // in steps, so a scroll bar coming and going doesn't redraw it
    scale = big ? (w > 900 ? 46 : 38) : (w > 900 ? 34 : 28);
  const tr = A.key(), key = [c.u, w, scale, tr].join('|');
  if (v.key !== key) {
    v.key = key; v.on = []; v.sys = null;
    el.innerHTML = '<p class="meta" style="padding:12px">Loading the sheet music…</p>';
    try {
      const [tk, xml] = await Promise.all([toolkit(), xmlOf(c.u)]);
      if (v.key !== key) return;
      tk.setOptions({
        pageWidth: Math.round(w * 100 / scale), scale, adjustPageHeight: true, breaks: 'auto', header: 'none', footer: 'none',
        pageMarginTop: 30, pageMarginBottom: 30, pageMarginLeft: 40, pageMarginRight: 40, svgViewBox: true, transpose: tr ? String(tr) : '',
        spacingSystem: big ? 16 : 10, lyricSize: 4.5,
      });
      if (!tk.loadData(xml)) throw Error('the score could not be read');
      const pages = []; for (let p = 1; p <= tk.getPageCount(); p++) pages.push(tk.renderToSVG(p));
      // Time map: when each note starts and stops, in ms of the piece (the same timing as its MIDI file).
      const tm = tk.renderToTimemap({ includeMeasures: false, includeRests: false }), start = new Map(), seg = [];
      const sounding = new Set();
      for (const e of tm) {
        for (const id of e.off || []) sounding.delete(id);
        for (const id of e.on || []) { sounding.add(id); if (!start.has(id)) start.set(id, e.tstamp) }
        seg.push([e.tstamp, [...sounding]]);
      }
      v.seg = seg; v.start = start;
      el.innerHTML = `<div class="sheet">${pages.join('')}</div><p class="sheetcredit">${A.esc(c.t.t)}${c.t.cr ? ' · ' + A.esc(c.t.cr) : ''}</p>`;
      el.querySelectorAll('g.note').forEach(g => { g.style.cursor = 'pointer' });
    } catch (e) { if (v.key === key) { el.innerHTML = `<p class="meta" style="padding:12px">The sheet music could not be shown (${A.esc(e.message || e)}).</p>`; v.key = '' } return }
  }
  loop(v);
}

// Light the notes sounding now and keep their line of music in view.
function loop(v) {
  cancelAnimationFrame(v.raf);
  const f = () => {
    if (!v.el.isConnected || v.el.closest('[hidden]') || !v.seg) return;
    const P = A.P, ms = P.song ? A.songNow() * 1000 : -1;
    let lo = 0, hi = v.seg.length - 1, i = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (v.seg[m][0] <= ms) { i = m; lo = m + 1 } else hi = m - 1 }
    const ids = i >= 0 && ms >= 0 ? v.seg[i][1] : [];
    if (ids !== v.on) {
      for (const id of v.on) { const g = v.el.querySelector('#' + CSS.escape(id)); if (g) g.classList.remove('on') }
      let first = null;
      for (const id of ids) { const g = v.el.querySelector('#' + CSS.escape(id)); if (g) { g.classList.add('on'); first = first || g } }
      v.on = ids;
      const sys = first && first.closest('g.system');
      if (sys && sys !== v.sys) {
        v.sys = sys;
        const r = sys.getBoundingClientRect(), b = v.el.getBoundingClientRect();
        if (r.top < b.top + 8 || r.bottom > b.bottom - 8) v.el.scrollTo({ top: v.el.scrollTop + r.top - b.top - 12, behavior: 'smooth' });
      }
    }
    v.raf = requestAnimationFrame(f);
  };
  f();
}

// Click a note to play from there (not while following a room host).
function onClick(e) {
  const g = e.target.closest && e.target.closest('g.note'); if (!g) return;
  const v = views.get(e.currentTarget); if (!v || !v.start || !v.start.has(g.id)) return;
  A.seek(v.start.get(g.id) / 1000);
}

export function init(o) {
  A = o;
  for (const el of o.els) el.addEventListener('click', onClick);
}
// Draw again when the window size or the key changes.
export function refresh() { for (const v of views.values()) if (v.el.isConnected && !v.el.closest('[hidden]')) show(v.el, v.big) }
