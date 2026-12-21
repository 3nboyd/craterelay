# Database libraries

Crate Relay imports read-only snapshots into its own local catalog. Use **Import library → Find databases on a USB or folder**, then choose a detected software database. The sidebar database button switches between imported copies. Each copy keeps its own tracks, lists, set, anchors and located-audio overrides. Importing again creates another copy; it does not discard the previous set.

To tuck away a database, open its three-dot menu in the switcher and choose **Hide database**. Restore it from **Hidden databases**. Hiding preserves the local copy and its set.

In **Folders**, use a folder's shortcut icon to pin it above the tree. Click the shortcut to open that folder directly. Each database keeps its own shortcuts.

| Source    | Read support                                                           | Limits                                                                                                                                                                     |
| --------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VirtualDJ | Browser CSV/TSV, database XML, companion MyLists                       | Existing path-based import; no title guesses                                                                                                                               |
| Serato    | Serato 4 `Library/location.sqlite`, or classic `database V2` and `Subcrates/*.crate` | Plain location database, tags and saved crates. Smart-crate rules, cues and waveforms are not imported. A nonempty WAL/journal must be checkpointed first. |
| Engine DJ | `Engine Library/Database2/m.db`, `Track`, `Playlist`, `PlaylistEntity` | Metadata, analyzed BPM, numeric key and linked playlist order, including tracks copied from another Engine library. Cues/waveforms are not imported. Save a pending WAL/journal first. |
| Rekordbox | Collection XML or USB `PIONEER/rekordbox/export.pdb`                   | USB DeviceSQL tracks, BPM, key tables and playlists. No PDB cue/beatgrid import. Encrypted `exportLibrary.db` / OneLibrary and desktop `master.db` are not decoded         |

Missing BPM/key stays missing. Engine's analyzed tempo takes precedence over the file-tag tempo. Keys are decoded from the software's own representation, then the UI can display standard or Camelot notation. Read adapters never analyze or retag audio.

Native SQLite opens with `mode=ro&immutable=1` and query-only mode, and never creates a journal on the source. Imports fail before replacing app data if a source is malformed. Switching snapshots is transactional. Importers cap file sizes, row counts and malformed page chains. Generated test databases live under ignored `work/` or temporary directories; personal/USB databases are not test fixtures.

## Export a set or list

Open a playlist in the main browser to make it available in **Export**, alongside your current set. Exports reference existing audio paths, including path mappings and located files. Keep the source media available when opening the exported list.

| Destination | File and next step |
| --- | --- |
| VirtualDJ | Save a `.vdjfolder` in the computer's VirtualDJ **MyLists** folder and open it from **My Lists**. [VirtualDJ list format](https://virtualdj.com/wiki/Lists.html) |
| Serato | With Serato closed, put the exported `.crate` in `_Serato_/Subcrates` on the volume holding the tracks, using a new name. For music on a protected drive, use a writable copy with the same relative paths. Use M3U8 or CSV for a list spanning multiple volumes. [Serato Subcrates documentation](https://support.serato.com/hc/en-us/articles/204022904-What-is-in-the-_Serato_-folder) |
| Playlist-compatible apps or spreadsheets | Use M3U8 for playlists, CSV for a spreadsheet, or TXT for a readable running order. |

## Prepare a Pioneer / AlphaTheta USB

1. Export **Rekordbox XML** and set it as the imported XML library in Rekordbox preferences. Open the XML browser, then import the playlist into your collection. Confirm that the audio paths resolve. [Rekordbox XML import](https://rekordbox.com/en/support/developer/?lang=en)
2. In Rekordbox **EXPORT** mode, connect a writable destination drive formatted for your player. For a blank drive, export the playlist to the new device. For an existing drive, back it up first and select the existing device when exporting the playlist. To bring playlists from an existing device into the collection, use **Import Playlist** under **Devices**. [Rekordbox EXPORT mode manual](https://cdn.rekordbox.com/files/20251202174516/rekordbox7.2.8_manual_EN.pdf#page=103)
3. Alternatively, open the exported VirtualDJ list in **My Lists**, right-click it, choose **Export → CDJ**, and select the destination and compatibility for your player. VirtualDJ can initialize a supported blank drive from its OneLibrary browser. [VirtualDJ CDJ export](https://virtualdj.com/manuals/virtualdj/interface/database/cdjexport.html)

Use a separate writable destination if the original drive must stay read-only. Rekordbox or VirtualDJ creates the player database and copies audio. CDJ hardware round trips have yet to be verified.

## Format references and attribution

- [Serato's DatabaseV2 description](https://support.serato.com/hc/en-us/articles/204194250-What-is-the-DatabaseV2-file) and [Mixxx's Serato container notes](https://github.com/mixxxdj/mixxx/wiki/Serato-Database-Format).
- [Engine's third-party database guidelines](https://support.enginedj.com/support/solutions/articles/69000834165) and [libdjinterop's musical-key enumeration](https://github.com/xsco/libdjinterop/blob/main/include/djinterop/musical_key.hpp). The mapping is the Engine enumeration, not chromatic order. No libdjinterop code is bundled.
- The DeviceSQL reader is vendored from [fragmede/rekordbox-pdb](https://github.com/fragmede/rekordbox-pdb/tree/ee3bac2f22ca11a5ce61eea35f8cb951c246eaef), version 0.1.0, commit `ee3bac2f22ca11a5ce61eea35f8cb951c246eaef`, under MIT. Local changes bound strings, page directories, page chains and row counts. Its license is retained in [desktop/third-party/rekordbox-pdb-LICENSE](../desktop/third-party/rekordbox-pdb-LICENSE) and included in the app bundle. Only the reader is bundled, with no vendor-database write code.
- [Rekordbox EXPORT mode manual](https://cdn.rekordbox.com/files/20250925103803/rekordbox7.2.3_manual_EN.pdf) describes preparing player media in Rekordbox.
