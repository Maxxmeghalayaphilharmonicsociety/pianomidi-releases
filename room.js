// Live room for the online library page.
//
// The host plays pieces from the library (and, if they like, their own MIDI keyboard) and
// everyone in the room hears the same music in time, on this page's piano or on their own
// digital piano. No sound is sent: only which piece is playing, where it is, and the notes
// played on a keyboard. Each listener's browser plays them on the Sound they picked.
//
// The messages pass through a free public MQTT relay (no account). The host signs everything
// it sends with a key kept in their browser; the room's code is made from that key, so
// listeners can tell the host's messages from anyone else's.
import { connect } from 'https://cdn.jsdelivr.net/npm/mqtt@5.18.1/dist/mqtt.esm.js';

const BROKERS = { h: 'wss://broker.hivemq.com:8884/mqtt', e: 'wss://broker.emqx.io:8084/mqtt' };
const BROKER_NAME = { h: 'HiveMQ', e: 'EMQX' };
const ROOT = 'mps-pianoroom/v1/';
const BUF = 350;            // ms of buffer for keyboard notes, to even out network jitter
const RESYNC = .35;         // seconds a listener may drift from the host before it re-aligns
const STALE = 9000;         // ms without word from the host before the room counts as quiet
const COLORS = ['#e9cf7a', '#f08a7e', '#7ec8f0', '#a6e08a', '#d9a0f0', '#f0b46e', '#6ee0c8', '#f07eb8'];
const NAMES_A = ['Allegro', 'Dolce', 'Vivace', 'Largo', 'Presto', 'Cantabile', 'Grazioso', 'Maestoso', 'Andante', 'Scherzo'];
const NAMES_B = ['Hornbill', 'Orchid', 'Cloud', 'Pine', 'Lark', 'River', 'Robin', 'Rain', 'Moss', 'Falls'];

const ec = { name: 'ECDSA', namedCurve: 'P-256' }, sg = { name: 'ECDSA', hash: 'SHA-256' };
const te = new TextEncoder(), td = new TextDecoder();
const b64e = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const rnd = n => b64e(crypto.getRandomValues(new Uint8Array(n)));
const pick = a => a[Math.floor(Math.random() * a.length)];
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch (e) { return null } };
const roomIdOf = async raw => b64e(new Uint8Array(await crypto.subtle.digest('SHA-256', raw))).slice(0, 16);
const clampN = n => Math.min(127, Math.max(0, n | 0));

let A;                      // the page: player, library and helpers (see app.js)
const $ = s => document.querySelector(s);
const R = {
  mode: '', id: '', broker: 'h', c: null, cid: rnd(9), seq: 0,
  name: (ls('ppRoomMe') || `${pick(NAMES_A)} ${pick(NAMES_B)}`).slice(0, 32),
  color: ls('ppRoomColor') || pick(COLORS), roomName: ls('ppRoomTitle') || '',
  priv: null, pubRaw: null, hostPub: null, pending: null,
  state: null, lastTs: 0, offs: [], heard: 0,
  follow: false, loading: '', share: true, jam: false,
  roster: new Map(), muted: new Set(), hearts: new Map(),
  midiIn: null, inId: '', buf: [], ft: null, po: {}, held: new Map(), sus: {}, lit: new Map(),
  hb: null, watch: null, sendT: null, msg: '',
};
ls('ppRoomColor', R.color);
const T = s => ROOT + R.id + '/' + s;
const link = () => location.origin + location.pathname + '#room/' + R.id + (R.broker === 'h' ? '' : '.' + R.broker);
const hostCid = () => R.mode === 'host' ? R.cid : R.state && R.state.hc;
const esc = s => A.esc(s);

