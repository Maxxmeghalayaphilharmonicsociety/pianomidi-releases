// Live room for the online library page.
//
// The host plays pieces from the library (and, if they like, their own MIDI keyboard) and
// everyone in the room hears the same music in time, on this page's piano or on their own
// digital piano. No sound is sent: only which piece is playing, where it is, and the notes
// played on a keyboard. Each listener's browser plays them on the Sound they picked.
//
// Messages pass through free public Nostr relays over secure WebSockets (port 443, no
// account). Every message is signed. The room's code is the start of the host's public key,
// so listeners only follow the host's own messages.
import { generateSecretKey, getPublicKey, finalizeEvent, verifyEvent } from 'https://cdn.jsdelivr.net/npm/nostr-tools@2.26.1/lib/esm/pure.js/+esm';
import * as nip44 from 'https://cdn.jsdelivr.net/npm/nostr-tools@2.26.1/lib/esm/nip44.js/+esm';
import { BOX_COVERS } from './box-covers.js?v=1';
import { fromHex, sha256, verify } from './schnorr.js?v=1';

const RELAYS = ['wss://nos.lol', 'wss://relay.damus.io', 'wss://relay.primal.net'];
const K_STATE = 30078;      // the room's latest state, kept by the relays for late joiners
const K_LIVE = 20078;       // passing messages (heartbeat, notes, presence, hearts), not kept
const CODE = 20;            // hex characters of the host's key in the room code
const BUF = 350;            // ms of buffer for keyboard notes when listeners play along (short, for playing together)
const PERF = 1500;          // ms of buffer for the host's keyboard when nobody plays along (smooth, for a performance)
const STREAM_BUF = 4500;    // ms of buffer for a piece the box streams note by note (2.3.60): its batches come a few seconds apart
const RESYNC = 1.2;         // seconds a listener may drift from the host before it starts again at the host's place;
                            // a smaller drift is eased back while the piece keeps playing, so no note is cut
const STALE = 9000;
const LIST_TAG = 'mps-pianoroom';   // every open room's kept state carries it, so listeners can find rooms         // ms without word from the host before the room counts as quiet
const COLORS = ['#e9cf7a', '#f08a7e', '#7ec8f0', '#a6e08a', '#d9a0f0', '#f0b46e', '#6ee0c8', '#f07eb8'];
const NAMES_A = ['Allegro', 'Dolce', 'Vivace', 'Largo', 'Presto', 'Cantabile', 'Grazioso', 'Maestoso', 'Andante', 'Scherzo'];
const NAMES_B = ['Hornbill', 'Orchid', 'Cloud', 'Pine', 'Lark', 'River', 'Robin', 'Rain', 'Moss', 'Falls'];

const hex = u => [...u].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = s => Uint8Array.from(s.match(/../g), h => parseInt(h, 16));
const pick = a => a[Math.floor(Math.random() * a.length)];
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch (e) { return null } };
const clampN = n => Math.min(127, Math.max(0, n | 0));

let A;                      // the page: player, library and helpers (see app.js)
const $ = s => document.querySelector(s);
const R = {
  mode: '', code: '', sk: generateSecretKey(), pk: '', hostPk: '',
  name: (ls('ppRoomMe') || `${pick(NAMES_A)} ${pick(NAMES_B)}`).slice(0, 32),
  color: ls('ppRoomColor') || pick(COLORS), roomName: ls('ppRoomTitle') || '',
  state: null, lastTs: 0, so: { s: [], off: null }, follow: false, loading: '', share: true, jam: false,
  roster: new Map(), muted: new Set(), hearts: new Map(),
  midiIn: null, inId: '', buf: [], ft: null, clk: {}, held: new Map(), sus: {}, lit: new Map(), keyAt: 0, hostKeysAt: 0,
  trail: [], lag: {}, seenB: {}, got: {}, files: new Map(), fparts: {}, wholeKey: '',   // live keys for the full-screen piano roll; extra wait per player whose notes came late
  timers: [], sendT: null, msg: '', raf: 0,
};
R.pk = getPublicKey(R.sk);
ls('ppRoomColor', R.color);
const tag = () => 'mps-pianoroom-' + R.code;
const link = () => location.origin + location.pathname + '#room/' + R.code;
const hostPk = () => R.mode === 'host' ? R.pk : R.hostPk;
const esc = s => A.esc(s);

/* ---------- a piano box needed to play ---------- */
// Only a registered Piano Player box can host a room; everyone else listens. The lesson server holds the registered boxes'
// public keys and whether live rooms ask for one; the owner registers boxes and switches that in the app. A box's room
// says which box it is (bk) and carries that box's signature of the room's key (bs), firmware 2.3.68 or later. While the
// owner hasn't switched it on, nothing is asked for and this page can host and play along as before.
const REGISTRY = 'https://pianoroom-relay.pianoroom-relay.workers.dev/boxes';
const BOX = { keys: new Set(), sure: new Set() };
const boxOnly = () => BOX.keys.size > 0;
async function loadBoxes() {
  let o = null;
  try {
    o = await (await fetch(REGISTRY, { signal: AbortSignal.timeout(4000) })).json();
    if (!Array.isArray(o.boxes)) throw new Error('no list');
    localStorage.ppBoxes = JSON.stringify(o);
  } catch (e) {        // out of reach: as it was last time
    console.warn('registered boxes', e);
    try { o = JSON.parse(localStorage.ppBoxes) } catch (_) { o = null }
  }
  BOX.keys = new Set(o && o.rooms ? o.boxes.filter(k => /^[0-9a-f]{64}$/.test(k)) : []);
}
// Whether the room with this key belongs to a registered box, as its state says.
async function ofBox(pk, d) {
  if (!boxOnly() || BOX.sure.has(pk)) return true;
  if (!BOX.keys.has(d.bk) || !/^[0-9a-f]{128}$/.test(d.bs || '')) return false;
  const ok = await verify(fromHex(d.bk), await sha256('pianobox-room:' + pk), fromHex(d.bs));
  if (ok) BOX.sure.add(pk);
  return ok;
}
const NO_BOX = 'This room isn\'t hosted by a registered Piano Player box, so it can\'t be played here.';

