# Crate Relay — current scope

Updated December 14, 2026. This document supersedes the archived research proposal. The `full-software` branch is for ongoing open source development; `final-project` remains the completed coursework version.

## Product

A local desktop tool for choosing tracks, arranging a set around DJ-selected moments, and exporting new playlist files. It does not modify vendor databases or audio tags, render mixes, or require accounts or uploads.

## Current workflow

1. Import a populated VirtualDJ CSV, VirtualDJ XML with optional MyLists, or Rekordbox XML.
2. Browse lists/folders, search, filter and choose a pool. Switch between square cards, full rows or double columns; open a second library pane with its own source and search.
3. Arrange all eligible selected tracks without setting a count, duration, clock time or transition style.
4. Use compact cards and a three-dot menu for placement, first/last or timed anchors, and locks. Put the full-width set above a dense library. Split the draft with act-break dividers and generate independently inside each act.
5. Set the tempo–harmony balance and usual play fraction with one-click Settings controls.
6. Generate from the bottom-right set action; review costs, preview local audio, and undo as needed. Select multiple songs with modifiers or library checkboxes, right-click for group actions, and drag together with live position previews before dropping. Click key badges to toggle standard/Camelot notation with consistent wheel colors.
7. Export numbered text, M3U8, VirtualDJ list or project JSON. Save/reopen project copies.

## Implementation

Electron owns native dialogs, sandboxed IPC, media streaming and new-file writes. React owns the workspace and direct editing controls. Python owns read-only adapters, local SQLite, project compatibility and planning.

The planner builds a valid heap-ranked seed with bounded backtracking, then improves it through block moves and optional replacement. A separate service validates successful output. See ENGINE_CONTRACT.md for constraints, limits and estimation assumptions.

The graph displays BPM and manual order. Section preferences aim for the first, middle or last third without overriding exact pins or locks; no energy score is derived from BPM. Full duration and estimated performance duration are displayed separately.

## Remaining scope

Audio-derived energy, cue/overlap-aware timing, automatic audio transitions, multiple diverse plans, format-specific binary adapters and exact optimality are not implemented. They should not be advertised as current features. Contributor fixtures and reproducible isolated checks are required for new adapters and planner rules.

Cross-platform source/build configuration is present. Windows execution, Intel Mac installation, signing/notarization and clean-machine verification require their own platform evidence before stable binary release claims.
