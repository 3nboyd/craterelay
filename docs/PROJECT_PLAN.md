# Crate Relay — current product plan

Updated December 6, 2026 for the **final-project** branch. The fuller software is preserved on **full-software**. This document supersedes the archived research plan.

## Product

A downloadable, local desktop app for macOS and Windows that imports a DJ library, helps the DJ choose a pool of tracks and arrange a set, and exports a playlist or simple numbered text list. The application does not edit vendor databases or music tags.

Energy scoring, energy curves, and energy analysis are removed from the product scope. The set view visualizes actual BPM and key. Absolute minimum/maximum BPM constraints are removed from the brief.

## User workflow

1. Import a supported full database file, with a companion lists folder when that format needs one.
2. Browse lists or music folders. Select all in a view, deselect, or pick individual tracks.
3. Search in the current source. Matching tracks elsewhere appear in a separate Other folders group inside the same results box.
4. Add tracks to the set graph. Horizontal position is the manual running order; vertical position is BPM. Unknown BPM stays in a separate lane.
5. Pin a library result or graph card to create a position anchor in one click. Edit elapsed-time, clock-time or progress anchors inline. Lock positions or adjacent pairs as needed.
6. Edit set length, start time, transition style and the half-step key-shift preference directly above the graph. Artist spacing, explicitness and controller key lock are secondary rules in an inline disclosure.
7. Preview local audio from the middle, inspect cues and source metadata, then reorder or replace tracks manually.
8. Export a new M3U8, VirtualDJ list, project JSON or numbered UTF-8 text file.

Album covers are read from embedded audio artwork when available. Their absence does not block browsing or planning. No online artwork lookup is performed. The settings gear opens a page for artwork visibility, preview start position, default export format and library information.

## Implementation boundaries

- **Electron main:** native dialogs, isolated IPC, Python lifecycle, controlled audio streaming, new-file export and artwork thumbnails.
- **React/TypeScript:** dark interface, source selection/search, manual BPM graph, inline anchors/brief, settings and preview controls.
- **Python services:** read-only adapters, provenance/raw fields, application SQLite, project validation/migration, embedded-artwork reading and export serialization.
- **Python algorithm:** the simple core in `planner.py` scans candidate blocks and keeps the cheapest valid choice, using a list, dictionary and set. It has no heap, recursion or backtracking. Parsing, music costs, and app rule checks are separate helpers. It returns a feasible modeled draft or an honest greedy-dead-end result; a feasible request can be missed.

The visual set graph draws the manual order. It is not a candidate-transition graph or an optimization result.

## Data and compatibility

VirtualDJ XML and companion MyLists are supported. Rekordbox XML collection/list reading is supported with synthetic fixture coverage. Serato, Engine and Pioneer binary readers remain future work; backed-up files are not automatically supported formats.

Store raw and normalized BPM/key, duration, source paths, lists, cues/loops and other supplied tags. Preserve unknowns. Explicit root mappings and exact relative paths can resolve moved-drive media; do not merge tracks by title.

The app stores its own catalog in per-user application data. Private USB snapshots and music are excluded from packages. Project JSON version 2 preserves the brief, selected pool, ordered entries, anchors and locks. Version 1 projects migrate without losing these selections or anchors; retired fields are dropped.

The half-step checkbox records `allowSemitoneShift`: the scoring helper may consider controller key shifts of ±1 semitone. It is distinct from half/double-time tempo matching and does not transpose audio previews or automatically change a track's displayed key.

## Next steps

1. Review direct graph and anchor editing with the owner.
2. Review and understand the implemented class-level core with ALGORITHM_GUIDE.md and its tests.
3. Keep independent output validation for IDs, anchors, locks, time/artist/count constraints and exclusions. This validation is implemented.
4. Add richer progress/cancel, alternative plans and repair later. Single-result generation and transition explanations are implemented.
5. Extend read-only vendor/version adapters and clean up stale source/path references.
6. Build and exercise the Windows installer on Windows, then complete signing/notarization and clean-machine installation checks for public distribution.

The Mac app is currently the locally verified preview. The Windows build configuration is present but Windows execution is unverified. No public release or publication is authorized by this plan alone.