/* ---------- relays: a small client for a few public Nostr relays ---------- */
const NET = { socks: new Map(), subs: new Map(), seen: new Set() };
function openRelays() {
  for (const url of RELAYS) {
    const r = { url, ok: false, ws: null, t: null };
    const go = () => {
      let ws; try { ws = new WebSocket(url) } catch (e) { return }
      r.ws = ws;
      ws.onopen = () => { r.ok = true; for (const [id, f] of NET.subs) ws.send(JSON.stringify(['REQ', id, ...f])); onNet() };
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data) } catch (x) { return } if (m[0] === 'EVENT' && m[2]) gotEvent(m[2]); else if (m[0] === 'OK' && m[2] === false) console.warn(url, m[3]) };
      ws.onclose = () => { r.ok = false; onNet(); if (NET.socks.get(url) === r) r.t = setTimeout(go, 3000) };
      ws.onerror = () => { };
    };
    NET.socks.set(url, r); go();
  }
}
function closeRelays() {
  const socks = [...NET.socks.values()];
  NET.socks.clear(); NET.subs.clear(); NET.seen.clear();
  for (const r of socks) { clearTimeout(r.t); try { r.ws && r.ws.close() } catch (e) { } }
}
const relaysUp = () => [...NET.socks.values()].filter(r => r.ok).length;
function subscribe(id, ...filters) {
  NET.subs.set(id, filters);
  for (const r of NET.socks.values()) if (r.ok) r.ws.send(JSON.stringify(['REQ', id, ...filters]));
}
function send(kind, content, tags = []) {
  const ev = finalizeEvent({ kind, created_at: Math.floor(Date.now() / 1000), tags: [['t', tag()], ...tags], content: JSON.stringify(content) }, R.sk);
  NET.seen.add(ev.id);
  const s = JSON.stringify(['EVENT', ev]);
  for (const r of NET.socks.values()) if (r.ok) try { r.ws.send(s) } catch (e) { }
}
const live = m => send(K_LIVE, m);
let netWas = -1;
function onNet() {
  const n = relaysUp();
  if (n && netWas === 0) { announce(); if (R.mode === 'host') storeState() }
  if (!n && R.mode && netWas > 0) note('Reconnecting to the room…'); else if (netWas === 0 && n && R.msg === 'Reconnecting to the room…') note('');
  netWas = n; render();
}
function gotEvent(ev) {
  const at = Date.now(), atM = mono();
  if (!ev || typeof ev.id !== 'string' || NET.seen.has(ev.id)) return;
  NET.seen.add(ev.id); if (NET.seen.size > 5000) NET.seen = new Set([...NET.seen].slice(-2000));
  if (!verifyEvent(ev)) return;
  let m; try { m = JSON.parse(ev.content) } catch (e) { return }
  if (!m || typeof m !== 'object') return;
  if (ev.kind === K_STATE && m.k === 'fl') { if (R.mode === 'guest' && ev.pubkey.startsWith(R.code) && (!boxOnly() || BOX.sure.has(ev.pubkey))) onWholePart(m); return }
  if (ev.kind === K_STATE) { if (R.mode === 'guest' && ev.pubkey.startsWith(R.code)) keptState(ev.pubkey, m, at); return }
  if (ev.kind !== K_LIVE || ev.pubkey === R.pk) return;
  const from = ev.pubkey;
  if (m.k === 'st') { if (R.mode === 'guest' && from.startsWith(R.code) && (!boxOnly() || BOX.sure.has(from))) onState(from, m, false, at) }
  else if (m.k === 'who') {
    const was = R.roster.get(from);
    // someone new, or someone who just started playing: say who we are now, so they needn't wait for our next hello
    // In a big room only some of us answer a newcomer (players always do), or one join would bring a flood of hellos.
    const answer = amPlayer() || m.p === 1 || Math.random() < 15 / Math.max(15, R.roster.size);
    if ((!was || was.p !== (m.p === 1)) && answer && Date.now() - (R.helloAt || 0) > 1500) { R.helloAt = Date.now(); setTimeout(announce, 300 + Math.random() * 700) }
    // i: seconds until their next hello (older pages send none and say hello every 10 s)
    const gap = Math.min(300, Math.max(10, Number(m.i) || 10));
    R.roster.set(from, { n: String(m.n || 'Listener').slice(0, 32), c: /^#[0-9a-f]{6}$/i.test(m.c) ? m.c : COLORS[0], seen: at, p: m.p === 1, life: Math.max(25000, gap * 2500) });
    rtcTick();
    render();
  } else if (m.k === 'bye') { R.roster.delete(from); render() }
  else if (m.k === 'heart') { if (typeof m.to === 'string' && (R.mode === 'host' ? R.jam : R.state && R.state.jam)) { R.hearts.set(m.to, (R.hearts.get(m.to) || 0) + 1); render(); floatHeart() } }
  else if (m.k === 'play') { if (!boxOnly() || BOX.sure.has(from)) onPlay(from, m, atM, false) }
  else if (m.k === 'rtc') onRtc(from, m);
}
// Hellos: everyone in the room hears everyone's hello, so the more people, the less often each of us says it.
// About two hellos a second for the whole room at most (10 s each with up to 20 people, 100 s each with 200).
// Players keep 10 s, since play-along needs to know quickly who is still there.
const helloGap = () => amPlayer() ? 10 : Math.min(120, Math.max(10, Math.round((R.roster.size + 1) / 2)));
// Each hello also sets the time of the next one, so a change (starting to play, say) restarts the count.
function announce() {
  clearTimeout(R.helloT); if (!R.mode) return;
  R.helloGap = helloGap(); live({ k: 'who', n: R.name, c: R.color, p: amPlayer() ? 1 : 0, i: R.helloGap });
  R.helloT = setTimeout(announce, R.helloGap * 1000 * (0.85 + Math.random() * 0.3));
}

/* ---------- playing along: direct links between players (WebRTC) ---------- */
// When the host lets people play along, everyone who plays (a MIDI keyboard picked) links straight to the other
// players over WebRTC, so their notes take tens of milliseconds instead of a trip through the relays. Listeners and
// the Piano Player box stay on the relays, which also carry every note as a fallback (a note that came direct is not
// played twice). The relays introduce the players: offers, answers and network addresses go through them encrypted
// to the one player they are for (NIP-44), so nobody else can read anyone's address. Public STUN servers help two
// players find each other; some mobile networks don't allow a direct link, and then the relays carry the notes.
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const RTC = { peers: new Map(), keys: new Map(), cool: new Map(), st: {} };
const rst = k => { RTC.st[k] = (RTC.st[k] || 0) + 1 };
const DIRECT_BUF = 120;     // ms of buffer for notes that came over a direct link
const jamOn = () => R.mode === 'host' ? R.jam : !!(R.state && R.state.jam);
// A player: the host while people may play along (to hear them quickly), or anyone playing a MIDI keyboard then.
const amPlayer = () => !boxOnly() && !!R.mode && jamOn() && (R.mode === 'host' || !!R.midiIn);
const canRtc = () => typeof RTCPeerConnection !== 'undefined';
function ckey(pk) { let k = RTC.keys.get(pk); if (!k) { k = nip44.v2.utils.getConversationKey(R.sk, pk); RTC.keys.set(pk, k) } return k }
function sig(pk, o) { rst('sig'); try { live({ k: 'rtc', to: pk, x: nip44.v2.encrypt(JSON.stringify(o), ckey(pk)) }) } catch (e) { } }
function rtcDrop(pk, cool) {
  const p = RTC.peers.get(pk); if (!p) return;
  RTC.peers.delete(pk); try { p.dc && p.dc.close() } catch (e) { } try { p.pc.close() } catch (e) { }
  rst(cool ? 'dropCool' : 'drop'); if (cool) RTC.cool.set(pk, Date.now() + 20000);
  render();
}
function rtcClose() { for (const pk of [...RTC.peers.keys()]) rtcDrop(pk, false); RTC.keys.clear(); RTC.cool.clear() }
function rtcPeer(pk) {
  const pc = new RTCPeerConnection({ iceServers: ICE }), p = { pc, dc: null, open: false, cands: [], at: Date.now() };
  pc.onicecandidate = e => { if (e.candidate) sig(pk, { c: e.candidate.toJSON() }) };
  pc.onconnectionstatechange = () => { rst('st_' + pc.connectionState); if (['failed', 'closed'].includes(pc.connectionState)) rtcDrop(pk, true) };
  pc.ondatachannel = e => rtcChannel(pk, p, e.channel);
  RTC.peers.set(pk, p); return p;
}
function rtcChannel(pk, p, dc) {
  p.dc = dc;
  dc.onopen = () => { p.open = true; render() };
  dc.onclose = () => { p.open = false; rtcDrop(pk, true) };
  dc.onmessage = e => { let m; try { m = JSON.parse(e.data) } catch (x) { return } if (m && m.k === 'play') onPlay(pk, m, mono(), true) };
}
async function rtcCall(pk) {
  rst('call');
  const p = rtcPeer(pk);
  rtcChannel(pk, p, p.pc.createDataChannel('midi', { ordered: true }));
  try { await p.pc.setLocalDescription(await p.pc.createOffer()); sig(pk, { sdp: p.pc.localDescription }) } catch (e) { rtcDrop(pk, true) }
}
async function onRtc(from, m) {
  if (m.to !== R.pk || typeof m.x !== 'string') return; rst('in'); if (!amPlayer() || !canRtc()) return rst('inNotPlayer');
  const pl = R.roster.get(from); if (!pl || !pl.p) return rst('inUnknown');     // only players who said so in the room
  let o; try { o = JSON.parse(nip44.v2.decrypt(m.x, ckey(from))) } catch (e) { return }
  let p = RTC.peers.get(from);
  try {
    if (o.sdp && o.sdp.type === 'offer') {
      if (p) rtcDrop(from, false);
      p = rtcPeer(from);
      await p.pc.setRemoteDescription(o.sdp);
      for (const c of p.cands.splice(0)) await p.pc.addIceCandidate(c);
      await p.pc.setLocalDescription(await p.pc.createAnswer()); sig(from, { sdp: p.pc.localDescription });
    } else if (o.sdp && o.sdp.type === 'answer' && p) {
      await p.pc.setRemoteDescription(o.sdp);
      for (const c of p.cands.splice(0)) await p.pc.addIceCandidate(c);
    } else if (o.c && p) {
      if (p.pc.remoteDescription) await p.pc.addIceCandidate(o.c); else p.cands.push(o.c);
    }
  } catch (e) { rst('err') }
}
// Who to link with: every other player; the one with the smaller key calls.
function rtcTick() {
  if (!R.mode || !amPlayer() || !canRtc()) { if (RTC.peers.size) rtcClose(); return }
  const now = Date.now(), want = new Set([...R.roster.entries()].filter(([pk, w]) => w.p && pk !== R.pk).map(([pk]) => pk));
  for (const [pk, p] of [...RTC.peers]) if (!want.has(pk)) rtcDrop(pk, false); else if (!p.open && now - p.at > 15000) rtcDrop(pk, true);   // no link in 15 s: try again later
  for (const pk of want) if (!RTC.peers.has(pk) && R.pk < pk && !((RTC.cool.get(pk) || 0) > now)) rtcCall(pk);
}
const direct = pk => { const p = RTC.peers.get(pk); return !!(p && p.open) };
function expire() {
  const now = Date.now(); let ch = false;
  for (const [pk, w] of R.roster) if (now - w.seen > (w.life || 25000)) { R.roster.delete(pk); ch = true }
  if (ch) render();
}

/* ---------- keep the screen awake while in a room ---------- */
// Phones slow down or pause pages once the screen turns off. While you host or are tuned in,
// the page asks the browser to keep the screen on, and asks again whenever you come back to it.
let wake = null;
const wantAwake = () => R.mode === 'host' || (R.mode === 'guest' && R.follow);
async function keepAwake(on) {
  try {
    if (on && !wake && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener('release', () => { wake = null });
    } else if (!on && wake) { const w = wake; wake = null; await w.release() }
  } catch (e) { wake = null }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantAwake()) keepAwake(true) });

