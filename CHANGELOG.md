# Changelog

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