/* ---------- relay ---------- */
function mq(broker) {
  return new Promise((res, rej) => {
    const c = connect(BROKERS[broker], {
      clientId: 'pp_' + R.cid, clean: true, keepalive: 30, reconnectPeriod: 3000, connectTimeout: 8000,
      will: { topic: T('who/' + R.cid), payload: '', retain: true, qos: 0 },
    });
    const to = setTimeout(() => { c.end(true); rej(Error('the relay did not answer')) }, 9000);
    c.once('connect', () => { clearTimeout(to); res(c) });
    c.once('error', e => { clearTimeout(to); c.end(true); rej(e) });
  })
}
const pub = (sub, payload, retain) => R.c && R.c.connected && R.c.publish(T(sub), payload, { qos: 0, retain: !!retain });
function wire() {
  R.c.on('message', (topic, buf, pkt) => onMessage(topic.slice(T('').length), td.decode(buf), !!pkt.retain, Date.now()));
  R.c.on('reconnect', () => note('Reconnecting to the room…'));
  R.c.on('connect', () => { note(''); announce(); if (R.mode === 'host') { pub('key', b64e(R.pubRaw), true); sendState() } });
  R.c.on('offline', () => note('The connection to the room dropped. Trying again…'));
}
function announce() { pub('who/' + R.cid, JSON.stringify({ n: R.name, c: R.color, r: R.mode }), true) }

/* ---------- host key and signatures ---------- */
async function hostKey(fresh) {
  let saved = null; if (!fresh) try { saved = JSON.parse(ls('ppRoomKey') || 'null') } catch (e) { }
  if (saved) return { priv: await crypto.subtle.importKey('jwk', saved.priv, ec, false, ['sign']), pubRaw: b64d(saved.pub) };
  const kp = await crypto.subtle.generateKey(ec, true, ['sign', 'verify']);
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  ls('ppRoomKey', JSON.stringify({ priv: await crypto.subtle.exportKey('jwk', kp.privateKey), pub: b64e(pubRaw) }));
  return { priv: kp.privateKey, pubRaw };
}
async function seal(obj) {
  const d = JSON.stringify(obj);
  return JSON.stringify({ d, s: b64e(new Uint8Array(await crypto.subtle.sign(sg, R.priv, te.encode(d)))) });
}
async function unseal(txt) {
  try {
    const { d, s } = JSON.parse(txt);
    if (!R.hostPub || typeof d !== 'string' || !(await crypto.subtle.verify(sg, R.hostPub, b64d(s), te.encode(d)))) return null;
    return JSON.parse(d);
  } catch (e) { return null }
}

/* ---------- start, join, leave ---------- */
async function startHost(fresh) {
  await leave(true);
  try {
    note('Opening your room…');
    const k = await hostKey(fresh); R.priv = k.priv; R.pubRaw = k.pubRaw; R.id = await roomIdOf(k.pubRaw); R.mode = 'host';
    let err;
    for (const b of ['h', 'e']) { try { R.broker = b; R.c = await mq(b); break } catch (e) { err = e } }
    if (!R.c) throw err || Error('no relay answered');
    wire(); pub('key', b64e(R.pubRaw), true);
    R.c.subscribe([T('who/+'), T('heart'), T('play/+')]);
    announce(); sendState();
    R.hb = setInterval(sendState, 2000);
    try { await A.audio() } catch (e) { }
    note('Your room is open. Share the link, then play any piece, or your keyboard.');
  } catch (e) { R.mode = ''; R.c = null; note('The room could not open: ' + (e.message || e) + '. Please try again in a moment.') }
  render(); dialog();
}
async function join(id, broker) {
  if (R.mode === 'guest' && R.id === id) return;
  await leave(true);
  R.mode = 'guest'; R.id = id; R.broker = BROKERS[broker] ? broker : 'h';
  render(); note('Joining the room…');
  try {
    R.c = await mq(R.broker); wire();
    R.c.subscribe([T('key'), T('state'), T('who/+'), T('heart'), T('play/+')]);
    announce();
    R.watch = setInterval(watch, 2000);
    note('');
  } catch (e) { note('Could not reach the room: ' + (e.message || e) + '. Check the link, or try again in a moment.') }
  render();
}
async function leave(quiet) {
  clearInterval(R.hb); clearInterval(R.watch); clearTimeout(R.sendT);
  if (R.c) {
    try {
      if (R.mode === 'host') pub('state', await seal({ v: 1, on: false, ts: Date.now(), seq: ++R.seq, hc: R.cid, name: R.roomName, host: R.name }), true);
      pub('who/' + R.cid, '', true);
    } catch (e) { }
    const c = R.c; R.c = null; setTimeout(() => c.end(true), 300);
  }
  if (R.follow) { R.follow = false; A.P.follow = false; A.pause() }
  pickInput('');
  Object.assign(R, { mode: '', id: '', hostPub: null, pending: null, state: null, lastTs: 0, offs: [], heard: 0, po: {}, jam: false });
  R.roster.clear(); R.hearts.clear(); R.lit.clear(); stopLive();
  if (!quiet) { note(''); if (location.hash.startsWith('#room/')) history.replaceState(null, '', location.pathname + location.search); render() }
}

