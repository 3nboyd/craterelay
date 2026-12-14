# Desktop checkpoint — December 12, 2026

Product: **Crate Relay**, branch `full-software`. The completed Data Structures version remains on `final-project`.

Implemented:

- Read-only VirtualDJ XML, optional MyLists, Rekordbox XML and single-file browser CSV import.
- Lists/folders, source-aware search, selection, metadata filters and ordering.
- Compact full-width set graph above a dense library, with three-dot song menus, first/last and timed anchors, locks, flexible sections, act-break dividers, must-play/exclude flags, reorder and undo.
- All selected eligible tracks, without a top planning row or length targets; optional rules live in Settings.
- One tempo–harmony balance slider, no genre penalty, animated one-click settings; mixing pace presets and separate full/estimated time totals.
- Constraint-preserving heap/backtracking seed with bounded local improvement and independent output validation.
- Transition explanations and optional ±1-semitone controller suggestions.
- Local audio previews, seek/pause/volume, exact-path relinking and embedded covers.
- Autosave, project v2 persistence and v1 migration; reopening projects preserves their scoring/timing choices.
- New-file text, M3U8, VirtualDJ list and project exports.
- Synthetic-fixture Python tests and isolated Electron walkthrough with screenshots; source CI and per-OS packaging workflow.

No automatic audio energy analysis, mix rendering, cue-aware duration measurement, multiple diverse plans, or binary Serato/Engine/Pioneer library support is claimed. Planning is capped at 100 tracks and does not guarantee a globally optimal or musically perfect order.

See VERIFICATION.md for current checks and platform limits. Existing class-preview downloads predate this checkpoint.
