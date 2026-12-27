# Online library page

Dark console look with gold accents and the Bach monogram, as on the box and in the app; the layout follows the owner's TobisLibrary player: a library tree by period, composer and kind of music, album pages with notes, a player bar with queue, tracks (mute and solo) and piano roll, and a full-screen view. `assets/composers.json` holds short biographies written for the TobisLibrary player.

The public web page for the Piano Player's online library. It is a static page (`index.html`, `app.js`, `seal.png`) that reads everything live from the `library` branch of this repository: `index.json`, `manifest.csv`, each album's `info.md` and the MIDI files. A new album pushed to `library` shows here at once; this branch never needs to change for that.

- Albums, covers (drawn the way the box draws them), notes, credits and licences.
- Play in the browser (General MIDI instruments by default, a sampled grand piano, or your own .sf2 SoundFont), or on a MIDI device through Web MIDI. Network MIDI (RTP-MIDI) works when the computer has joined the session (rtpMIDI on Windows, Audio MIDI Setup on a Mac), because it then appears as a MIDI device.
- Speed, key and volume controls; a piece or a whole album; download any open-licence file.
- Pieces with the licence `Permission` play and download here too: the owner confirmed on Dec 22, 2026 that the permission covers public sharing (`SHARE_PERMISSION_FILES` in `app.js`).

When you change `app.js`, raise the `?v=` number on its script tag in `index.html`, so browsers fetch the new copy.

## Live room (`room.js`)

Press **Live room** to open a room and share its link. Everyone who opens the link and taps **Tune in** hears what the host plays on this page, in time, on whatever they picked under Sound: the page's grand piano, General MIDI, their own SoundFont, or their own digital piano over Web MIDI. The host can also play live from a MIDI keyboard, and can let listeners play along.

- No sound is sent. The room passes which piece is playing, its position, speed and pause state (every 2 seconds and on every change) and keyboard notes. Each listener's browser plays them itself.
- Messages go through free public Nostr relays (nos.lol, Damus, Primal) over secure WebSockets on port 443, with no account. Room state is a replaceable event (kind 30078) so late joiners get it; heartbeats, notes, presence and hearts are ephemeral events (kind 20078) that relays pass on but do not keep. Anyone who has a room's link can listen.
- Every message is signed. The room code is the first 20 hex characters of the host's public key (kept in the host's browser), and listeners only follow messages signed by that key. Listeners only play pieces that are in the library and have an open licence; pieces this page does not offer for public play (see `SHARE_PERMISSION_FILES`) are never sent.
- While you host or are tuned in, the page keeps the screen awake (Screen Wake Lock), because phones slow down or pause pages once the screen turns off.
- Late joiners start at the right place; listeners re-align if they drift more than 0.35 s. Keyboard notes are played with a 0.35 s buffer to smooth out the network.

### A Piano Player box needed to play

When the owner has switched it on in the app (Registered players, In live rooms) and at least one box is registered, only registered Piano Player boxes can host or perform; this page then only listens (no hosting, no play-along), and rooms of anything else are neither listed nor played. The list comes from the lesson server (`/boxes`): the boxes' public keys, 64 hex digits. A room's kept state carries the box's key (`bk`) and its BIP-340 signature of the SHA-256 of `pianobox-room:<the room's public key>` (`bs`); boxes send both from firmware 2.3.68 on, so install that before registering a box. `schnorr.js` checks the signature (the same file as in the lesson relay).

Hosting: GitHub Pages from this branch (Settings › Pages › Deploy from a branch › `site` / root).