/* ---------- messages ---------- */
async function onMessage(sub, txt, retained, at) {
  if (sub === 'key') {
    if (R.mode !== 'guest' || !txt) return;
    try {
      const raw = b64d(txt);
      if ((await roomIdOf(raw)) !== R.id) return;
      R.hostPub = await crypto.subtle.importKey('raw', raw, ec, false, ['verify']);
      if (R.pending) { const p = R.pending; R.pending = null; onState(p.txt, p.retained, p.at) }
    } catch (e) { }
  } else if (sub === 'state') {
    if (R.mode !== 'guest' || !txt) return;
    if (!R.hostPub) { R.pending = { txt, retained, at }; return }
    onState(txt, retained, at);
  } else if (sub.startsWith('who/')) {
    const cid = sub.slice(4); if (!txt) { R.roster.delete(cid); render(); return }
    try { const w = JSON.parse(txt); R.roster.set(cid, { n: String(w.n || 'Listener').slice(0, 32), c: /^#[0-9a-f]{6}$/i.test(w.c) ? w.c : COLORS[0], r: w.r === 'host' ? 'host' : 'guest' }) } catch (e) { }
    render();
  } else if (sub === 'heart') {
    try { const h = JSON.parse(txt); if (typeof h.to === 'string') { R.hearts.set(h.to, (R.hearts.get(h.to) || 0) + 1); render(); floatHeart() } } catch (e) { }
  } else if (sub.startsWith('play/')) onPlay(sub.slice(5), txt, at);
}
async function onState(txt, retained, at) {
  const d = await unseal(txt); if (!d || typeof d.ts !== 'number' || d.ts < R.lastTs) return;
  R.lastTs = d.ts;
  if (!retained) { R.offs.push(at - d.ts); if (R.offs.length > 15) R.offs.shift(); R.heard = at }
  R.state = d;
  render();
  if (R.follow) apply();
}
// Host clock to local clock: the smallest (arrival - sent) seen recently, i.e. clock difference plus the quickest trip.
const offset = () => R.offs.length ? Math.min(...R.offs) : 150;
const fresh = () => R.state && R.state.on && (Date.now() - offset() - R.state.ts) < STALE;
function expected() { const d = R.state; return d.pl ? d.pos + (Date.now() - offset() - d.ts) / 1000 * d.sp : d.pos }

/* ---------- listener: follow the host's playlist ---------- */
function trackOf(d) {
  if (!d || !d.tr) return null;
  const ai = A.I.albums.findIndex(a => a.path === d.tr.p); if (ai < 0) return null;
  const k = A.I.albums[ai].tracks.findIndex(t => t.f === d.tr.f); if (k < 0) return null;
  return { ai, k, t: A.I.albums[ai].tracks[k] };
}
async function apply() {
  const P = A.P, d = R.state;
  if (!fresh() || !d.tr) { if (P.playing) A.pause(); return }
  const tk = trackOf(d);
  if (!tk || !A.open(tk.t)) { if (P.playing) A.pause(); A.say('The host is playing a piece that only plays on the Piano Player box.'); return }
  if (Math.abs(P.speed - d.sp) > .001) A.setSpeed(d.sp);
  const cur = P.queue[P.qi], key = tk.ai + ':' + tk.k;
  if (!(cur && cur.a === tk.ai && cur.k === tk.k && P.song)) {
    if (R.loading === key) return;
    R.loading = key; P.queue = [{ a: tk.ai, k: tk.k, t: tk.t }];
    try { await A.playItem(0, () => Math.max(0, expected())) } finally { R.loading = '' }
    if (R.follow && R.state && !R.state.pl && P.playing) A.pause();
    return;
  }
  if (!d.pl) { if (P.playing) A.pause(); P.pos = d.pos; A.showTime(d.pos); return }
  const want = expected();
  if (want > P.song.dur + .5) return;
  if (!P.playing) { if (await A.readySound()) A.startAt(Math.max(0, expected())); return }
  if (Math.abs(A.songNow() - want) > RESYNC) A.startAt(want);
}
function watch() {
  if (R.mode !== 'guest') return;
  if (R.follow && R.state && !fresh() && A.P.playing) A.pause();
  render();
}
async function tuneIn() {
  R.follow = true; A.P.follow = true;
  await liveReady();
  render(); if (R.state) apply();
}
function tuneOut(msg) { R.follow = false; A.P.follow = false; A.pause(); stopLive(); render(); if (msg) A.say(msg) }

/* ---------- host: tell the room what is playing ---------- */
function queueState() { clearTimeout(R.sendT); R.sendT = setTimeout(sendState, 60) }
async function sendState() {
  if (R.mode !== 'host' || !R.c) return;
  const P = A.P, it = P.queue[P.qi], a = it && A.I.albums[it.a], t = a && a.tracks[it.k];
  const live = R.share && t && A.open(t) && P.song;   // pieces shared for the box only are never sent
  const d = {
    v: 1, on: true, ts: Date.now(), seq: ++R.seq, hc: R.cid, name: R.roomName, host: R.name, jam: R.jam, kb: !!R.midiIn,
    tr: live ? { p: a.path, f: t.f, t: t.t, al: a.album, co: A.comp(a.composer).full || a.composer } : null,
    pos: live ? +A.songNow().toFixed(3) : 0, pl: !!(live && P.playing), sp: P.speed,
  };
  try { pub('state', await seal(d), true) } catch (e) { }
  if (R.share && t && !A.open(t)) note('This piece is shared for the box only, so the room does not hear it.');
}

/* ---------- keyboard notes, both ways ---------- */
async function midiAccess() {
  if (!navigator.requestMIDIAccess) return null;
  if (!A.P.midi) await A.findMidi();
  return A.P.midi;
}
async function pickInput(id) {
  if (R.midiIn) R.midiIn.onmidimessage = null;
  R.midiIn = null; R.inId = '';
  if (!id) { if (R.mode === 'host') queueState(); return }
  const acc = await midiAccess(); const inp = acc && acc.inputs.get(id); if (!inp) return;
  R.midiIn = inp; R.inId = id;
  inp.onmidimessage = e => {
    const [b0, n = 0, v = 0] = e.data, k = b0 & 0xF0;
    if (!(k === 0x90 || k === 0x80 || (k === 0xB0 && (n === 64 || n === 66 || n === 67)))) return;
    R.buf.push([Math.round(performance.timeOrigin + e.timeStamp), k, n, v]);
    if (k !== 0xB0) light(R.cid, n, k === 0x90 && v > 0);
    if (!R.ft) R.ft = setTimeout(flush, 40);
  };
  if (R.mode === 'host') queueState();
}
async function flush() {
  R.ft = null; if (!R.buf.length || !R.c) { R.buf = []; return }
  const ev = R.buf.splice(0, 96), t0 = ev[0][0];
  const m = { f: Date.now(), t: t0, e: ev.map(([t, k, n, v]) => [t - t0, k, n, v]) };
  if (R.mode === 'host') pub('play/' + R.cid, await seal(m));
  else if (R.state && R.state.jam) pub('play/' + R.cid, JSON.stringify(m));
  if (R.buf.length) R.ft = setTimeout(flush, 20);
}
async function onPlay(cid, txt, at) {
  if (cid === R.cid || R.muted.has(cid) || !txt) return;
  let m = null;
  if (cid === hostCid()) { if (R.mode === 'guest') m = await unseal(txt) }
  else if (R.mode === 'host' ? R.jam : R.state && R.state.jam) { try { m = JSON.parse(txt) } catch (e) { } }
  if (!m || !Array.isArray(m.e) || m.e.length > 96 || typeof m.t !== 'number' || typeof m.f !== 'number') return;
  const w = (R.po[cid] ||= []); w.push(at - m.f); if (w.length > 20) w.shift();
  const off = Math.min(...w);
  const hear = R.mode === 'host' || R.follow;
  for (const x of m.e) {
    if (!Array.isArray(x) || x.length !== 4) continue;
    const [dt, k, n, v] = x.map(Number);
    if (!(k === 0x90 || k === 0x80 || k === 0xB0)) continue;
    const delay = m.t + dt + off + BUF - Date.now();
    if (hear) playLive(cid, k, clampN(n), clampN(v), delay);
    if (k !== 0xB0) setTimeout(() => light(cid, n, k === 0x90 && v > 0), Math.max(0, delay));
  }
}
function curInst() {
  const P = A.P;
  const i = P.out === 'piano' ? P.piano : P.out === 'sf2' ? P.sf2 : P.gm.get(0);
  if (!i) liveReady(); return i;
}
async function liveReady() {
  const P = A.P;
  try {
    if (P.out.startsWith('midi:')) return;
    await A.audio();
    if (P.out === 'piano' && !P.piano) P.piano = P.smplr.SplendidGrandPiano(P.ctx, { destination: P.gain, storage: A.store() });
    if (P.out === 'gm' && !P.gm.has(0)) P.gm.set(0, P.smplr.Soundfont(P.ctx, { instrument: A.GM[0], kit: 'FluidR3_GM', destination: P.gain, storage: A.store() }));
    const i = P.out === 'piano' ? P.piano : P.out === 'gm' ? P.gm.get(0) : null;
    if (i) await i.load;
  } catch (e) { }
}
function playLive(cid, k, n, v, delay) {
  const P = A.P, on = k === 0x90 && v > 0, note = clampN(n + P.key);
  if (on && delay < -250) return;                          // far too late: skip the note
  const d = Math.max(0, delay);
  if (P.out.startsWith('midi:')) {
    const o = P.midiOut; if (!o) return; const at = performance.now() + d;
    if (k === 0xB0) o.send([0xB0, n, v], at); else o.send(on ? [0x90, note, Math.round(v * P.vol) || 1] : [0x80, note, 0], at);
    return;
  }
  const inst = curInst(); if (!inst || !P.ctx) return;
  const when = P.ctx.currentTime + d / 1000, id = cid + ':' + n, S = (R.sus[cid] ||= { down: false, held: new Set() });
  const end = key => { const f = R.held.get(key); if (f) { try { f(when) } catch (e) { } R.held.delete(key) } };
  if (k === 0xB0) {
    if (n !== 64) return;
    S.down = v >= 64; if (!S.down) { for (const key of S.held) end(key); S.held.clear() }
  } else if (on) {
    end(id); S.held.delete(id);
    try { R.held.set(id, inst.start({ note, velocity: v, time: when })) } catch (e) { }
  } else if (S.down) S.held.add(id); else end(id);
}
function stopLive() { for (const f of R.held.values()) try { f() } catch (e) { } R.held.clear(); R.sus = {} }

/* ---------- on-screen keyboard ---------- */
const BLACK = new Set([1, 3, 6, 8, 10]);
function light(cid, n, on) {
  const m = R.lit; if (on) m.set(n, cid); else if (m.get(n) === cid) m.delete(n);
  if (!R.raf) R.raf = requestAnimationFrame(drawKeys);
}
function drawKeys() {
  R.raf = 0; const cv = $('#kb'); if (!cv || cv.hidden) return;
  const w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const css = getComputedStyle(document.documentElement), line = css.getPropertyValue('--line'), ink = '#f3e8d2';
  const whites = []; for (let n = 21; n <= 108; n++) if (!BLACK.has(n % 12)) whites.push(n);
  const kw = w / whites.length, pos = {};
  whites.forEach((n, i) => pos[n] = i * kw);
  const col = n => { const c = R.lit.get(n); if (!c) return null; return c === R.cid ? R.color : (R.roster.get(c) || {}).c || COLORS[0] };
  whites.forEach(n => { g.fillStyle = col(n) || ink; g.fillRect(pos[n] + .5, 0, kw - 1, h); g.strokeStyle = line; g.strokeRect(pos[n] + .5, 0, kw - 1, h) });
  for (let n = 21; n <= 108; n++) if (BLACK.has(n % 12)) { const x = pos[n - 1] + kw * .65; g.fillStyle = col(n) || '#1a0d10'; g.fillRect(x, 0, kw * .7, h * .62) }
}

/* ---------- the room bar and the room window ---------- */
function note(t) { R.msg = t || ''; for (const m of document.querySelectorAll('#roomMsg,#roomMsg2')) m.textContent = R.msg }
function nowPlaying() {
  if (R.mode === 'host') {
    const P = A.P, it = P.queue[P.qi], a = it && A.I.albums[it.a], t = a && a.tracks[it.k];
    if (!R.share) return 'Not sharing the player right now';
    if (t && P.song) return A.open(t) ? `${t.t} · ${a.album}${P.playing ? '' : ' (paused)'}` : `${t.t} is for the box only, so the room hears silence`;
    return R.midiIn ? 'Your keyboard' : 'Nothing yet: play a piece or your keyboard';
  }
  const d = R.state;
  if (!d) return R.c ? 'Waiting for the host…' : '';
  if (!d.on) return 'The host has closed the room';
  if (!fresh()) return 'The host is away. The room plays again when they do';
  if (d.tr) return `${d.tr.t} · ${d.tr.al}${d.pl ? '' : ' (paused)'}`;
  return d.kb ? 'Live from the host\'s keyboard' : 'Waiting for the host to play';
}
function render() {
  const bar = $('#roomBar'); if (!bar) return;
  bar.hidden = !R.mode;
  if (!R.mode) return;
  const host = R.mode === 'host', d = R.state;
  const title = host ? (R.roomName || `${R.name}'s room`) : (d && d.name) || (d && d.host ? `${d.host}'s room` : 'Live room');
  const others = [...R.roster.entries()].filter(([cid, w]) => w.r !== 'host' && cid !== hostCid());
  const n = others.length, hh = R.hearts.get(hostCid()) || 0;
  const jam = host ? R.jam : d && d.jam;
  $('#roomTop').innerHTML = `<span class="live${(host || fresh()) ? ' on' : ''}">LIVE</span>
   <div class="rt"><b>${esc(title)}</b><span class="meta">${host ? 'Your room' : 'Hosted by ' + esc((d && d.host) || '…')} · ${n} ${n === 1 ? 'listener' : 'listeners'}${hh ? ` · ${hh} ♥` : ''}</span></div>
   <div class="rnp"><span class="meta">Now playing</span><b>${esc(nowPlaying())}</b></div>
   <div class="racts">${host ? `<button class="b pri" data-room="copy">Copy link</button>` :
      `${R.follow ? '<button class="b" data-room="out">Tune out</button>' : `<button class="b pri" data-room="in"${R.c ? '' : ' disabled'}>▶ Tune in</button>`}<button class="b" data-room="heart" aria-label="Send the host a heart" title="Send the host a heart">♥</button>`}
    <button class="b" data-room="open">${host ? 'Room settings' : 'Room'}</button></div>`;
  const ppl = [...R.roster.entries()].sort(([, a], [, b]) => (b.r === 'host') - (a.r === 'host'));
  $('#roster').innerHTML = ppl.map(([cid, w]) => `<span class="who${R.muted.has(cid) ? ' muted' : ''}"><i style="background:${esc(w.c)}"></i>${esc(w.n)}${cid === R.cid ? ' (you)' : ''}${w.r === 'host' ? ' <small>host</small>' : ''}${R.hearts.get(cid) ? ` <small>${R.hearts.get(cid)} ♥</small>` : ''}${cid !== R.cid && (w.r === 'host' || jam) ? ` <button data-mute="${esc(cid)}" aria-label="${R.muted.has(cid) ? 'Unmute' : 'Mute'} ${esc(w.n)}">${R.muted.has(cid) ? 'Unmute' : 'Mute'}</button>` : ''}</span>`).join('');
  $('#kb').hidden = !(host ? (R.midiIn || R.jam) : d && (d.kb || d.jam));
  note(R.msg); drawKeys();
}
let dlgOpen = false;
async function dialog(show) {
  const dl = $('#roomDlg'); if (!dl) return;
  if (show) dlgOpen = true;
  if (!dlgOpen) return;
  const host = R.mode === 'host', d = R.state, jam = host ? R.jam : d && d.jam;
  const acc = A.P.midi, ins = acc ? [...acc.inputs.values()] : [];
  const inSel = `<select id="rIn" ${!host && !jam ? 'disabled' : ''}><option value="">Off</option>${ins.map(i => `<option value="${esc(i.id)}"${i.id === R.inId ? ' selected' : ''}>${esc(i.name || 'MIDI keyboard')}</option>`).join('')}<option value="scan">${acc ? (ins.length ? 'Look again for keyboards' : 'No keyboards found. Look again') : 'Find my MIDI keyboard…'}</option></select>`;
  let h;
  if (!R.mode) h = `<h2>Live room</h2>
   <p>Play pieces from the library, or your own keyboard, and everyone with your room's link hears them in time with you, on this page's piano or on their own digital piano.</p>
   <label>Room name <input id="rTitle" maxlength="40" placeholder="${esc(R.name)}'s room" value="${esc(R.roomName)}"></label>
   <label>Your name <input id="rMe" maxlength="32" value="${esc(R.name)}"></label>
   <div class="row"><button class="b pri" data-room="start">Start my room</button></div>
   <hr><label>Join a room <input id="rJoin" placeholder="Paste the room's link or code"></label>
   <div class="row"><button class="b" data-room="join">Join</button></div>
   <p class="small">Rooms pass messages through a free public relay (${BROKER_NAME.h}, or ${BROKER_NAME.e} if it is busy). Only the piece, its position and keyboard notes go through it, never sound, and anyone who has a room's link can listen. Pieces shared with permission for the Piano Player box are never sent.</p>`;
  else if (host) h = `<h2>Your room is open</h2>
   <label>Link for listeners <span class="row"><input id="rLink" readonly value="${esc(link())}"><button class="b pri" data-room="copy">Copy</button>${navigator.share ? '<button class="b" data-room="share">Share</button>' : ''}</span></label>
   <label class="ck"><input type="checkbox" id="rShare" ${R.share ? 'checked' : ''}> Share what I play on this page</label>
   <label>Play live from my MIDI keyboard ${inSel}</label>
   <label class="ck"><input type="checkbox" id="rJam" ${R.jam ? 'checked' : ''}> Let listeners play along on their keyboards</label>
   <label>Room name <input id="rTitle" maxlength="40" placeholder="${esc(R.name)}'s room" value="${esc(R.roomName)}"></label>
   <label>Your name <input id="rMe" maxlength="32" value="${esc(R.name)}"></label>
   <p class="small">Notes take a moment to travel, usually well under half a second, so listeners hear you a little later than you play. Playing along works best taking turns.</p>
   <div class="row"><button class="b danger" data-room="close">Close the room</button><button class="b" data-room="newcode" title="Your next room gets a new link, and the old link stops working">New room link</button></div>`;
  else h = `<h2>${esc((d && d.name) || 'Live room')}</h2>
   <p>Pick where the music plays under Sound at the bottom of the page: this page's piano, or your own digital piano through a USB or Bluetooth MIDI connection (Chrome or Edge on a computer, or Chrome on Android).</p>
   <label>Your name <input id="rMe" maxlength="32" value="${esc(R.name)}"></label>
   <label>Play along on my MIDI keyboard ${inSel}</label>
   ${jam ? '' : '<p class="small">The host has not opened the room for playing along.</p>'}
   <div class="row"><button class="b danger" data-room="leave">Leave the room</button></div>`;
  dl.innerHTML = `<form method="dialog" class="rd">${h}<div class="row end"><button class="b" value="done">Done</button></div><div class="small err" id="roomMsg2">${esc(R.msg)}</div></form>`;
  if (!dl.open) dl.showModal();
}
async function onDialogInput(e) {
  const t = e.target;
  if (t.id === 'rMe') { R.name = t.value.trim().slice(0, 32) || R.name; ls('ppRoomMe', R.name); announce(); if (R.mode === 'host') queueState(); render() }
  else if (t.id === 'rTitle') { R.roomName = t.value.trim().slice(0, 40); ls('ppRoomTitle', R.roomName); if (R.mode === 'host') queueState(); render() }
  else if (t.id === 'rShare') { R.share = t.checked; queueState(); render() }
  else if (t.id === 'rJam') { R.jam = t.checked; queueState(); render() }
  else if (t.id === 'rIn') {
    if (t.value === 'scan') { await midiAccess(); dialog(); return }
    await pickInput(t.value); render();
  }
}
function parseJoin(v) {
  v = String(v || '').trim(); const m = /#room\/([A-Za-z0-9_-]{16})(?:\.([a-z]))?/.exec(v) || /^([A-Za-z0-9_-]{16})(?:\.([a-z]))?$/.exec(v);
  return m ? { id: m[1], b: m[2] || 'h' } : null;
}
async function act(a) {
  if (a === 'start') { R.roomName = ($('#rTitle') || {}).value?.trim() || R.roomName; R.name = ($('#rMe') || {}).value?.trim() || R.name; ls('ppRoomMe', R.name); ls('ppRoomTitle', R.roomName); await startHost(false) }
  else if (a === 'newcode') { if (confirm('Make a new room link? The old link stops working.')) await startHost(true) }
  else if (a === 'join') { const j = parseJoin(($('#rJoin') || {}).value); if (!j) { note('That does not look like a room link.'); dialog(); return } $('#roomDlg').close(); dlgOpen = false; history.replaceState(null, '', '#room/' + j.id + (j.b === 'h' ? '' : '.' + j.b)); await join(j.id, j.b) }
  else if (a === 'copy') { try { await navigator.clipboard.writeText(link()); note('Link copied. Send it to anyone you would like in the room.') } catch (e) { note('Copy the link from Room settings.') } render(); dialog() }
  else if (a === 'share') { try { await navigator.share({ title: 'Live room', text: 'Listen with me on the Piano Player library', url: link() }) } catch (e) { } }
  else if (a === 'close' || a === 'leave') { $('#roomDlg').close(); dlgOpen = false; await leave() }
  else if (a === 'in') tuneIn();
  else if (a === 'out') tuneOut();
  else if (a === 'heart') { pub('heart', JSON.stringify({ to: hostCid(), from: R.cid })) }
  else if (a === 'open') dialog(true);
}
function floatHeart() {
  const b = document.querySelector('#roomBar'); if (!b) return;
  const s = document.createElement('span'); s.className = 'fheart'; s.textContent = '♥'; s.style.left = (40 + Math.random() * 50) + '%';
  b.appendChild(s); setTimeout(() => s.remove(), 1600);
}

/* ---------- start ---------- */
export function init(api) {
  A = api;
  A.hooks.change = () => { if (R.mode === 'host') { queueState(); render() } };
  A.hooks.ended = () => { };
  A.hooks.manual = kind => {
    if (R.mode !== 'guest' || !R.follow) return false;
    if (kind === 'seek' || kind === 'speed') { A.say('The host sets the place and the speed while you are tuned in.'); return true }
    tuneOut(kind === 'pp' ? '' : 'You tuned out of the room to play this yourself. Tune in again any time.');
    return kind === 'pp';
  };
  $('#roomBtn').onclick = () => dialog(true);
  $('#roomBar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.room) act(b.dataset.room);
    else if (b.dataset.mute) { const c = b.dataset.mute; R.muted.has(c) ? R.muted.delete(c) : R.muted.add(c); render() }
  });
  const dl = $('#roomDlg');
  dl.addEventListener('click', e => { const b = e.target.closest('button[data-room]'); if (b) { e.preventDefault(); act(b.dataset.room) } });
  dl.addEventListener('change', onDialogInput);
  dl.addEventListener('close', () => { dlgOpen = false });
  addEventListener('resize', () => drawKeys());
  addEventListener('pagehide', () => { if (R.c) pub('who/' + R.cid, '', true) });
  const fromHash = () => { const j = parseJoin(decodeURIComponent(location.hash)); if (j && !(R.mode === 'host' && R.id === j.id)) join(j.id, j.b) };
  addEventListener('hashchange', fromHash); fromHash();
  // Keep the bar's "now playing" and listener count current.
  setInterval(() => { if (R.mode) render() }, 3000);
}
