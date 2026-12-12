# Planner interface

`backend/craterelay/planner.py` is a pure Python core. It finds a feasible seed using heap-ranked choices and bounded backtracking, then applies constraint-checked block relocations, swaps and optional-track replacements. It imports no Electron, database, XML or audio code. The result is a bounded heuristic, not a proven optimum.

## Request boundary

The renderer sends `generate({workspace, poolIds})` over the native bridge. `planning_service.py` validates the project, filters the catalog pool, adds required tracks, groups locked adjacent chains into indivisible blocks, translates anchors and invokes `generate_plan`.

Workspace version remains 2. Existing version 1/2 documents remain readable. New brief fields are optional for compatibility:

- `mode`: `all`, `tracks` or `minutes`. New workspaces default to `all`.
- `scoring`: `tempoWeight`, `keyWeight`, `genreWeight`, each finite from 0 to 3; defaults are 1. Zero ignores that component.
- `playFraction`: finite from 0.1 to 1; new workspaces use 0.75. Older projects without this field retain full-song timing (1.0).
- Entry `peak`: optional boolean. A peak is required; the UI also creates a position anchor when marking an unanchored peak. It is a manual intent marker, not an energy measurement.

Settings persist default scoring and play fraction. Saved project briefs take precedence when reopened. New sets inherit current defaults.

The normalized core request includes:

- `tracks`: IDs, artists, estimated duration, original `fullDuration`, BPM, key and genre.
- `blocks`: disjoint lists of IDs, including locked chains.
- `required`, `fixed`, `fixedByTrack`, `timeAnchors` and optional `closer`.
- `mode`, `targetCount`, `targetSeconds`, `durationTolerance`, `maxTracks`.
- `artistSpacingSeconds`, `allowSemitoneShift`, `transition` and `scoring`.
- Optional search limits: `maxSeconds`, `maxStates`, `branchLimit`, `maxOptimizationChecks`.

The application translates all-pool arrangement to an exact count after eligibility filtering. A pool above 100 tracks produces a clear error, not a silent truncated set. Required tracks outside the selected pool are included.

## Results and validation

Core statuses are `ok`, `no_solution`, and `search_limit`. Successful output includes ordered IDs, per-song steps, chosen semitone shifts, performance keys, estimated start times, score and search statistics. `optimal` is always false. The service adds `fullDurationSeconds` separately from estimated `seconds` and reconstructs entries with original anchors, locks and peak markers.

The service independently checks IDs, uniqueness, count/duration, fixed slots, required songs, pairs, timed anchors, artist spacing and allowed shifts. The renderer applies the result only while the originating workspace remains current. Failed requests leave the old draft intact; a successful generation is undoable. Manual edits invalidate stale scores and shift suggestions.

Stats include seed states, scored edges, backtracks, improvement count and optimization checks. Optimization accepts only strictly lower-cost valid states. Search and local improvement share a default five-second budget, with up to 2,000 seed states, eight branches per state and 2,000 improvement checks. A limited failure is not a proof of infeasibility.

## Timing and musical assumptions

- At most 100 tracks. Exact count in tracks/all modes.
- Estimated timing equals each full duration multiplied by `playFraction`; cue trimming and transition overlaps are not measured.
- Minute targets allow ±5%, capped at 60 seconds.
- Elapsed anchors allow ±1 second; clock and intermediate minute-progress anchors allow ±30 seconds. Clock anchors wrap across midnight.
- Count/all progress anchors map to positions; minute 0%/100% anchors mean opener/closer.
- Artist spacing uses estimated start times and tagged names, split on common collaboration delimiters. Aliases and every naming convention are not resolved.
- Missing duration excludes optional tracks and causes an actionable error for required tracks. Unknown BPM/key incurs a penalty, rather than becoming a fabricated match.
- Key scores are tag-based heuristics affected by transition style and user weight. ±1-semitone controller suggestions are separate from half/double-time tempo interpretation. Previews and playlist exports do not transpose audio.
- Continuous pitch effects without controller key lock are not modeled and are disclosed in result notes.
- Peaks do not imply an automatically detected energy level, curve or audio analysis.
