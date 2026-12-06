# Crate Relay — Data Structures final project

This is the **final-project** branch: the simpler version for the class video. The fuller desktop app and its heap/backtracking planner are preserved on [full-software](https://github.com/3nboyd/craterelay/tree/full-software). The earlier `main` branch is unchanged.

## The algorithm to present

Start with [python/planner.py](python/planner.py). It has one function, `generate_plan`, and uses:

- a **list** to keep the songs in playback order;
- a **dictionary** to find each song by its id;
- a **set** to track songs already used;
- a **greedy walk through an implicit weighted graph**: scan valid next choices, pick the cheapest, and repeat.

There is no heap, recursion, backtracking, copied search tree, branch limit or deadline tuning in this version. A choice is final. The result can be worse than the fuller planner, and the simple walk can get stuck even when another order would work. It reports that honestly and keeps the existing draft.

The three files to present are together at the top of the Python folder:

```text
python/
  planner.py       # main algorithm, about 99 lines including comments
  scoring.py       # music transition costs
  rules.py         # valid choices and stopping conditions
  backend/         # parsing, catalog, services, requirements and tests
```

Supporting files handle details outside the main class algorithm:

| File | Job |
| --- | --- |
| `backend/parsing.py` | Key labels, including the Camelot lookup table. |
| `scoring.py` | BPM/key/genre transition costs and controller-shift suggestions. |
| `rules.py` | Check positions, anchors, locked blocks, must-play room and artist spacing. |
| `backend/planning_service.py` | Translate app settings and independently validate the result. |

See [the short video walkthrough](docs/ALGORITHM_GUIDE.md), [interface details](docs/ENGINE_CONTRACT.md), and [how to switch versions](docs/VERSIONS.md).

## The app

Crate Relay is a local Electron/React app with a Python backend and SQLite catalog. It imports VirtualDJ XML with optional MyLists, plus fixture-tested Rekordbox XML. It supports browsing/search, manual set editing, local audio previews, anchors/locks, count or duration targets, and new-file playlist/text/project exports. It does not change the original DJ library or audio tags.

The supporting rule checks still reject invalid candidates; the simpler planner does not guarantee that it will find a way to satisfy all of them. For a straightforward demo, choose a small pool, plan by track count, set artist spacing to 0, and optionally pin an opener.

## Run locally

Use Node 24 and Python 3.13:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r python/backend/requirements.txt
npm ci
npm run build
npm run desktop
```

On Windows, use `python -m venv .venv` and `.venv\Scripts\python` instead. Windows configuration exists, but Windows execution and installers have not been verified.

```sh
npm test
node scripts/python.cjs scripts/demo_planner.py
npm run test:audio
```

The three-song demo prints `a -> b -> c`, cost `3.3237`, and `Optimal? False`.

To rebuild the unsigned Apple Silicon Mac app:

```sh
npm run build
npm run bundle:python
npx electron-builder --mac --dir --publish never
```

The app is created under `release/mac-arm64/Crate Relay.app`. Intel Mac support and signed/notarized distribution are unverified.

## Saved versions and local data

Both source versions are on GitHub. Switch with `git switch full-software` or `git switch final-project`, then rebuild. Generated apps do not automatically change when source branches change.

Private snapshots, music, personal databases, dependencies and generated builds are excluded from Git. The app keeps its own catalog in the user's application-data folder. Tests use temporary or separate copied catalogs.

The project keeps the repository's existing [MIT license](LICENSE). Bundled fonts and libraries include their notices.
