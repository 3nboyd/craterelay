# Crate Relay

A local DJ set planner built for my Data Structures final project at Notre Dame.

## Open the app

[Download the desktop preview](https://github.com/3nboyd/craterelay/releases/tag/v0.2.0-class-preview).

- **Mac (Apple Silicon):** open the `.dmg`, drag Crate Relay into Applications, then open it from Applications or Spotlight.
- **Windows (x64):** run the `.exe` installer, then open Crate Relay from the Start menu.
- No terminal, Python, or Node.js installation is needed for the packaged app.

The downloads are unsigned v0.2.0 previews and still have the earlier settings bar. This branch contains the latest simplified interface.

Import your DJ library, select songs, and click Generate to arrange them by tempo and key. The class planner uses greedy selection and does not guarantee the best complete order.

![Crate Relay set builder](docs/screenshots/set-builder.png)

## Versions

- **[final-project](https://github.com/3nboyd/craterelay/tree/final-project)** — Class version that I built, using a greedy planner utilizing dictionaries, sets, and weighted transitions.
- **[full-software](https://github.com/3nboyd/craterelay/tree/full-software)** — Currently in development, being rebuilt with more features and utilizing a heap system.

<details>
<summary>Run the latest source</summary>

Requires Node.js 24 and Python 3.13.

```sh
git clone --branch final-project https://github.com/3nboyd/craterelay.git
cd craterelay
```

Mac:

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

</details>

## Project files

- `python/planner.py`, `scoring.py`, `rules.py`: the three algorithm files for the walkthrough.
- `python/backend/`: parsing, database, app support, and the nine Python tests.
- `ui/`: the interface. `desktop/`: the desktop app and audio support.
- `scripts/`: build tools and video examples. `docs/`: algorithm notes and screenshots.

## Tests

In VS Code, open **Testing** (the beaker icon). Expand a test file and class, then click the play button beside a test or group. There are nine tests: three each for planner.py, scoring.py, and rules.py.

The Python tests are in [python/backend/tests](python/backend/tests). You can also run `npm test`, or `npm run test:audio` for the audio tests.

![Library selection and pinned opener](docs/screenshots/library-and-opener.png)

[MIT license](LICENSE)