/* ---------- start, join, leave ---------- */
async function startHost(fresh) {
  if (boxOnly()) { ls('ppRoomHosting', ''); note('Only a Piano Player box can host a room.'); return }
  await leave(true);
  let sk = !fresh && ls('ppRoomSk');
  if (!sk || !/^[0-9a-f]{64}$/.test(sk)) { sk = hex(generateSecretKey()); ls('ppRoomSk', sk) }
  R.sk = unhex(sk); R.pk = getPublicKey(R.sk); R.code = R.pk.slice(0, CODE); R.mode = 'host';
  ls('ppRoomHosting', '1');   // a reload opens the room again (see init)
  openRelays();
  subscribe('live', { kinds: [K_LIVE], '#t': [tag()], since: Math.floor(Date.now() / 1000) - 5 });
  R.timers.push(setInterval(heartbeat, 2000), setInterval(expire, 5000), setInterval(storeState, 20000)); R.helloT = setTimeout(announce, 10000);
  keepAwake(true);
  try { await A.audio() } catch (e) { }
  note('Opening your room…'); render(); dialog();
  setTimeout(() => { if (R.mode !== 'host') return; announce(); storeState(); note(relaysUp() ? 'Your room is open. Share the link, then play any piece, or your keyboard.' : 'The relays are slow to answer. The room keeps trying.'); render(); dialog() }, 1500);
}
async function join(code) {
  if (R.mode === 'guest' && R.code === code) return;
  await leave(true);
  R.sk = generateSecretKey(); R.pk = getPublicKey(R.sk);
  R.mode = 'guest'; R.code = code;
  openRelays();
  subscribe('room', { kinds: [K_STATE], '#d': [tag()] }, { kinds: [K_LIVE], '#t': [tag()], since: Math.floor(Date.now() / 1000) - 5 });
  R.timers.push(setInterval(watch, 2000), setInterval(expire, 5000)); R.helloT = setTimeout(announce, 10000);
  note('Joining the room…'); render();
  if (ls('ppRoomTuned') === code) resumeTuneIn();
  setTimeout(() => { if (R.mode === 'guest') { announce(); if (R.msg === 'Joining the room…') note(relaysUp() ? '' : 'The relays are slow to answer. The room keeps trying.'); render() } }, 1500);
}
// After a reload the page tunes in again by itself. Browsers only let a page make sound after a tap or a key,
// so a digital piano (Web MIDI) plays straight away, and the page's own sound starts at the first tap anywhere.
async function resumeTuneIn() {
  R.follow = true; A.P.follow = true; keepAwake(true);
  const P = A.P;
  if (!P.out.startsWith('midi:')) {
    try { await A.audio() } catch (e) { }
    if (!P.ctx || P.ctx.state !== 'running') {
      note('Still tuned in. Tap anywhere on the page to hear the room again.');
      const go = async () => {
        removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true);
        try { await A.audio(); if (P.ctx && P.ctx.state !== 'running') await P.ctx.resume() } catch (e) { }
        if (R.msg.startsWith('Still tuned in')) note('');
        await liveReady(); if (R.follow && R.state) apply(); render();
      };
      addEventListener('pointerdown', go, true); addEventListener('keydown', go, true);
    }
  }
  await liveReady(); render(); if (R.state) apply();
}
async function leave(quiet) {
  if (!quiet) { ls('ppRoomTuned', ''); ls('ppRoomHosting', '') }
  for (const t of R.timers) clearInterval(t); R.timers = []; clearTimeout(R.sendT); clearTimeout(R.helloT);
  if (R.mode && relaysUp()) {
    if (R.mode === 'host') send(K_STATE, { v: 1, on: false, ts: Date.now(), name: R.roomName, host: R.name }, [['d', tag()], ['t', LIST_TAG]]);
    live({ k: 'bye' });
    await new Promise(r => setTimeout(r, 250));
  }
  rtcClose(); closeRelays(); keepAwake(false);
  if (R.follow) { R.follow = false; A.P.follow = false; A.pause() }
  pickInput('');
  Object.assign(R, { mode: '', code: '', hostPk: '', state: null, lastTs: 0, so: { s: [], off: null }, clk: {}, jam: false, lag: {}, seenB: {} });
  R.roster.clear(); R.hearts.clear(); R.lit.clear(); stopLive(); netWas = -1;
  if (!quiet) { note(''); if (location.hash.startsWith('#room/')) history.replaceState(null, '', location.pathname + location.search); render() }
}

/* ---------- listener: follow the host ---------- */
// The state the relays keep for late joiners; it alone says which box the room belongs to.
async function keptState(from, d, at) {
  const code = R.code;
  if (!boxOnly() || BOX.sure.has(from)) return onState(from, d, true, at);
  const ok = await ofBox(from, d);
  if (R.mode !== 'guest' || R.code !== code) return;
  if (ok) { if (R.msg === NO_BOX) note(''); onState(from, d, true, at) } else if (d.on) { note(NO_BOX); dialog() }
}
function onState(from, d, stored, at) {
  if (typeof d.ts !== 'number' || d.ts < R.lastTs) return;
  if (R.hostPk && from !== R.hostPk) return;          // one host per room
  R.hostPk = from; R.lastTs = d.ts;
  // The host's clock against ours: the smallest gap between a heartbeat's stamp and its arrival over the last five
  // minutes, followed a few milliseconds at a time. A short window let the measure jump each time its quickest sample
  // aged out, which moved the host's place, restarted the piece and cut off the notes that were sounding.
  if (!stored) {
    const S = R.so; S.s.push([at, at - d.ts]); while (S.s.length > 120 || (S.s.length > 5 && at - S.s[0][0] > 300000)) S.s.shift();
    let best = Infinity; for (const x of S.s) if (x[1] < best) best = x[1];
    if (S.off == null || Math.abs(best - S.off) > 2000) S.off = best; else S.off += Math.max(-30, Math.min(30, best - S.off));
  }
  if (R.state && R.state.kb && !d.kb) stopLive();     // the host stopped streaming their keyboard
  const jamWas = !!(R.state && R.state.jam);
  R.state = d;
  if (jamWas !== !!d.jam) { announce(); rtcTick() }   // play-along switched on or off by the host
  if (A.hostSound) A.hostSound(+d.ky || 0, d.lk == null ? -1 : +d.lk);   // the host's key change and instrument lock
  render();
  if (R.follow) apply();
}
// Host clock to local clock: the smallest (arrival - sent) seen recently, i.e. clock difference plus the quickest trip.
const offset = () => R.so.off == null ? 150 : R.so.off;
const fresh = () => !!(R.state && R.state.on && (Date.now() - offset() - R.state.ts) < STALE);
function expected() { const d = R.state; return d.pl ? d.pos + (Date.now() - offset() - d.ts) / 1000 * d.sp : d.pos }
function trackOf(d) {
  if (!d || !d.tr || typeof d.tr.p !== 'string') return null;
  const ai = A.I.albums.findIndex(a => a.path === d.tr.p); if (ai < 0) return null;
  const k = A.I.albums[ai].tracks.findIndex(t => t.f === d.tr.f); if (k < 0) return null;
  return { ai, k, t: A.I.albums[ai].tracks[k] };
}
async function apply() {
  const P = A.P, d = R.state;
  // Live from the host's keyboard and no piece playing: put away any piece from before, so the player and the
  // piano roll show the keys being played (a paused piece's roll hid them).
  // A picked file the box has sent whole (2.3.61): play our own copy at the box's place, like a library piece.
  const fl = d && d.bx && d.bx.fl && /^[0-9a-f]{16}$/.test(d.bx.fl.h) ? d.bx.fl : null;
  if (fresh() && fl && R.files.has(fl.h)) return applyWhole(d, fl);
  if (fl) wantWhole(fl);   // its notes still stream until every piece of the file is here
  const live = d && d.kb && !d.pl;
  if (!fresh() || !d.tr || live) { if (P.playing) A.pause(); if ((live || (fresh() && !d.tr && d.bx)) && P.song && R.follow) { A.stop(); P.song = null; A.markNow(); A.nowShow && A.nowShow() } return }
  const tk = trackOf(d);
  // Only pieces that are in the library and may be shared publicly are ever played.
  if (!tk || !A.open(tk.t)) { if (P.playing) A.pause(); A.say('The host is playing a piece that only plays on the Piano Player box.'); return }
  const sp = Math.min(1.5, Math.max(.5, +d.sp || 1));
  if (Math.abs(P.speed - sp) > .001) A.setSpeed(sp);
  const cur = P.queue[P.qi], key = tk.ai + ':' + tk.k;
  if (!(cur && cur.a === tk.ai && cur.k === tk.k && P.song)) {
    if (R.loading === key) return;
    R.loading = key; R.wholeKey = ''; P.queue = [{ a: tk.ai, k: tk.k, t: tk.t }];
    try { await A.playItem(0, () => Math.max(0, expected())) } finally { R.loading = '' }
    if (R.follow && R.state && !R.state.pl && P.playing) A.pause();
    return;
  }
  return follow(d);
}
// Keep the piece that plays here at the host's place: pause and seek with them, ease small drifts back.
async function follow(d) {
  const P = A.P;
  if (!d.pl) { if (P.playing) A.pause(); P.pos = d.pos; A.showTime(d.pos); return }
  const want = expected();
  if (want > P.song.dur + .5) return;
  if (!P.playing) { if (await A.readySound()) A.startAt(Math.max(0, expected())); return }
  const diff = want - A.songNow();
  const F = (R.dbg ||= {}); F.diff = Math.round(diff * 1000); F.so = Math.round(offset());
  if (Math.abs(diff) > RESYNC) { F.restart = (F.restart || 0) + 1; A.startAt(want) }
  else if (Math.abs(diff) > .02) F.nudge = (F.nudge || 0) + 1, A.nudge(Math.max(-.05, Math.min(.05, diff / 4)));   // ease back into step
}
async function applyWhole(d, fl) {
  const P = A.P, key = 'fl:' + fl.h;
  if (R.wholeKey !== key || !P.song) {
    if (R.loading === key) return;
    R.loading = key; stopLive();
    let ok = false;
    try { ok = await A.playBytes(R.files.get(fl.h), () => Math.max(0, expected())) } finally { R.loading = '' }
    if (ok === false) { R.files.delete(fl.h); (R.fbad ||= new Set()).add(fl.h); return }   // not a file we can play: don't try it again
    R.wholeKey = key; A.markNow && A.markNow();
    if (R.follow && R.state && !R.state.pl && P.playing) A.pause();
    return;
  }
  return follow(d);
}
// Ask the relays for every piece of a file the box sent whole. They keep the pieces, so this also works for
// a listener who tunes in after the file went out.
function wantWhole(fl) {
  if (R.files.has(fl.h) || (R.fbad && R.fbad.has(fl.h)) || (R.fparts[fl.h] && R.fparts[fl.h].asked)) return;
  const n = Math.max(1, Math.min(16, fl.n | 0)), F = (R.fparts[fl.h] ||= { n, b: fl.b | 0, parts: [] });
  F.asked = true;
  subscribe('fl', { kinds: [K_STATE], '#d': [...Array(n).keys()].map(i => tag() + ':f:' + fl.h + ':' + i) });
}
async function onWholePart(m) {
  if (typeof m.h !== 'string' || !/^[0-9a-f]{16}$/.test(m.h) || typeof m.d !== 'string' || R.files.has(m.h)) return;
  const n = m.n | 0, i = m.i | 0; if (n < 1 || n > 16 || i < 0 || i >= n) return;
  const F = (R.fparts[m.h] ||= { n, b: m.b | 0, parts: [] });
  if (F.parts[i]) return;
  try { F.parts[i] = Uint8Array.from(atob(m.d), c => c.charCodeAt(0)) } catch (e) { return }
  if (F.parts.filter(Boolean).length < F.n) return;
  const all = new Uint8Array(F.parts.reduce((a, p) => a + p.length, 0)); let at = 0;
  for (const p of F.parts) { all.set(p, at); at += p.length }
  // the file must be exactly the one the box named, or it is dropped and its notes keep streaming
  const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', all))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
  if (hex !== m.h || (F.b && all.length !== F.b)) { delete R.fparts[m.h]; return }
  R.files.set(m.h, all.buffer); delete R.fparts[m.h];
  if (R.files.size > 8) R.files.delete(R.files.keys().next().value);
  if (R.follow && R.state) apply();
}
const TAP = 'Tap anywhere on the page to hear the room.';
function watch() {
  if (R.mode !== 'guest') return;
  // tuned in but the browser still holds the sound back: say so until a tap starts it
  const P = A.P, mute = R.follow && R.state && !P.out.startsWith('midi:') && P.ctx && P.ctx.state !== 'running';
  if (mute && !R.msg) note(TAP); else if (!mute && R.msg === TAP) note('');
  if (R.follow && R.state && !fresh() && A.P.playing) A.pause();
  if (R.state && R.held.size && Date.now() - offset() - R.state.ts > 30000) stopLive();   // the host has been quiet for half a minute: let go of their notes
  render();
}
async function tuneIn(full = true) {
  R.follow = true; A.P.follow = true; ls('ppRoomTuned', R.code);
  keepAwake(true);
  if (full && A.openNP && !$('#np').open) A.openNP();   // tuned in, the room is on the full screen (the piano roll is under the cover)
  await liveReady();
  render(); if (R.state) apply();
}
function tuneOut(msg) { ls('ppRoomTuned', ''); R.follow = false; A.P.follow = false; keepAwake(false); A.pause(); stopLive(); render(); if (msg) A.say(msg) }

