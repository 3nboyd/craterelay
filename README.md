# Crate Relay

A local DJ set planner. Choose your tracks, pin the moments that matter, and build an editable running order around them.

No account, uploads, subscriptions, or cloud service. Your music and DJ databases stay on your computer.

![Crate Relay set builder with fictional tracks](docs/screenshots/set-builder.png)

## Build a set

1. Import a VirtualDJ browser CSV, VirtualDJ database XML, or Rekordbox XML.
2. Select a crate or pick tracks. Generate arranges the whole eligible selected pool; there is no count or duration target to configure.
3. Use a song’s **⋯** menu to place it toward the start/end, anchor it as the first/last song, or lock a position or pair.
4. Add an **act break** after a song when you want to stop or echo out, then Generate and review each act. Undo restores the previous draft.
5. Export a new numbered text list, M3U8 playlist, VirtualDJ list, or project JSON.

**Settings** has one Tempo ↔ Harmony slider: move left to favor similar tempos or right to favor compatible keys. Genre never affects the order. Choose how much of each song you usually play: quick mixes (25%), 50%, 75%, or full songs. The set shows both estimated playing time and the sum of full song durations.

The set spans the top of the workspace, with a compact library below it. A small running-order list beside the map shows every song with its cover, key and BPM; it scrolls independently and follows edits to the set. Assign one or several songs to Start, Middle or End to prefer the first, middle or final third of their act. These are flexible preferences; exact pins and locks take priority. The app does not estimate energy from BPM or analyze song energy. Timing uses your chosen song fraction, so it is a planning estimate rather than a rendered mix with measured overlaps.

Drag songs in the set to see their new positions before dropping. Use Cmd/Ctrl-click or Shift-click to select several songs, then drag them together or right-click for group actions. In the library, checkboxes also select tracks. Start/Middle/End preferences are explicit menu actions, and **Clear section preference** removes them.

Choose **Squares**, **Rows** or **Double** above the library. **Open side list** gives each pane its own source, search and view, so you can browse two lists together. Click any key badge to switch the whole workspace between standard and Camelot notation; matching wheel positions share a color. This changes display only. **Generate** sits at the bottom right of the set viewer.

![Song options with anchor shortcuts](docs/screenshots/song-options.png)

![Tempo–harmony balance and one-click mixing pace](docs/screenshots/settings.png)

Act breaks are planning cues for where you intend to stop or echo out. Each act keeps its current songs and closing track during regeneration; newly selected tracks join the final open act. The first song after a break has no tempo, key or key-shift penalty from the previous act. Exact anchors and locks still apply. The app does not render an echo effect or mixed audio.

## Import your library

| Input                  | Supported metadata                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------- |
| VirtualDJ browser CSV  | File path, title, artist, remix, duration, BPM, key, album and genre when supplied |
| VirtualDJ database XML | Track metadata, cues, loops and optional companion MyLists                         |
| Rekordbox XML          | Collection, playlists, track metadata and cue/loop records                         |

For the simplest VirtualDJ import, display **File Path**, **Length**, **BPM** and **Key** in the browser, then choose **Browser Options → Export browser view → CSV**. CSV needs file paths; missing metadata remains visible. UTF-8 and UTF-16, comma, semicolon and tab delimiters are supported.

For a moved drive, enter an explicit original/current root mapping. Tracks are matched by path, never guessed by title. Playlists reference your music files, so their drive must be available in your DJ software. Binary Serato, Engine and Pioneer libraries are not supported.

Imports replace this app's active library and set; save a project copy first. Source databases and audio tags are read-only. Exports create new files and refuse to overwrite existing ones.

## Run from source

This is the **full-software** development branch. The completed **[final-project](https://github.com/3nboyd/craterelay/tree/final-project)** coursework branch is preserved separately.

Use Node.js 24 and Python 3.13:

```sh
git clone --branch full-software https://github.com/3nboyd/craterelay.git
cd craterelay
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm ci
npm run build
npm run desktop
```

On Windows, use `python -m venv .venv` and `.venv\Scripts\python.exe -m pip install -r backend/requirements.txt` instead of the two Python commands above.

For hot reload, run `npm run dev`, then launch Electron with `CRATE_DEV_URL=http://127.0.0.1:5173`. Browser-only mode is a UI preview; native import, planning and export run in the desktop app.

## Validate and package

```sh
npm test                 # Python core, import, project and persistence tests
npm run test:ui-models   # group moves, constraints and key notation
npm run test:audio       # local audio streaming and seeking
npm run build            # TypeScript + production UI
npm run test:release     # isolated Electron walkthrough, fictional library + screenshots
npm run package:mac      # build on macOS
npm run package:win      # build on Windows
```

The desktop walkthrough uses its own app-data directory under ignored `work/`; it never reads your personal catalog. The older desktop, graph and generation commands are compatibility aliases for this same isolated suite.

Packages bundle Python and frontend assets. The GitHub Actions packaging workflow can build macOS and Windows installers. Local macOS verification does not establish Windows execution, signing or notarization. Existing v0.2.0 class-preview downloads predate these changes; build this branch to use the current features.

## How the planner works

The Python core builds a valid draft with heap-ranked candidates and bounded backtracking, then improves it with block swaps, relocations and optional-track replacements. Every accepted move is checked against anchors, required tracks, exclusions, pair locks, artist spacing and the selected pool. The service independently validates the result before the app applies it.

Generation arranges the selected pool, up to 100 tracks per set. Search is bounded; a failed search does not prove that the constraints are impossible. Results are explainable heuristics, not a guaranteed global optimum or a promise that every transition will sound right. Controller key-shift suggestions do not transpose previews or playlist files.

See [the engine contract](docs/ENGINE_CONTRACT.md), [current scope](docs/PROJECT_PLAN.md), [competitor research](docs/COMPETITIVE_REVIEW.md), and [verification notes](docs/VERIFICATION.md).

## Contribute

Start with [CONTRIBUTING.md](CONTRIBUTING.md). Synthetic fixtures are welcome; please keep music, personal databases, catalogs and private snapshots out of issues and pull requests. Security reporting is described in [SECURITY.md](SECURITY.md).

[MIT license](LICENSE). Font license notices stay with their bundled assets. Product names belong to their respective owners.
