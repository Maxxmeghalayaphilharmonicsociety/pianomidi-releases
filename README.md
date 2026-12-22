# Online library page

The public web page for the Piano Player's online library. It is a static page (`index.html`, `app.js`, `seal.png`) that reads everything live from the `library` branch of this repository: `index.json`, `manifest.csv`, each album's `info.md` and the MIDI files. A new album pushed to `library` shows here at once; this branch never needs to change for that.

- Albums, covers (drawn the way the box draws them), notes, credits and licences.
- Play in the browser (sampled grand piano, General MIDI instruments, or your own .sf2 SoundFont), or on a MIDI device through Web MIDI. Network MIDI (RTP-MIDI) works when the computer has joined the session (rtpMIDI on Windows, Audio MIDI Setup on a Mac), because it then appears as a MIDI device.
- Speed, key and volume controls; a piece or a whole album; download any open-licence file.
- Pieces with the licence `Permission` are listed but not offered to play or download here (`SHARE_PERMISSION_FILES` in `app.js`).

## Live room (`room.js`)

Press **Live room** to open a room and share its link. Everyone who opens the link and taps **Tune in** hears what the host plays on this page, in time, on whatever they picked under Sound: the page's grand piano, General MIDI, their own SoundFont, or their own digital piano over Web MIDI. The host can also play live from a MIDI keyboard, and can let listeners play along.

- No sound is sent. The room passes which piece is playing, its position, speed and pause state (every 2 seconds and on every change) and keyboard notes. Each listener's browser plays them itself.
- Messages go through a free public MQTT relay over WebSocket, with no account: HiveMQ's public broker, or EMQX's if HiveMQ does not answer (the link says which). Anyone who has a room's link can listen.
- The host's browser keeps a signing key; the room code is made from it, and listeners only follow messages signed by that key. Listeners only play pieces that are in the library and have an open licence; `Permission` pieces are never sent.
- Late joiners start at the right place; listeners re-align if they drift more than 0.35 s. Keyboard notes are played with a 0.35 s buffer to smooth out the network.

Hosting: GitHub Pages from this branch (Settings › Pages › Deploy from a branch › `site` / root).