/* ---------- host: tell the room what is playing ---------- */
function nowState() {
  const P = A.P, it = P.queue[P.qi], a = it && A.I.albums[it.a], t = a && a.tracks[it.k];
  const ok = R.share && t && A.open(t) && P.song;   // pieces shared for the box only are never sent
  return {
    v: 1, on: true, ts: Date.now(), name: R.roomName, host: R.name, jam: R.jam, kb: !!R.midiIn, ky: P.key | 0, lk: -1,
    lv: !!(R.midiIn && R.keyAt && Date.now() - R.keyAt < 15000), lb: R.jam ? BUF : PERF,
    tr: ok ? { p: a.path, f: t.f, t: t.t, al: a.album, co: A.comp(a.composer).full || a.composer } : null,
    pos: ok ? +A.songNow().toFixed(3) : 0, pl: !!(ok && P.playing), sp: P.speed,
  };
}
function queueState() { clearTimeout(R.sendT); R.sendT = setTimeout(() => { heartbeat(); storeState() }, 60) }
function heartbeat() { if (R.mode === 'host') live({ k: 'st', ...nowState() }) }
function storeState() { if (R.mode === 'host') send(K_STATE, nowState(), [['d', tag()], ['t', LIST_TAG]]) }

/* ---------- keyboard notes, both ways ---------- */
async function midiAccess() {
  if (!navigator.requestMIDIAccess) return null;
  if (!A.P.midi) await A.findMidi();
  return A.P.midi;
}
async function pickInput(id) {
  if (boxOnly()) id = '';
  if (R.midiIn) R.midiIn.onmidimessage = null;
  R.midiIn = null; R.inId = '';
  if (!id) { if (R.mode === 'host') queueState(); announce(); rtcTick(); return }
  const acc = await midiAccess(); const inp = acc && acc.inputs.get(id); if (!inp) return;
  R.midiIn = inp; R.inId = id;
  inp.onmidimessage = e => {
    const [b0, n = 0, v = 0] = e.data, k = b0 & 0xF0;
    if (!(k === 0x90 || k === 0x80 || (k === 0xB0 && (n === 64 || n === 66 || n === 67)))) return;
    R.buf.push([Math.round(performance.timeOrigin + e.timeStamp), k, n, v]);
    if (k !== 0xB0) light(R.pk, n, k === 0x90 && v > 0);
    if (R.mode === 'host' && !(R.keyAt && Date.now() - R.keyAt < 15000)) { R.keyAt = Date.now(); queueState() } else R.keyAt = Date.now();
    if (!R.ft) R.ft = setTimeout(flush, batchMs());
  };
  if (R.mode === 'host') queueState();
  announce(); rtcTick();
}
// A performance (nobody plays along) goes out in fewer, larger messages: easier on the relays, and the
// listeners' longer buffer hides the wait. Playing along needs the notes out quickly.
const batchMs = () => (R.mode === 'host' && !R.jam) ? 250 : [...RTC.peers.values()].some(p => p.open) ? 20 : 60;
function flush() {
  R.ft = null; if (!R.buf.length || !R.mode) { R.buf = []; return }
  const ev = R.buf.splice(0, 96), t0 = ev[0][0];
  if (R.mode === 'host' || (R.state && R.state.jam)) {
    const m = { k: 'play', i: Math.random().toString(36).slice(2, 10), f: Date.now(), t: t0, e: ev.map(([t, k, n, v]) => [t - t0, k, n, v]) }, s = JSON.stringify(m);
    for (const p of RTC.peers.values()) if (p.open) try { p.dc.send(s) } catch (e) { }
    live(m);   // listeners, and players without a direct link
  }
  if (R.buf.length) R.ft = setTimeout(flush, batchMs() > 60 ? 100 : 30);
}
function onPlay(from, m, at, viaRtc) {
  if (R.muted.has(from)) return;
  if (typeof m.i === 'string') {   // the same notes can come direct and through the relays: play them once
    const s = (R.seenB[from] ||= new Set()); if (s.has(m.i)) return; s.add(m.i); if (s.size > 300) s.delete(s.values().next().value);
  }
  const isHost = from === hostPk();
  // the host's piece plays here from its whole file: notes still on their way for it are not wanted
  if (isHost && R.wholeKey && R.state && R.state.bx && R.state.bx.fl && R.wholeKey === 'fl:' + R.state.bx.fl.h) return;
  if (!isHost && boxOnly()) return;
  if (!isHost && !(R.mode === 'host' ? R.jam : R.state && R.state.jam)) return;
  if (!Array.isArray(m.e) || m.e.length > 96 || typeof m.t !== 'number' || typeof m.f !== 'number') return;
  const pkey = viaRtc ? from + ':d' : from;
  // The player stamps each batch with its own clock (the box keeps its clock by internet time). The gap between that
  // stamp and when the batch got here is how far our clock is from theirs, plus the trip. The smallest gap in the last
  // minute is the best measure of the clock difference with the quickest trip. Our playing clock follows that measure
  // a few milliseconds per batch, so a new measure never jolts the rhythm or pulls a chord apart.
  const now = mono(), C = (R.clk[pkey] ||= { s: [], off: null });
  C.s.push([at, at - m.f]); while (C.s.length > 200 || (C.s.length > 5 && at - C.s[0][0] > 60000)) C.s.shift();
  let best = Infinity; for (const x of C.s) if (x[1] < best) best = x[1];
  if (C.off == null || Math.abs(best - C.off) > 1000) C.off = best;   // the first batch, or a clock that jumped: take it at once
  else C.off += Math.max(-4, Math.min(4, best - C.off));
  const off = C.off;
  const hear = R.mode === 'host' || R.follow;
  // The host says how late to play their keys: longer for a performance, short when people play along.
  // A piece the box streams note by note comes in bigger, slower batches than live playing (the box sends a few
  // seconds of the piece at a time to stay within the relays' limits), and nobody plays along to it, so it gets a
  // longer wait: every note of a batch is then still in the future when the batch arrives.
  const stream = isHost && !viaRtc && !!(R.state && R.state.bx && R.state.bx.st);
  const base = viaRtc ? DIRECT_BUF : isHost && R.state ? Math.max(stream ? STREAM_BUF : 0, Math.min(5000, Math.max(300, +R.state.lb || (R.state.jam ? BUF : PERF)))) : BUF;
  // Notes that arrive after they were due mean the network is slower than the buffer: wait longer for this
  // player from now on (up to 2.5 s more), and ease back slowly while they arrive in time.
  R.got[viaRtc ? 'direct' : 'relay'] = (R.got[viaRtc ? 'direct' : 'relay'] || 0) + 1;
  const first = m.e.length && Array.isArray(m.e[0]) ? m.t + (+m.e[0][0] || 0) + off + base + (R.lag[pkey] || 0) - now : 0;
  if (first < 0) R.lag[pkey] = Math.min(viaRtc ? 400 : stream ? 6000 : 2500, (R.lag[pkey] || 0) - first + (viaRtc ? 30 : stream ? 500 : 150));
  else if (R.lag[pkey] && first > (viaRtc ? 100 : 400)) R.lag[pkey] = Math.max(0, R.lag[pkey] - (viaRtc ? 5 : 20));
  const buf = base + (R.lag[pkey] || 0);
  if (isHost) R.hostKeysAt = Date.now();
  for (const x of m.e) {
    if (!Array.isArray(x) || x.length !== 4) continue;
    const [dt, k, n, v] = x.map(Number);
    if (!(k === 0x90 || k === 0x80 || k === 0xB0)) continue;
    const target = m.t + dt + off + buf, delay = target - now;
    if (hear) playLive(from, k, clampN(n), clampN(v), delay, target);
    if (k !== 0xB0) setTimeout(() => light(from, n, k === 0x90 && v > 0), Math.max(0, delay));
  }
}
function curInst() {
  const P = A.P;
  // a keyboard played live sounds as a piano: the host's instrument lock is for pieces
  const i = P.out === 'piano' ? P.piano : P.out === 'sf2' ? P.sf2 : P.gm.get(0);
  if (!i) liveReady(); return i;
}
let readyP = null;   // one load at a time: every live note asks while the sound is still loading
function liveReady() { return readyP || (readyP = liveLoad().finally(() => { readyP = null })) }
async function liveLoad() {
  const P = A.P;
  try {
    if (P.out.startsWith('midi:')) return;
    await A.audio();
    if (P.out === 'piano' && !P.piano) P.piano = P.smplr.SplendidGrandPiano(P.ctx, { destination: P.gain, storage: A.store() });
    if (P.out === 'gm' && !P.gm.has(0)) P.gm.set(0, P.smplr.Soundfont(P.ctx, { instrument: A.GM[0], kit: 'FluidR3_GM', destination: P.gain, storage: A.store() }));
    const i = P.out === 'piano' ? P.piano : P.out === 'gm' ? P.gm.get(0) : null;
    if (i) await i.load;
    const st = document.querySelector('#status');
    if (st && st.textContent.startsWith('Loading')) A.say('');   // the piano is ready
  } catch (e) { }
}
// The page's steady clock for live notes: it never jumps when the computer resets its own time.
const mono = () => performance.timeOrigin + performance.now();
// Turn a time on that clock into the sound's own clock. The sound clock moves in small steps, so the link between
// the two is smoothed rather than read afresh for each note, which would shake the notes of one chord apart.
function ctxAt(ms) {
  const c = A.P.ctx; let b = null;
  try { const t = c.getOutputTimestamp(); if (t && t.performanceTime > 0 && t.contextTime > 0) b = t.contextTime - (performance.timeOrigin + t.performanceTime) / 1000 } catch (e) { }
  if (b == null) b = c.currentTime - mono() / 1000;
  if (R.cb == null || Math.abs(b - R.cb) > .05) R.cb = b; else R.cb += (b - R.cb) * .02;
  return R.cb + ms / 1000;
}
function playLive(from, k, n, v, delay, target) {
  const P = A.P, on = k === 0x90 && v > 0, note = clampN(n);   // keys sound as played: the host's key change is for pieces, not for their keyboard
  if (on && delay < -8000) return;                         // only a note many seconds old is skipped; a late one plays at once
  const d = Math.max(0, delay);
  if (P.out.startsWith('midi:')) {
    const o = P.midiOut; if (!o) return; const at = performance.now() + d;
    if (k === 0xB0) o.send([0xB0, n, v], at); else o.send(on ? [0x90, note, Math.round(v * P.vol) || 1] : [0x80, note, 0], at);
    return;
  }
  const D = (R.dbg ||= { calls: 0, noInst: 0, noCtx: 0, started: 0, err: 0, delay: 0 }); D.calls++; D.delay = Math.round(delay); D.off = Object.fromEntries(Object.entries(R.clk).map(([k, c]) => [k.slice(0, 6), Math.round(c.off)]));
  const inst = curInst(); if (!inst) { D.noInst++; return } if (!P.ctx) { D.noCtx++; return }
  const when = target == null ? P.ctx.currentTime + d / 1000 : Math.max(P.ctx.currentTime, ctxAt(target)), id = from + ':' + n, S = (R.sus[from] ||= { down: false, held: new Set() });
  // The piano library holds a note that starts later than 0.2 s ahead in a queue, and stopping it there cancels it
  // outright. A note's release arrives in the same batch as its start, so it would cancel every short note before it
  // sounds. So the release waits until the note has really started, then ends it at its own time.
  D.lead = Math.round((when - P.ctx.currentTime) * 1000);
  const end = key => {
    const h = R.held.get(key); if (!h) return; R.held.delete(key);
    const wait = h.at - performance.now() - 100, stop = () => { try { h.stop(when) } catch (e) { } };
    if (wait > 0) setTimeout(stop, wait); else stop();
  };
  if (k === 0xB0) {
    if (n !== 64) return;
    S.down = v >= 64; if (!S.down) { for (const key of S.held) end(key); S.held.clear() }
  } else if (on) {
    end(id); S.held.delete(id);
    try { R.held.set(id, { stop: inst.start({ note, velocity: v, time: when }), at: performance.now() + d }); D.started++ } catch (e) { D.err++; D.msg = String(e) }
  } else if (S.down) S.held.add(id); else end(id);
}
function stopLive() { for (const h of R.held.values()) try { h.stop() } catch (e) { } R.held.clear(); R.sus = {} }

