# Crate Relay

A local DJ set planner. Import a music library, choose songs, and generate an order based on tempo and musical key.

Built for my Data Structures final project at Notre Dame.

[Download the desktop preview](https://github.com/3nboyd/craterelay/releases/tag/v0.2.0-class-preview) — Windows x64 installer and macOS Apple Silicon disk image. Python and Node.js are included in the packaged app; no separate installation is needed.

![Crate Relay set builder](docs/screenshots/set-builder.png)

## Features

- Import VirtualDJ databases and playlists, or Rekordbox XML.
- Browse songs by BPM, key, artist, and genre.
- Generate a set by song count or duration.
- Pin songs, keep transitions together, and set artist spacing.
- Preview local audio and edit the order manually.
- Export text, M3U8, VirtualDJ lists, or a saved project.

The app stores its catalog locally and does not modify your original library or audio files.

![Library selection and pinned opener](docs/screenshots/library-and-opener.png)

## Versions

- **[final-project](https://github.com/3nboyd/craterelay/tree/final-project)** — class version. A greedy planner using dictionaries, lists, sets, and weighted transitions.
- **[full-software](https://github.com/3nboyd/craterelay/tree/full-software)** — development version with a heap and bounded backtracking.
- **[main](https://github.com/3nboyd/craterelay/tree/main)** — original prototype.

The class planner picks the cheapest valid next choice. It does not guarantee the best complete order and can get stuck with restrictive settings. Timing uses full song lengths, without mixing overlap.

## Run from source

Requires Node.js 24 and Python 3.13.

```sh
git clone --branch final-project https://github.com/3nboyd/craterelay.git
cd craterelay
```

macOS:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r python/backend/requirements.txt
```

Windows (PowerShell):

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r python/backend/requirements.txt
```

Then, on either platform:

```sh
npm ci
npm run build
npm run desktop
```

## Code

The interface uses React, TypeScript, and Electron. The backend uses Python and SQLite.

- [planner.py](python/planner.py) — greedy selection and current state.
- [rules.py](python/rules.py) — constraints and stopping conditions.
- [scoring.py](python/scoring.py) — tempo and key costs.
- [backend/](python/backend) — imports, storage, exports, and app services.

Run checks with `npm test` and `npm run test:audio`. Run the small algorithm example with `npm run demo:planner`.

## Desktop builds

The [Desktop packages workflow](https://github.com/3nboyd/craterelay/actions/workflows/desktop.yml) builds macOS and Windows packages on their respective operating systems. Both builds passed tests and a bundled-backend import/generation check. Windows desktop behavior still needs manual testing. Builds are unsigned and may trigger operating-system warnings about an unverified publisher.

To build locally, run `npm run package:mac` on macOS or `npm run package:win` on Windows. Packaged builds include Python; users do not need to install it separately.

## License

[MIT](LICENSE)
