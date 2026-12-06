# Crate Relay

This is the **full-software** branch: the preserved desktop implementation before simplifying the algorithm for the Data Structures final project. The **final-project** branch contains the simpler class version. The existing **main** branch remains the earlier prototype.

- Full implementation: [full-software](https://github.com/3nboyd/craterelay/tree/full-software)
- Class/video implementation: [final-project](https://github.com/3nboyd/craterelay/tree/final-project)
- How to switch: [version guide](docs/VERSIONS.md)

DJ Setlist Engine is a planned local-first, open-source set-planning tool for DJs who work with local files, edits, white labels, and unreleased music. It will import a DJ library, let the user describe the shape and constraints of a set, and produce several explainable candidate running orders that can be reviewed and exported back into a normal DJ workflow.

The project starts with Rekordbox XML, ordinary audio folders, M3U/M3U8, and Serato history CSV. Serato library support will be versioned and read-only until each format can be tested safely. No Spotify account, cloud catalog, or external AI service is required.

## What makes it useful

- Plan by minutes as well as track count.
- Place anchors and must-play tracks directly on a BPM/key graph.
- Treat transition rules as preferences, not universal musical laws.
- Account for BPM, key, genre, artist spacing, edit/version identity, confidence, and missing metadata.
- Lock any part of a draft and repair only the gaps around it.
- Return multiple diverse candidates and explain every transition score.
- Preserve user files: source libraries are read-only by default, and normal exports are new files.
- Run locally and work with music that streaming APIs cannot identify.

## Status

A functional early desktop workspace is implemented in this folder. It uses Electron, React/TypeScript, a separate Python service, and a local SQLite catalog. It includes a dark desktop UI, midpoint audio previews for accessible local files, and supports VirtualDJ database XML plus optional MyLists import, Rekordbox XML import, list/folder selection, manual set editing, anchors, position/pair locks, embedded covers, an inline set brief, and new-file playlist or numbered text exports.

**A class-level greedy planner is implemented in `backend/craterelay/planner.py`.** It uses a small custom min-heap, dictionaries and sets, with bounded backtracking. It generates valid modeled drafts and explains transition costs, without claiming global optimality. See [the algorithm walkthrough](docs/ALGORITHM_GUIDE.md), [the engine boundary](docs/ENGINE_CONTRACT.md) and [the feature checkpoint](docs/IMPLEMENTATION_STATUS.md).

macOS and Windows are the first-release targets. Packaged builds bundle Python. This Mac can build/test the macOS app; Windows packages must be built and verified on Windows. Signing/notarization and public distribution are still outstanding.

### Develop locally

Use Node 24 and Python 3.13:

```sh
python3 -m venv .venv
# macOS:
.venv/bin/python -m pip install -r backend/requirements.txt
# Windows instead:
# .venv\Scripts\python -m pip install -r backend/requirements.txt
npm ci
npm run build
npm run desktop
```

For frontend hot reload, run `npm run dev`, then launch Electron with `CRATE_DEV_URL=http://127.0.0.1:5173`. The production desktop app loads bundled files without a server.

```sh
npm test
npm run build
npm run package:mac  # run on macOS
npm run package:win  # run on Windows
```

The manual GitHub Actions workflow in `.github/workflows/desktop.yml` builds per-OS installers when this project is placed in a repository and the workflow is explicitly run. It has not been run remotely here.

### Import and export

Choose **Import library** in the app. VirtualDJ lists are separate files; choose the companion MyLists folder to load them. For a moved drive, supply an explicit original/current root mapping. The import report identifies unmatched references rather than guessing matches by title. Reimport replaces only the application's active catalog and workspace.

Export creates a **new** M3U8, VirtualDJ `.vdjfolder`, or project JSON file. Existing files are never overwritten. Playlists reference audio paths, so the original music drive must be available when using those playlists. Project files preserve anchors, locks and the brief, and reopen against the same imported library.

Private USB snapshots under `local-data/` are ignored and excluded from application packages. The app's own catalog lives under its per-user application data directory. No account, upload, cloud backend, or AI service is required.

## Project principles

1. Local-first and offline by default.
2. Read-only imports and reversible exports.
3. Deterministic, explainable recommendations.
4. User metadata wins over automatic analysis unless explicitly overridden.
5. Missing or uncertain data remains visible.
6. A set is a draft for a DJ, not a replacement for judgment or live crowd reading.
7. Format-specific code stays behind adapters so vendor changes do not infect the domain model.

## Scope boundary

The project plans set order; it does not download music, bypass DRM, redistribute tracks, or promise fully automatic live mixing. Audio analysis is optional and local. Direct modification of vendor databases is not part of the initial releases.

## Licensing

The project retains the existing repository’s [MIT license](LICENSE). Bundled font and library notices remain with their assets. Private library snapshots, music files, application databases and generated builds are excluded from Git.

Rekordbox, Serato, Traktor, Mixed In Key, and other product names belong to their respective owners. The project should use standard musical key notation or Open Key as its default public vocabulary and treat other notations only as import/export compatibility formats.