/* ---------- on-screen keyboard ---------- */
const BLACK = new Set([1, 3, 6, 8, 10]);
function light(who, n, on) {
  const m = R.lit; if (on) m.set(n, who); else if (m.get(n) === who) m.delete(n);
  const now = performance.now() / 1000, tr = R.trail;
  for (let i = tr.length - 1; i >= 0; i--) if (tr[i].n === n && tr[i].t1 == null) { tr[i].t1 = now; break }   // a key struck again ends its last bar
  if (on) tr.push({ n, t0: now, t1: null, c: colorOf(who) });
  while (tr.length > 400 || (tr.length && tr[0].t1 != null && now - tr[0].t1 > 5)) tr.shift();
  if (!R.raf) R.raf = requestAnimationFrame(drawKeys);
}
const colorOf = who => who === R.pk ? R.color : (R.roster.get(who) || {}).c || COLORS[0];
// For the full screen's piano roll and keyboard (app.js draws them).
function liveKeys() {
  const d = R.state, on = R.mode === 'host' ? !!(R.midiIn || R.jam) : !!(d && (d.kb || d.jam));
  if (!R.mode || !on) return null;
  const lit = new Map(); for (const [n, who] of R.lit) lit.set(n, colorOf(who));
  return { trail: R.trail, lit };
}
// What the player at the bottom and the full screen show while you are in a room and no library piece plays:
// the host's keyboard, or a piece from the box's own library.
// A piece built into the box has the box's own cover; a file picked by the owner gets a plain one.
function boxCover(fo, sent) {
  const at = String(fo || '').split('/'), m = Object.hasOwn(BOX_COVERS, at.at(-1)) && BOX_COVERS[at.at(-1)];
  if (m) return A.coverSvg({ ...m, img: m.lib ? A.url(m.lib) : m.img || '' });
  return A.albumCover({ composer: at[0] || 'Piano Player', album: at.at(-1) || 'Piano Player', genre: sent ? 'From the box' : 'Built-in', tracks: [] });
}
// Cover, title and notes always come from the piece the room plays now, never from a piece left in the player.
// fo: the box's own album, sent with a built-in piece that is also online, so one box album keeps one cover.
let lastInfo = null;   // the box says "nothing playing" for about a second between two pieces: keep the album in view
function roomInfo() {
  const i = roomNow(), d = R.state;
  if (R.mode !== 'guest' || !d || !d.on) { lastInfo = null; return i }
  if (!d.tr && !d.bx && !d.kb && lastInfo && lastInfo.code === R.code && Date.now() - lastInfo.at < 4000) return lastInfo.i;
  if (d.tr || d.bx) lastInfo = { i, at: Date.now(), code: R.code };
  return i;
}
// kept: after Tune out the room's piece stays in the player, and so does the cover it was shown with.
let kept = null;
function roomNow() {
  const host = R.mode === 'host', d = R.state, P = A.P, it = P.queue[P.qi];
  if (kept && it === kept.it && !(R.mode && R.follow)) return kept.i;
  if (!R.mode) return null;
  if (host ? it : !R.follow && (it || P.song)) return null;   // playing something of your own: the player shows that
  const on = !host && d && d.on && fresh();
  if (!host && it && !on) return null;                        // the host is away: the piece stays in view, paused
  const room = host ? (R.roomName || `${R.name}'s room`) : (d && d.name) || (d && d.host ? `${d.host}'s room` : 'Live room');
  const tail = !host && !R.follow ? ' · tap Join to listen' : '', title = nowPlaying();
  const live = on && d.kb && !d.pl, tr = on && !live && d.tr && typeof d.tr.p === 'string' ? d.tr : null, bx = on && !d.tr && d.bx;
  const own = s => { const at = String(s || '').split('/').at(-1); return Object.hasOwn(BOX_COVERS, at) ? at : '' };
  if (tr && !own(tr.fo)) {
    const tk = trackOf(d); if (tk && it && it.a === tk.ai && it.k === tk.k) return null;   // the player has it already
    const a = A.I.albums.find(x => x.path === tr.p), at = tr.p.split('/');
    if (a) return { album: a, of: 'a:' + a.path, title, sub: `${a.album} · ${A.comp(a.composer).full || a.composer}${tail}`, cover: coverOf('a:' + a.path, () => A.coverImg(a)) };
    return { of: 'p:' + tr.p, none: 'This album is no longer in the online library.', title, sub: `${at.at(-1)} · ${at[0]}${tail}`, cover: coverOf('p:' + tr.p, () => A.albumCover({ composer: at[0], album: at.at(-1), genre: at[1] || '', tracks: [] })) };
  }
  const fo = tr ? tr.fo : bx ? bx.fo : '', sub = `Live room · ${room}${fo ? ' · ' + fo : ''}${bx && bx.cr ? ' · ' + bx.cr : ''}${tail}`;
  if (tr || bx) {
    const sent = !tr && (bx.st || bx.fl), folder = own(fo);
    const i = { folder, of: 'b:' + (fo || ''), none: folder ? '' : 'This piece comes from the host\'s own files, so it has no album notes.', title, sub, cover: coverOf('b:' + (fo || '') + (sent ? ':st' : ''), () => boxCover(fo, sent)) };
    const tk = tr && trackOf(d); if (R.follow && tk && it && it.a === tk.ai && it.k === tk.k) kept = { it, i: { ...i, title: tk.t.t, sub: fo } };
    return i;
  }
  return { of: 'r:' + room, none: 'No album is playing in the room right now, so there are no notes to show.', title, sub, cover: coverOf('r:' + room, () => A.albumCover({ composer: host ? R.name : (d && d.host) || 'Live room', album: room, genre: 'Live room', tracks: [] })) };
}
function drawKeys() {
  R.raf = 0; const cv = $('#kb'); if (!cv || cv.hidden) return;
  const w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1; if (!w) return;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const whites = []; for (let n = 21; n <= 108; n++) if (!BLACK.has(n % 12)) whites.push(n);
  const kw = w / whites.length, pos = {};
  whites.forEach((n, i) => pos[n] = i * kw);
  const col = n => { const c = R.lit.get(n); if (!c) return null; return c === R.pk ? R.color : (R.roster.get(c) || {}).c || COLORS[0] };
  whites.forEach(n => { g.fillStyle = col(n) || '#F3F1EA'; g.fillRect(pos[n] + .5, 0, kw - 1, h) });
  for (let n = 21; n <= 108; n++) if (BLACK.has(n % 12)) { g.fillStyle = col(n) || '#14161D'; g.fillRect(pos[n - 1] + kw * .65, 0, kw * .7, h * .62) }
}

