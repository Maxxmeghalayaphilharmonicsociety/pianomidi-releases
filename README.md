# Classical MIDI library

Free classical MIDI files for the Meghalaya Philharmonic Society Piano Player, and for anyone else who wants them.

- 1392 tracks in 140 albums: Bach, Vivaldi, Handel, Mozart, Haydn, Beethoven, Schubert, Chopin, Brahms, Tchaikovsky, Scriabin, Rachmaninoff, Debussy, seasonal music and arrangements.
- Folders go `library/<Composer>/<Genre>/<Album>/`. Each album has a `cover.jpg` and an `info.md` with notes about the work, the typesetter and a link to the source score.
- Every file outside the *in Performance* albums was rendered from a [Mutopia Project](https://www.mutopiaproject.org/) LilyPond score, except the *Notebooks for Anna Magdalena Bach* album, sequenced by Lory Werths and shared with permission, and the *Cello Favourites* album (Arrangements), new ensemble arrangements by Marc Nongmaithem, shared with permission.
- Each album also has a `playlist.m3u` (UTF-8, paths relative to the album folder, lengths in seconds), and `library/all.m3u` lists every piece.
- `manifest.csv` lists every file with its licence, typesetter and source. `index.json` is the same catalogue in the shape the Piano Player reads: each composer has a full name, years and a portrait (`portraits/`) or an emblem, and each album a subtitle, a catalogue line and every track's length (`ms`). The Piano Player draws the album covers from these, in the colours of the look you pick; `cover.jpg` is the same cover in the dark Baroque look.

## Performances (added December 2026)

Albums whose name ends in *in Performance* are recordings of real pianists turned into MIDI, not rendered scores. They keep the player's timing, touch and pedal. Most were transcribed by software, so a few notes may be wrong or missing.

- `Piano` albums come from [GiantMIDI-Piano](https://github.com/bytedance/GiantMIDI-Piano) (Kong, Li, Chen and Wang, 2020), **CC BY 4.0**.
- `Piano non-commercial` albums come from [Aria-MIDI](https://huggingface.co/datasets/loubb/aria-midi) (Bradshaw and Colton, 2025) and, for one sonata, [MAESTRO v3](https://magenta.tensorflow.org/datasets/maestro) (Hawthorne and others, 2019), **CC BY-NC-SA 4.0**. **You may not use these files commercially.** Credit the source and share changes under the same licence.
- Changes made: sets were cut into single pieces, silence at the start was removed and titles were added.

## Downloading

- **One piece:** open it in `library/` and press *Download raw file*.
- **Everything:** *Code › Download ZIP*.
- **From the Piano Player:** Library › Online library lets you browse, play on the box, and save pieces or whole albums to your phone or PC.

## Licences

Each file keeps the licence of the score it came from (see `manifest.csv` and each album's `info.md`):

| Licence | Files |
|---|---|
| CC0 1.0 | 558 |
| CC BY-SA 4.0 | 317 |
| CC BY 4.0 | 370 |
| CC BY-SA 3.0 | 14 |
| **CC BY-NC-SA 4.0 (non-commercial use only)** | 109 |
| Public domain | 2 |
| Shared with permission (Lory Werths) | 15 |
| Shared with permission (Marc Nongmaithem, Cello Favourites) | 7 |

For CC BY and CC BY-SA files from scores, credit the typesetter named in the manifest and the Mutopia Project; for the *in Performance* albums, credit the collection named there. CC BY-SA files must stay under the same licence when you share changes. The album covers and notes are CC BY-SA 4.0, by the Meghalaya Philharmonic Society. The composer portraits are reproductions of public-domain paintings and photographs.
