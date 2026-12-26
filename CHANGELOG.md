# Changelog

## 0.10.0

- Mark priority tracks from the track menu to keep them in every generation.
- Show a Harmony Fit score for each generated track and suggest cuts when removing a track could improve nearby key matches.
- Keep a suggested track with one click, or remove it and generate a new order.
- Autosave new sets in Documents/Crate Relay/Projects. Start a new set, open a saved set, or resume an autosaved set on launch.
- Ask whether to save the active set before closing.

## 0.9.1

- Open Folders first and pin deep folders as one-click, per-library shortcuts.
- Hide imported database copies from the switcher and restore them with their saved sets.
- Export the current set or the playlist open in the browser from a compact format picker.

## 0.9.0

- Keep local copies of imported DJ metadata and companion playlists for independent, switchable libraries.
- Import Serato 4 drive libraries and resolve Engine DJ playlist links to tracks copied from another Engine library.
- Export the current running order or an imported playlist with existing audio paths.
- Add CSV and Serato crate exports alongside M3U8, VirtualDJ lists and Rekordbox XML.
- Document CDJ USB preparation through Rekordbox and VirtualDJ.

## 0.4.0 — December 13, 2026

- Make song cards compact, with advanced placement, anchors, locks and removal in a three-dot menu.
- Add First song and Last song anchor shortcuts.
- Add act-break dividers: each act is generated independently, with no musical transition cost across the break.
- Keep existing act membership and its closing song during regeneration; newly selected tracks go to the final open act.
- Put the full-width set above a denser library to show more songs at once.

## 0.3.2 — December 12, 2026

- Remove the top planning row: no start time, transition style, track-count or minute target.
- Generate arranges all selected eligible tracks; timing remains an estimate shown with the set.
- Move optional artist spacing, content policy and controller options into Settings.
- Use the tempo–harmony slider as the sole musical scoring preference.
- Convert legacy clock anchors to elapsed time while retaining their timing tolerance.

## 0.3.1 — December 12, 2026

- Replace the peak marker with flexible Start/Middle/End placement, for individual songs or a selected group.
- Simplify transition preferences to a single Tempo ↔ Harmony slider.
- Remove genre from all transition scoring.
- Replace Settings dropdowns with animated one-click choices for mixing pace, preview start and export format.
- Preserve older project anchors and preferences when reopening them.

## 0.3.0 — December 12, 2026

- Arrange the whole selected pool without requiring a duration target.
- Tune tempo, key and genre costs through presets and individual sliders.
- Choose a mixing pace and see estimated set time alongside full song duration.
- Mark peak moments directly on the graph and preserve anchors, positions and locked pairs during regeneration.
- Improve feasible drafts with bounded block moves and optional-track replacements.
- Explain weighted transition costs and report optimization checks.
- Import a single populated VirtualDJ browser CSV, including UTF-8/UTF-16 and common delimiters.
- Preserve legacy project timing and project-specific preferences; serialize rapid settings changes safely.
- Fix timed opener search pruning.
- Replace personal-library desktop checks with isolated fictional fixtures and generated audio.
- Add current screenshots, setup/contribution/security docs and source CI.

The separate `final-project` branch preserves the completed coursework version. Older class-preview downloads do not include these features. This remains a development preview; signing and target-platform verification limits are documented in the README.