/* ---------- the room bar and the room window ---------- */
function note(t) {
  const was = R.msg; R.msg = t || ''; for (const m of document.querySelectorAll('#roomMsg,#roomMsg2')) m.textContent = R.msg;
  if (R.mode !== 'guest') return;
  const st = document.querySelector('#status');
  if (t) A.say(t); else if (was && st && st.textContent === was) A.say('');   // clear only our own note, not the player's
}   // a listener doesn't see the room bar: the player's status line shows it
function nowPlaying() {
  if (R.mode === 'host') {
    const P = A.P, it = P.queue[P.qi], a = it && A.I.albums[it.a], t = a && a.tracks[it.k];
    if (!R.share) return 'Not sharing the player right now';
    if (t && P.song) return A.open(t) ? `${t.t} · ${a.album}${P.playing ? '' : ' (paused)'}` : `${t.t} plays on the box only, so the room hears nothing`;
    return R.midiIn ? 'Your keyboard' : 'Nothing yet: play a piece or your keyboard';
  }
  const d = R.state;
  if (!d) return relaysUp() ? 'Waiting for the host…' : 'Connecting…';
  if (!d.on) return 'The host has closed the room';
  if (!fresh()) return 'The host is away. The room plays again when they do';
  if (d.tr && !(d.kb && !d.pl)) return `${d.tr.t}${d.pl ? '' : ' (paused)'}`;   // live keys take over from a paused piece
  if (d.bx && d.bx.t) return String(d.bx.t);
  if (d.kb) return (d.lv || Date.now() - R.hostKeysAt < 10000) ? 'Playing live on the host\'s keyboard' : 'The host streams their keyboard. Waiting for them to play';
  return 'Waiting for the host to play';
}
// What plays, as the listener sees it: the album's cover, the piece, album and composer, and its credit.
// A tap on the cover opens the album page with its notes. Pieces from the box's own built-in library that
// are not online show their name, folder and credit, with a drawn cover.
const COVERS = new Map();   // drawn covers get new ids each time; one per album keeps the bar from redrawing
function coverOf(key, make) { if (!COVERS.has(key)) { let h = ''; try { h = make() } catch (e) { } COVERS.set(key, h) } return COVERS.get(key) }
function nowCard() {
  const host = R.mode === 'host', d = R.state, P = A.P;
  let a = null, ai = -1, t = null, bx = null;
  if (host) { const it = R.share && P.song && P.queue[P.qi]; if (it) { ai = it.a; a = A.I.albums[ai]; t = a && a.tracks[it.k] } }
  else if (d && d.on && fresh()) {
    const tk = trackOf(d); if (tk) { ai = tk.ai; a = A.I.albums[ai]; t = tk.t } else if (d.bx) bx = d.bx;
  }
  const line = `<b>${esc(nowPlaying())}</b>`;
  if (a && t) {
    const c = A.comp(a.composer);
    const cover = coverOf('a:' + a.path, () => A.coverImg(a));
    let cr = ''; try { cr = A.creditLine(a) } catch (e) { }
    return `<button class="rcv" data-room="album" data-ai="${ai}" aria-label="Open the album ${esc(a.album)}" title="Album notes and credits">${cover}</button>
     <div><span class="meta">Now playing${d && d.box ? ' on the Piano Player box' : ''}</span>${line}<span class="rsub">${esc(a.album)} · ${esc(c.full || a.composer)}</span>${cr ? `<span class="rcr">${cr}</span>` : ''}</div>`;
  }
  if (bx) {
    const fo = String(bx.fo || ''), composer = fo.split('/')[0] || 'Piano Player';
    // st: the box sends this piece's notes to the room as it plays them (a picked file, in Performance)
    const cover = coverOf('c:' + fo + (bx.st || bx.fl ? ':st' : ''), () => boxCover(fo, bx.st || bx.fl));
    const how = bx.fl && R.files.has(bx.fl.h) ? 'The box sent this file to the room, so it plays here in step with the box.' : bx.st || bx.fl ? 'The box sends its notes as it plays, so you hear it a few seconds after the room.' : 'From the box\'s built-in library, so it plays on the box only and the room can\'t follow it.';
    return `<span class="rcv" aria-hidden="true">${cover}</span><div><span class="meta">Now playing on the Piano Player box</span>${line}
     <span class="rsub">${esc(fo)}${bx.cr ? ' · ' + esc(bx.cr) : ''}</span><span class="rcr">${how}</span></div>`;
  }
  return `<div><span class="meta">Now playing</span>${line}</div>`;
}
// Only touch the page when something changed, so a button is never swapped out under a click.
function setHtml(sel, h) { const el = $(sel); if (el && el._h !== h) { el.innerHTML = h; el._h = h } }
function pill() {
  const b = $('#roomPill'); if (!b) return;
  if (!R.mode) { b.hidden = true; return }
  const host = R.mode === 'host', on = host ? relaysUp() > 0 : fresh(), d = R.state;
  const playing = R.midiIn && (host || (d && d.jam));
  const [cls, label, tip] = host ? ['hosting', on ? 'LIVE · Hosting' : 'Hosting · connecting', 'Your room: settings and link']
    : R.follow ? [on ? 'joined' : 'away', on ? (playing ? 'Joined · playing along' : 'Joined') : 'Joined · host away', 'Show the room on the full screen']
    : [on ? 'join' : 'away', on ? 'Join' : 'Join · host away', 'Join the room: hear it here and see it on the full screen'];
  const h = `<i aria-hidden="true"></i>${esc(label)}`;
  if (b._h !== h) { b.innerHTML = h; b._h = h }
  b.className = 'ghost ' + cls; b.title = tip; b.hidden = false;
}
let infoKey = '';
// The room, tucked under the controls on the full screen: who hosts, who listens, and Join or Tune out.
function npRoom() {
  const el = $('#npRoom'); if (!el) return;
  if (!R.mode) { if (!el.hidden) { el.hidden = true; el.innerHTML = ''; el._h = '' } return }
  const host = R.mode === 'host', d = R.state, hp = hostPk();
  const title = host ? (R.roomName || `${R.name}'s room`) : (d && d.name) || (d && d.host ? `${d.host}'s room` : 'Live room');
  const n = [...R.roster.keys()].filter(pk => pk !== hp).length + (host ? 0 : 1);
  const on = host ? relaysUp() > 0 : fresh();
  const h = `<span class="live${on ? ' on' : ''}">LIVE</span><span class="nrt"><b>${esc(title)}</b><small>${host ? 'Your room' : 'Hosted by ' + esc((d && d.host) || '…')} · ${n} ${n === 1 ? 'listener' : 'listeners'}</small></span>
   <span class="nra">${host ? '<button class="b" data-room="copy">Copy link</button>' : R.follow ? '<button class="b" data-room="out">Tune out</button>' : '<button class="b pri" data-room="in">▶ Join</button>'}<button class="b" data-room="open">Room</button></span>`;
  if (el._h !== h) { el.innerHTML = h; el._h = h }
  el.hidden = false;
}
function render() {
  const bar = $('#roomBar'); if (!bar) return;
  pill();
  // the player at the bottom shows the room's keyboard or box piece while you are in (when no library piece plays)
  const ri = roomInfo(), ik = ri ? ri.title + '|' + ri.sub + '|' + ri.of : '';
  if (ik !== infoKey) { infoKey = ik; if (A.nowShow) A.nowShow() }
  // tuned in, the player at the bottom and the full screen carry the room; the bar is for joining and hosting
  bar.hidden = R.mode !== 'host';
  npRoom();
  if (!R.mode) return;
  const host = R.mode === 'host', d = R.state, hp = hostPk();
  const title = host ? (R.roomName || `${R.name}'s room`) : (d && d.name) || (d && d.host ? `${d.host}'s room` : 'Live room');
  const n = [...R.roster.keys()].filter(pk => pk !== hp).length + (host ? 0 : 1), hh = R.hearts.get(hp) || 0;
  const jam = host ? R.jam : d && d.jam;
  setHtml('#roomTop', `<span class="live${(host ? relaysUp() : fresh()) ? ' on' : ''}">LIVE</span>
   <div class="rt"><b>${esc(title)}</b><span class="meta">${host ? 'Your room' : 'Hosted by ' + esc((d && d.host) || '…')} · ${n} ${n === 1 ? 'listener' : 'listeners'}${hh ? ` · ${hh} ♥` : ''}</span></div>
   <div class="rnp">${nowCard()}</div>
   <div class="racts">${host ? `<button class="b pri" data-room="copy">Copy link</button>` :
      `${R.follow ? '<button class="b" data-room="out">Tune out</button>' : '<button class="b pri" data-room="in">▶ Tune in</button>'}${jam ? '<button class="b" data-room="heart" aria-label="Send the host a heart" title="Send the host a heart">♥</button>' : ''}`}
    <button class="b" data-room="open">${host ? 'Room settings' : 'Room'}</button></div>`);
  const me = [R.pk, { n: R.name, c: R.color }];
  const ppl = [me, ...[...R.roster.entries()].filter(([pk]) => pk !== R.pk)].sort(([pa], [pb]) => (pb === hp) - (pa === hp));
  setHtml('#roster', ppl.map(([pk, w]) => `<span class="who${R.muted.has(pk) ? ' muted' : ''}"><i style="background:${esc(w.c)}"></i>${esc(w.n)}${pk === R.pk ? ' (you)' : ''}${pk === hp ? ' <small>host</small>' : ''}${direct(pk) ? ' <small>⇄ direct</small>' : ''}${R.hearts.get(pk) ? ` <small>${R.hearts.get(pk)} ♥</small>` : ''}${pk !== R.pk && (pk === hp || jam) ? ` <button data-mute="${esc(pk)}" aria-label="${R.muted.has(pk) ? 'Unmute' : 'Mute'} ${esc(w.n)}">${R.muted.has(pk) ? 'Unmute' : 'Mute'}</button>` : ''}</span>`).join(''));
  $('#kb').hidden = true;   // live keys show on the full screen's piano roll, under the cover
  note(R.msg); drawKeys();
}
/* ---------- rooms open now ---------- */
// Every open room keeps its latest state on the relays with the tag LIST_TAG. A short look at the relays
// lists the rooms whose host spoke in the last two minutes; anyone can tune in to any of them.
const LIST = { rooms: new Map(), busy: false, at: 0 };
function browseRooms() {
  if (LIST.busy) return; LIST.busy = true; LIST.rooms.clear(); LIST.at = Date.now();
  const since = Math.floor(Date.now() / 1000) - 120;
  let left = RELAYS.length;
  const done = () => { if (--left <= 0) { LIST.busy = false; showList() } };
  for (const url of RELAYS) {
    let ws, fin = false; const end = () => { if (fin) return; fin = true; try { ws && ws.close() } catch (e) { } done() };
    try { ws = new WebSocket(url) } catch (e) { end(); continue }
    const t = setTimeout(end, 5000);
    ws.onopen = () => ws.send(JSON.stringify(['REQ', 'dir', { kinds: [K_STATE], '#t': [LIST_TAG], since, limit: 200 }]));
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data) } catch (x) { return }
      if (m[0] === 'EOSE') { clearTimeout(t); end(); return }
      if (m[0] !== 'EVENT' || !m[2]) return;
      const ev = m[2];
      if (ev.kind !== K_STATE || ev.created_at < since || !verifyEvent(ev)) return;
      let d; try { d = JSON.parse(ev.content) } catch (x) { return }
      if (!d || typeof d !== 'object') return;
      ofBox(ev.pubkey, d).then(ok => {
        const code = ev.pubkey.slice(0, CODE), old = LIST.rooms.get(code);
        if (!ok || (old && old.at >= ev.created_at)) return;
        LIST.rooms.set(code, { at: ev.created_at, d });
        showList();
      });
    };
    ws.onerror = () => { clearTimeout(t); end() };
  }
  showList();
}
function listHtml() {
  const rooms = [...LIST.rooms.entries()].filter(([, r]) => r.d.on).sort((a, b) => b[1].at - a[1].at).slice(0, 30);
  if (!rooms.length) return `<p class="small">${LIST.busy ? 'Looking for open rooms…' : 'No rooms are open right now.'}</p>`;
  return rooms.map(([code, r]) => {
    const d = r.d, what = d.tr && d.tr.t ? String(d.tr.t) : d.bx && d.bx.t ? String(d.bx.t) : d.kb ? (d.lv ? 'Playing live now' : 'Live from the host\'s keyboard') : 'Between pieces';
    return `<div class="rrow"><div><b>${esc(String(d.name || (d.host ? d.host + "'s room" : 'Live room')).slice(0, 60))}</b><span class="small">${esc(String(d.host || '').slice(0, 40))}${d.box ? ' · Piano Player box' : ''}${d.jam ? ' · open to join in' : ''} · ${esc(what.slice(0, 80))}</span></div><button class="b" data-room="listen" data-code="${esc(code)}">Listen</button></div>`;
  }).join('');
}
function showList() { const el = $('#rList'); if (el) el.innerHTML = listHtml() }

