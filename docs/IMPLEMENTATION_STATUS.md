# Desktop checkpoint — 0.2.0

Updated December 6, 2026. Product: **Crate Relay**. Branch: **final-project**. The fuller planner is preserved on **full-software**.

Working:

- Dark Electron/React desktop app with a bundled Python service and local SQLite catalog.
- Read-only VirtualDJ XML plus optional MyLists import; synthetic-fixture-tested Rekordbox XML collection/list reader.
- Lists/folders, selection, UI sorts/metadata filters and current-source search with a separate Other folders result group.
- Manual BPM graph with key/BPM cards, embedded album artwork when available, preview controls and drag/keyboard reordering.
- One-click anchors from library or graph, inline timed-anchor editing, position locks, pair locks, must-play/exclude flags and undo.
- Inline set brief with length/count, start, transitions and ±1-semitone permission. Secondary artist-spacing, explicitness and key-lock rules are in a disclosure.
- Settings page with persistent artwork visibility, preview-start and default-export preferences.
- Midpoint audio preview, pause/resume, scrubber, volume and 15-second skips. Exact-path media resolution and native per-file relinking do not edit source files.
- Automatic local saving; project JSON v2 and migration from v1 preserving selections/order/anchors/locks.
- New-file numbered text, M3U8, VirtualDJ `.vdjfolder` and project JSON exports.

Removed: all energy UI/model inputs, the energy canvas, the brief popup, and absolute min/max BPM constraints. The older research plan is archived and superseded by PROJECT_PLAN.md.

Class version: a simple Python greedy scan over an implicit weighted graph, using a list, dictionary and set. There is no heap, recursion or backtracking. Music parsing/scoring and eligibility checks are separate helpers. The scan can get stuck where the fuller planner succeeds; a dead end is not a proof that the request is impossible. Generate uses the selected pool or current source, preserves required/locked/anchored constraints, saves explanations and controller key-shift suggestions, and supports undo. It returns a feasible modeled draft, not a globally optimal result. Preview audio is not transposed. Rich alternatives, automatic repair and cue/overlap-aware timing remain future work.

Still planned: additional vendor binary readers, full-library media availability checks, portable project relinking, owner-supplied timing/scoring, Windows execution verification, Intel Mac builds, signing/notarization and public distribution.

Private library evidence: 2,801 VirtualDJ tracks and 5,590 cue records; 98 MyLists files parsed. With the explicit D: mapping, 482 list references remain unmatched rather than guessed. Artwork and audio are read from accessible source files and are not bundled with the app.
