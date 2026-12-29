# Classical MIDI library

Free classical MIDI files for the Meghalaya Philharmonic Society Piano Player, and for anyone else who wants them.

- 1,057 tracks in 114 albums: Bach, Vivaldi, Handel, Mozart, Haydn, Beethoven, Schubert, Chopin, Brahms, Tchaikovsky, Rachmaninoff and Debussy.
- Folders go `library/<Composer>/<Genre>/<Album>/`. Each album has a `cover.jpg`, an `info.md` with notes (the composer, how the music works, keys, chords, level, tips) and a `credits.md` with the typesetter and a link to each source score.
- Every file was rendered from a [Mutopia Project](https://www.mutopiaproject.org/) LilyPond score, except the *Notebooks for Anna Magdalena Bach* album, sequenced by Lory Werths and shared with permission, and the *Cello Favourites* album (Arrangements), new ensemble arrangements by Marc Nongmaithem, shared with permission. Five Bach keyboard albums marked *(Bach Central)* (the two books of the Well-Tempered Clavier, the Inventions and Sinfonias, the Goldberg Variations and the Art of Fugue) are MIDI files from [Bach Central](https://www.bachcentral.com/midiindex.html), kept by Bryen Travis; the site names no licence and no sequencer.
- Each album also has a `playlist.m3u` (UTF-8, paths relative to the album folder, lengths in seconds), and `library/all.m3u` lists every piece.
- `manifest.csv` lists every file with its licence, typesetter and source. `index.json` is the same catalogue in the shape the Piano Player reads: each composer has a full name, years and a portrait (`portraits/`) or an emblem, and each album a subtitle, a catalogue line and every track's length (`ms`). The Piano Player draws the album covers from these, in the colours of the look you pick; `cover.jpg` is the same cover in the dark Baroque look.

## Downloading

- **One piece:** open it in `library/` and press *Download raw file*.
- **Everything:** *Code › Download ZIP*.
- **From the Piano Player:** Library › Online library lets you browse, play on the box, and save pieces or whole albums to your phone or PC.

## Licences

Each file keeps the licence of the score it came from (see `manifest.csv` and each album's `credits.md`):

| Licence | Files |
|---|---|
| CC0 1.0 | 518 |
| CC BY-SA 4.0 | 314 |
| CC BY 4.0 | 22 |
| CC BY-SA 3.0 | 13 |
| Public domain | 2 |
| Shared with permission (Lory Werths) | 15 |
| Shared with permission (Marc Nongmaithem, Cello Favourites) | 7 |
| No licence stated (Bach Central) | 133 |

The Bach Central files are shared until their maker asks otherwise. If you made them, or have a question about any file here, write to homeaiserver@gmail.com and we will credit you or take them down.

For CC BY and CC BY-SA files, credit the typesetter named in the manifest and the Mutopia Project. CC BY-SA files must stay under the same licence when you share changes. The album covers and notes are CC BY-SA 4.0, by the Meghalaya Philharmonic Society. The composer portraits are reproductions of public-domain paintings and photographs.