function rosterHtml() {
  const hp = hostPk(), me = [R.pk, { n: R.name, c: R.color }];
  const ppl = [me, ...[...R.roster.entries()].filter(([pk]) => pk !== R.pk)].sort(([pa], [pb]) => (pb === hp) - (pa === hp));
  return ppl.map(([pk, w]) => `<span class="who"><i style="background:${esc(w.c)}"></i>${esc(w.n)}${pk === R.pk ? ' (you)' : ''}${pk === hp ? ' <small>host</small>' : ''}${w.p ? ' <small>plays</small>' : ''}${direct(pk) ? ' <small title="Linked directly: their notes arrive in tens of milliseconds">⇄ direct</small>' : ''}</span>`).join(' ');
}
let dlgOpen = false;
function dialog(show) {
  const dl = $('#roomDlg'); if (!dl) return;
  if (show) dlgOpen = true;
  if (!dlgOpen) return;
  const host = R.mode === 'host', d = R.state, jam = host ? R.jam : d && d.jam;
  const acc = A.P.midi, ins = acc ? [...acc.inputs.values()] : [];
  const inSel = `<select id="rIn" ${!host && !jam ? 'disabled' : ''}><option value="">Off</option>${ins.map(i => `<option value="${esc(i.id)}"${i.id === R.inId ? ' selected' : ''}>${esc(i.name || 'MIDI keyboard')}</option>`).join('')}<option value="scan">${acc ? (ins.length ? 'Look again for keyboards' : 'No keyboards found. Look again') : 'Find my MIDI keyboard…'}</option></select>`;
  let h;
  if (!R.mode) h = `<h2>Live room</h2>
   ${boxOnly() ? '<p>To go live you need a Piano Player box. Anyone can listen.</p>' : `
   <label>Room name <input id="rTitle" maxlength="40" placeholder="${esc(R.name)}'s room" value="${esc(R.roomName)}"></label>
   <label>Your name <input id="rMe" maxlength="32" value="${esc(R.name)}"></label>
   <div class="row"><button class="b pri" data-room="start">Start my room</button></div>
   <hr>`}<h3>Rooms open now</h3><div id="rList" class="rlist">${listHtml()}</div>
   <div class="row"><button class="b" data-room="browse">Look again</button></div>
   <label>Join a room <input id="rJoin" placeholder="Paste the room's link or code"></label>
   <div class="row"><button class="b" data-room="join">Join</button></div>
   <p class="small">Open rooms are public: anyone can listen. Only notes are sent, never sound, through public relays (nos.lol, Damus, Primal).</p>`;
  else if (host) h = `<h2>Your room is open</h2>
   <label>Link for listeners <span class="row"><input id="rLink" readonly value="${esc(link())}"><button class="b pri" data-room="copy">Copy</button>${navigator.share ? '<button class="b" data-room="share">Share</button>' : ''}</span></label>
   <label class="ck"><input type="checkbox" id="rShare" ${R.share ? 'checked' : ''}> Share what I play on this page</label>
   <label>Play live from my MIDI keyboard ${inSel}</label>
   <label class="ck"><input type="checkbox" id="rJam" ${R.jam ? 'checked' : ''}> Let listeners join in: play along on their keyboards and send hearts</label>
   <p class="small">Anyone can find your room and listen.</p>
   <label>Room name <input id="rTitle" maxlength="40" placeholder="${esc(R.name)}'s room" value="${esc(R.roomName)}"></label>
   <label>Your name <input id="rMe" maxlength="32" value="${esc(R.name)}"></label>
   <p class="small">Listeners hear you about 1.5 seconds later, or a third of a second with joining in on.</p>
   <h3>In the room</h3><div class="rlist">${rosterHtml()}</div>
   <div class="row"><button class="b danger" data-room="close">Close the room</button><button class="b" data-room="newcode" title="Your next room gets a new link, and the old link stops working">New room link</button></div>`;
  else h = `<h2>${esc((d && d.name) || 'Live room')}</h2>
   <label>Your name <input id="rMe" maxlength="32" value="${esc(R.name)}"></label>
   ${boxOnly() ? '' : `<label>Play along on my MIDI keyboard ${inSel}</label>`}
   <p class="small">${window.ppInApp ? 'Keeps playing with the screen off.' : 'Keep this page open. On a phone, the Piano Player app also plays with the screen off.'}</p>
   ${boxOnly() ? '' : jam ? `<p class="small">Playing along connects you directly to the other players${canRtc() ? '' : ' (not in this browser, so your notes go through the relays)'}. They can see your internet address, as on any call.</p>` : '<p class="small">Listening only. The host has not opened joining in.</p>'}
   <h3>In the room</h3><div class="rlist">${rosterHtml()}</div>
   <div class="row">${R.follow ? '<button class="b" data-room="out">Tune out</button>' : '<button class="b pri" data-room="in">▶ Join</button>'}<button class="b danger" data-room="leave">Leave the room</button></div>`;
  dl.innerHTML = `<form method="dialog" class="rd">${h}<div class="row end"><button class="b" value="done">Done</button></div><div class="small err" id="roomMsg2">${esc(R.msg)}</div></form>`;
  if (!dl.open) dl.showModal();
  if (!R.mode && !LIST.busy && Date.now() - LIST.at > 15000) browseRooms();
}
async function onDialogInput(e) {
  const t = e.target;
  if (t.id === 'rMe') { R.name = t.value.trim().slice(0, 32) || R.name; ls('ppRoomMe', R.name); announce(); if (R.mode === 'host') queueState(); render() }
  else if (t.id === 'rTitle') { R.roomName = t.value.trim().slice(0, 40); ls('ppRoomTitle', R.roomName); if (R.mode === 'host') queueState(); render() }
  else if (t.id === 'rShare') { R.share = t.checked; queueState(); render() }
  else if (t.id === 'rJam') { R.jam = t.checked; queueState(); announce(); rtcTick(); render() }
  else if (t.id === 'rIn') {
    if (t.value === 'scan') { await midiAccess(); dialog(); return }
    await pickInput(t.value); render();
  }
}
function parseJoin(v) {
  v = String(v || '').trim().toLowerCase();
  const m = new RegExp(`#room/([0-9a-f]{${CODE}})(?![0-9a-f])`).exec(v) || new RegExp(`^([0-9a-f]{${CODE}})$`).exec(v);
  return m ? m[1] : null;
}
async function act(a, el) {
  if (a === 'start') { R.roomName = (($('#rTitle') || {}).value || '').trim() || R.roomName; R.name = (($('#rMe') || {}).value || '').trim() || R.name; ls('ppRoomMe', R.name); ls('ppRoomTitle', R.roomName); await startHost(false) }
  else if (a === 'newcode') { if (confirm('Make a new room link? The old link stops working.')) await startHost(true) }
  else if (a === 'join') { const c = parseJoin(($('#rJoin') || {}).value); if (!c) { note('That does not look like a room link.'); dialog(); return } $('#roomDlg').close(); dlgOpen = false; history.replaceState(null, '', '#room/' + c); await join(c) }
  else if (a === 'copy') { try { await navigator.clipboard.writeText(link()); note('Link copied. Send it to anyone you would like in the room.') } catch (e) { note('Copy the link from Room settings.') } render() }
  else if (a === 'share') { try { await navigator.share({ title: 'Live room', text: 'Listen with me on the Piano Player library', url: link() }) } catch (e) { } }
  else if (a === 'close' || a === 'leave') { $('#roomDlg').close(); dlgOpen = false; await leave() }
  else if (a === 'in') { if ($('#roomDlg').open) { $('#roomDlg').close(); dlgOpen = false } tuneIn() }
  else if (a === 'out') tuneOut();
  else if (a === 'heart') { const hp = hostPk(); if (hp && R.state && R.state.jam) { live({ k: 'heart', to: hp }); R.hearts.set(hp, (R.hearts.get(hp) || 0) + 1); render(); floatHeart() } }
  else if (a === 'open') dialog(true);
  else if (a === 'browse') browseRooms();
  else if (a === 'listen') { const c = el && el.dataset.code; if (c && /^[0-9a-f]{20}$/.test(c)) { $('#roomDlg').close(); dlgOpen = false; history.replaceState(null, '', '#room/' + c); await join(c) } }
  else if (a === 'album') { const i = +(el && el.dataset.ai); if (i >= 0 && A.showAlbum) { A.showAlbum(i); scrollTo({ top: 0, behavior: 'smooth' }) } }
}
function floatHeart() {
  const b = $('#roomBar'); if (!b) return;
  const s = document.createElement('span'); s.className = 'fheart'; s.textContent = '♥'; s.style.left = (40 + Math.random() * 50) + '%';
  b.appendChild(s); setTimeout(() => s.remove(), 1600);
}

