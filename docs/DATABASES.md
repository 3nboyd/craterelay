# Database libraries

Crate Relay imports read-only snapshots into its own local catalog. Use **Import library → Find databases on a USB or folder**, then choose a detected software database. The sidebar database button switches between imported copies. Each copy keeps its own tracks, lists, set, anchors and located-audio overrides. Importing again creates another copy; it does not discard the previous set.

| Source    | Read support                                                           | Limits                                                                                                                                                                     |
| --------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VirtualDJ | Browser CSV/TSV, database XML, companion MyLists                       | Existing path-based import; no title guesses                                                                                                                               |
| Serato    | `_Serato_/database V2` and neighboring `Subcrates/*.crate`             | Classic database V2 format; not newer encrypted/SQLite library formats. Smart-crate rules, cues and waveforms are not imported                                             |
| Engine DJ | `Engine Library/Database2/m.db`, `Track`, `Playlist`, `PlaylistEntity` | Metadata, analyzed BPM, numeric key and linked playlist order. Cues/waveforms are not imported. A nonempty WAL/journal must be saved/checkpointed by the DJ software first |
| Rekordbox | Collection XML or USB `PIONEER/rekordbox/export.pdb`                   | USB DeviceSQL tracks, BPM, key tables and playlists. No PDB cue/beatgrid import. Encrypted `exportLibrary.db` / OneLibrary and desktop `master.db` are not decoded         |

Missing BPM/key stays missing. Engine's analyzed tempo takes precedence over the file-tag tempo. Keys are decoded from the software's own representation, then the UI can display standard or Camelot notation. Read adapters never analyze or retag audio.

Native SQLite opens with `mode=ro&immutable=1` and query-only mode, and never creates a journal on the source. Imports fail before replacing app data if a source is malformed. Switching snapshots is transactional. Importers cap file sizes, row counts and malformed page chains. Generated test databases live under ignored `work/` or temporary directories; personal/USB databases are not test fixtures.

## CDJ handoff

Choose **Rekordbox / CDJ handoff** in Export to create a new Rekordbox XML playlist with the current order and metadata. Import that XML into Rekordbox, review it, then let Rekordbox prepare/export the USB for the target player. Crate Relay does not produce a standalone player-ready DeviceSQL/OneLibrary USB, copy audio, or write player databases. Hardware round trips have not been verified.

## Format references and attribution

- [Serato's DatabaseV2 description](https://support.serato.com/hc/en-us/articles/204194250-What-is-the-DatabaseV2-file) and [Mixxx's Serato container notes](https://github.com/mixxxdj/mixxx/wiki/Serato-Database-Format).
- [Engine's third-party database guidelines](https://support.enginedj.com/support/solutions/articles/69000834165) and [libdjinterop's musical-key enumeration](https://github.com/xsco/libdjinterop/blob/main/include/djinterop/musical_key.hpp). The mapping is the Engine enumeration, not chromatic order. No libdjinterop code is bundled.
- The DeviceSQL reader is vendored from [fragmede/rekordbox-pdb](https://github.com/fragmede/rekordbox-pdb/tree/ee3bac2f22ca11a5ce61eea35f8cb951c246eaef), version 0.1.0, commit `ee3bac2f22ca11a5ce61eea35f8cb951c246eaef`, under MIT. Local changes bound strings, page directories, page chains and row counts. Its license is retained in [desktop/third-party/rekordbox-pdb-LICENSE](../desktop/third-party/rekordbox-pdb-LICENSE) and included in the app bundle. Only the reader is bundled, with no vendor-database write code.
- [Rekordbox EXPORT mode manual](https://cdn.rekordbox.com/files/20250925103803/rekordbox7.2.3_manual_EN.pdf) describes preparing player media in Rekordbox.
