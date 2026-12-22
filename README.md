# Online library page

The public web page for the Piano Player's online library. It is a static page (`index.html`, `app.js`, `seal.png`) that reads everything live from the `library` branch of this repository: `index.json`, `manifest.csv`, each album's `info.md` and the MIDI files. A new album pushed to `library` shows here at once; this branch never needs to change for that.

- Albums, covers (drawn the way the box draws them), notes, credits and licences.
- Play in the browser (sampled grand piano, General MIDI instruments, or your own .sf2 SoundFont), or on a MIDI device through Web MIDI. Network MIDI (RTP-MIDI) works when the computer has joined the session (rtpMIDI on Windows, Audio MIDI Setup on a Mac), because it then appears as a MIDI device.
- Speed, key and volume controls; a piece or a whole album; download any open-licence file.
- Pieces with the licence `Permission` play and download here too: the owner confirmed on Dec 22, 2026 that the permission covers public sharing (`SHARE_PERMISSION_FILES` in `app.js`).

When you change `app.js`, raise the `?v=` number on its script tag in `index.html`, so browsers fetch the new copy.

Hosting: GitHub Pages from this branch (Settings › Pages › Deploy from a branch › `site` / root).
