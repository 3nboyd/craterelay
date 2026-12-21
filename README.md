# Crate Relay

An open-source DJ set planner. Browse your library, shape your set, and find an order that balances tempo and harmonic compatibility.

**No AI. Fully local. Your databases stay read-only.**

No accounts, uploads, subscriptions, or cloud processing. Crate Relay uses a local planning algorithm, not an AI model. Your music and library data stay on your computer.

![Crate Relay set builder with fictional tracks](docs/screenshots/set-builder.png)

## Features

- **Plan your flow.** Adjust the Tempo ↔ Harmony slider, set artist spacing, and generate an editable running order.
- **Keep control.** Drag songs individually or together, prefer the start/middle/end, pin the first or last song, and lock positions or adjacent pairs. Undo edits while shaping the set.
- **Split into acts.** Add a stop/echo-out break to plan sections independently, without scoring a transition across the break.
- **Browse your crates.** Expand nested lists and folders, drag entire lists into a set, and choose Squares, Rows, or Double view. A resizable Sideview keeps another list or your running order nearby.
- **See the musical details.** Switch between standard and color-coded Camelot keys, see interval labels between songs, and preview local audio.
- **Estimate set length.** Choose quick mixes, 50%, 75%, or full songs to see an estimated set time alongside the full-track duration.
- **Save and export.** Autosave your workspace or save a Crate Relay project. Export the running order or a library playlist as text, CSV, M3U8, a VirtualDJ list, a Serato crate, or Rekordbox XML.

Generate arranges up to 100 selected tracks while respecting your constraints. Timing is an estimate; act breaks are planning cues. Crate Relay does not render a mixed audio set.

[Folder shortcuts](docs/screenshots/folder-shortcuts.png) · [Switch libraries](docs/screenshots/database-switcher.png) · [Hide a database](docs/screenshots/database-hide.png) · [Playlist export](docs/screenshots/playlist-export.png)

## Your library stays yours

**Read-only imports and backup protection:** Crate Relay copies supported database files and their relevant playlist files into application storage before reading them. The sidebar switcher opens each library with its own set. Reimporting creates a separate copy. The track paths continue to reference your audio in its original location.

Project files autosave after you first save or open them. Before updating a project file, Crate Relay keeps its previous version in `Recovery`; externally changed projects are protected from automatic overwrite. These are project backups and imported metadata snapshots, not full backups of your original DJ databases or music.

Projects and exports default to `Documents/Crate Relay`. Use the folder button to find them. If Documents is unavailable, Crate Relay uses its app-data folder. Playlist exports create new files rather than overwriting existing ones.

## Supported libraries

| Software  | Import                                           |
| --------- | ------------------------------------------------ |
| VirtualDJ | Browser CSV, database XML, and companion MyLists |
| Serato    | Serato 4 location database, or classic database V2 and Subcrates |
| Engine DJ | Database2/m.db and playlists                     |
| Rekordbox | XML and classic USB DeviceSQL export.pdb         |

Use **Database import** to choose a file or scan a drive, then switch between imported libraries from the sidebar. For VirtualDJ CSV, include file path, duration, BPM, and key. Missing metadata stays visible.

See [database support and format limits](docs/DATABASES.md) and [the Pioneer USB workflow](docs/DATABASES.md#prepare-a-pioneer--alphatheta-usb). Use Rekordbox or VirtualDJ to prepare the writable destination USB.

## Run from source

Requires Node.js 24 and Python 3.13. Current development happens on `full-software`.

```sh
git clone --branch full-software https://github.com/3nboyd/craterelay.git
cd craterelay
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm ci
npm run build
npm run desktop
```

On Windows, use `python -m venv .venv` and `.venv\Scripts\python.exe` for the Python commands. The macOS app is unsigned; Windows execution is not yet verified. Older class-preview downloads do not include the current features.

[Contributing](CONTRIBUTING.md) · [Verification and packaging](docs/VERIFICATION.md) · [Planner details](docs/ENGINE_CONTRACT.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

Legacy: this project began as a data structures final; the original coursework is preserved on [`final-project`](https://github.com/3nboyd/craterelay/tree/final-project).