/* ---------- test hooks (?pptest=host or guest, for the test pages only) ---------- */
// A pretend MIDI keyboard that plays a note every 400 ms, and a host or listener that starts by itself, so two
// pages can test playing along without real keyboards. Nothing here runs without ?pptest in the address.
function testHooks() {
  const t = new URLSearchParams(location.search).get('pptest'); if (!t) return;
  ls('ppRoomHosting', ''); ls('ppRoomTuned', '');
  const inp = { id: 'test', name: 'Test keyboard', type: 'input', state: 'connected', onmidimessage: null };
  let n = 0; setInterval(() => { if (!inp.onmidimessage) return; const k = 60 + (n++ % 12); const ts = performance.now(); inp.onmidimessage({ data: [0x90, k, 80], timeStamp: ts }); setTimeout(() => inp.onmidimessage && inp.onmidimessage({ data: [0x80, k, 0], timeStamp: performance.now() }), 250) }, 400);
  A.P.midi = { inputs: new Map([['test', inp]]), outputs: new Map(), onstatechange: null };
  window.ppTest = () => ({ mode: R.mode, code: R.code, jam: jamOn(), player: amPlayer(), peers: [...RTC.peers.values()].map(p => p.open ? 'open' : p.pc.connectionState), got: R.got, rtc: RTC.st, roster: [...R.roster.values()].map(w => w.p ? 'P' : 'L').join('') });
  if (t === 'host') setTimeout(() => { startHost(true); const go = () => { if (R.mode === 'host' && R.code) { R.jam = true; queueState(); announce(); pickInput('test') } else setTimeout(go, 500) }; setTimeout(go, 800) }, 1500);
  if (t === 'guest') setTimeout(() => { const go = () => { if (R.mode === 'guest' && R.state) { tuneIn(false); pickInput('test') } else setTimeout(go, 1000) }; go() }, 1500);
}

/* ---------- start ---------- */
export async function init(api) {
  A = api;
  await loadBoxes();
  A.hooks.change = () => { if (R.mode === 'host') { queueState(); render() } };
  A.hooks.ended = () => { };
  A.hooks.info = roomInfo;
  A.hooks.live = liveKeys;
  $('#roomPill').onclick = () => { if (R.mode === 'host') dialog(true); else if (R.follow) A.openNP(); else tuneIn() };
  A.hooks.manual = kind => {
    if (R.mode !== 'guest' || !R.follow) return false;
    if (kind === 'seek' || kind === 'speed') { A.say('The host sets the place and the speed while you are tuned in.'); return true }
    tuneOut(kind === 'pp' ? '' : 'You tuned out of the room to play this yourself. Tune in again any time.');
    return kind === 'pp';
  };
  $('#roomBtn').onclick = () => dialog(true);
  $('#roomBar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.room) act(b.dataset.room, b);
    else if (b.dataset.mute) { const c = b.dataset.mute; R.muted.has(c) ? R.muted.delete(c) : R.muted.add(c); render() }
  });
  $('#np').addEventListener('click', e => { const b = e.target.closest('#npRoom button[data-room]'); if (!b) return; act(b.dataset.room, b) });
  const dl = $('#roomDlg');
  dl.addEventListener('click', e => { const b = e.target.closest('button[data-room]'); if (b) { e.preventDefault(); act(b.dataset.room, b) } });
  dl.addEventListener('change', onDialogInput);
  dl.addEventListener('close', () => { dlgOpen = false });
  addEventListener('resize', () => drawKeys());
  addEventListener('pagehide', () => { if (R.mode && relaysUp()) live({ k: 'bye' }) });
  testHooks();
  const ownCode = () => { const sk = ls('ppRoomSk'); return sk && /^[0-9a-f]{64}$/.test(sk) ? getPublicKey(unhex(sk)).slice(0, CODE) : '' };
  const fromHash = () => {
    const c = parseJoin(decodeURIComponent(location.hash)); if (!c) return false;
    if (R.mode === 'host' && R.code === c) return true;
    if (!R.mode && c === ownCode() && ls('ppRoomHosting') === '1' && !/pptest=guest/.test(location.search)) { startHost(false); return true }   // your own room's link
    join(c); return true;
  };
  addEventListener('hashchange', fromHash);
  // A reload keeps you where you were: in the room you were tuned in to, or hosting your room.
  if (!fromHash() && ls('ppRoomHosting') === '1') startHost(false);
  setInterval(() => { if (R.mode) { render(); rtcTick() } }, 3000);
  window.ppRoom = R; window.ppPlayer = A.P;   // for testing in the browser console
  window.ppRoomStop = () => { if (R.mode === 'host') leave(); else if (R.follow) tuneOut() };   // the phone app's Stop
  if (location.hash === '#rooms') { history.replaceState(null, '', location.pathname + location.search); dialog(true) }
}
