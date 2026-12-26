# Crate Relay

A desktop DJ set planner for building a running order from the music you already have. Crate Relay works locally and imports your DJ library read-only.

![Crate Relay set builder with fictional tracks](docs/screenshots/set-builder.png)

## Features

- **Build a set around tempo and key.** Generate an editable running order from up to 100 selected tracks. Adjust the tempo and harmony balance, set artist spacing, and add breaks between acts.
- **Review harmonic fit.** See how well each generated track matches its neighbors. Mark a priority track to keep it in every generation, or review suggested cuts when a track weakens the key flow.
- **Shape the order by hand.** Drag tracks or whole playlists into your set, pin an opener or closer, and lock tracks or pairs in place. Preview audio and switch between standard and Camelot keys.
- **Jump to deep folders.** Bookmark a folder to give it a one-click shortcut above the folder tree. Each imported library keeps its own shortcuts.
- **Switch libraries.** Import VirtualDJ, Serato, Engine DJ, and supported rekordbox libraries. Keep a separate set with each library and hide or restore library copies from the switcher.
- **Save and export.** Sets autosave under `Documents/Crate Relay/Projects`. Start a new set, open a saved set, or resume your last autosaved set on launch. Export the current set or open playlist as CSV, text, M3U8, a VirtualDJ list, a Serato crate, or rekordbox XML.

[Folder shortcuts](docs/screenshots/folder-shortcuts.png) · [Database switcher](docs/screenshots/database-switcher.png) · [Playlist export](docs/screenshots/playlist-export.png)

## Install

Get Crate Relay from [GitHub Releases](https://github.com/3nboyd/craterelay/releases/latest).

- **Mac (Apple Silicon)** — Open the `.dmg` and drag Crate Relay into Applications. The Mac app is unsigned and unnotarized.
- **Windows (x64)** — Run the `.exe` installer and open Crate Relay from the Start menu. The installer builds in CI. Interactive Windows testing is still pending.

## Build your first set

1. Use **Database import** to select a library file or scan a USB drive. Crate Relay copies the supported metadata locally and keeps the audio paths pointing to your music.
2. Browse **Folders** or **Lists**, select tracks, and add them to the set. Click **Generate** for a suggested order.
3. Review the **Harmony Fit** scores and any **Suggested cuts**. **Keep** marks a track as a priority, and **Remove** takes it out of the set. Click **Generate** again after a cut.
4. Use **Save** or **Save As** for project files, or **Export** to send your running order to DJ software. To export a saved library playlist, open it in the main browser first.

| Software | Supported imports |
| --- | --- |
| VirtualDJ | Browser CSV, database XML, and MyLists |
| Serato | Serato 4 location database or legacy database V2 and Subcrates |
| Engine DJ | `Database2/m.db` and playlists |
| rekordbox | Collection XML and classic USB `export.pdb` |

For a Pioneer / AlphaTheta player, use the exported XML in rekordbox or the exported list in VirtualDJ to prepare the USB. See [database compatibility and export workflows](docs/DATABASES.md).

## About the project

I started Crate Relay as my Data Structures final project at Notre Dame. The original submission and its greedy planner are on the [`final-project` branch](https://github.com/3nboyd/craterelay/tree/final-project). This branch contains the current desktop app.

[Build from source and contribute](CONTRIBUTING.md) · [Planner details](docs/ENGINE_CONTRACT.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
