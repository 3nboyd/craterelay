# Planner interface

`backend/craterelay/planner.py` is a pure Python core. It finds a feasible seed using heap-ranked choices and bounded backtracking, then applies constraint-checked block relocations, swaps and optional-track replacements. It imports no Electron, database, XML or audio code. The result is a bounded heuristic, not a proven optimum.

## Request boundary

The renderer sends `generate({workspace, poolIds})` over the native bridge. `planning_service.py` validates the project, filters the catalog pool, adds required tracks, groups locked adjacent chains into indivisible blocks, translates anchors and invokes `generate_plan`.

Workspace version remains 2. Existing version 1/2 documents remain readable. New brief fields are optional for compatibility:

- `mode`: always `all` in saved application workspaces. Retired track-count/minute targets are removed during migration. The pure core retains count/time primitives for developer tests.
- `scoring`: `tempoWeight` and `keyWeight`, each finite from 0 to 3; defaults are 1. The UI balance slider maps left-to-right to `(tempo,key)=(2,0)` through `(1,1)` to `(0,2)`. Legacy genre weights are discarded; genre never contributes to cost.
- `playFraction`: finite from 0.1 to 1; new workspaces use 0.75. Older projects without this field retain full-song timing (1.0).
- Entry `section`: optional `start`, `middle` or `end`. These are flexible preferences for the first, middle or final third. Assigned tracks are required, but their section does not override exact anchors, position locks or locked pairs. Legacy peak markers are retired while their anchors and required inclusion are preserved.

Settings persist default scoring and play fraction. Saved project briefs take precedence when reopened. New sets inherit current defaults.

The normalized core request includes:

- `tracks`: IDs, artists, estimated duration, original `fullDuration`, BPM and key.
- `blocks`: disjoint lists of IDs, including locked chains.
- `required`, `fixed`, `fixedByTrack`, `timeAnchors` and optional `closer`.
- `mode`, `targetCount`, `targetSeconds`, `durationTolerance`, `maxTracks`.
- `artistSpacingSeconds`, `allowSemitoneShift`, `transition` `scoring` and `sections`.
- Optional search limits: `maxSeconds`, `maxStates`, `branchLimit`, `maxOptimizationChecks`.

The application translates all-pool arrangement to an exact count after eligibility filtering. A pool above 100 tracks produces a clear error, not a silent truncated set. Required tracks outside the selected pool are included.

## Results and validation

Core statuses are `ok`, `no_solution`, and `search_limit`. Successful output includes ordered IDs, per-song steps, chosen semitone shifts, performance keys, estimated start times, score and search statistics. `optimal` is always false. The service adds `fullDurationSeconds` separately from estimated `seconds` and reconstructs entries with original anchors, locks and section preferences. Each step includes `sectionCost` separately from musical transition costs.

The service independently checks IDs, uniqueness, pool count, fixed slots, required songs, pairs, timed anchors, artist spacing and allowed shifts. The renderer applies the result only while the originating workspace remains current. Failed requests leave the old draft intact; a successful generation is undoable. Manual edits invalidate stale scores and shift suggestions.

Stats include seed states, scored edges, backtracks, improvement count and optimization checks. Optimization accepts only strictly lower-cost valid states. Search and local improvement share a default five-second budget, with up to 2,000 seed states, eight branches per state and 2,000 improvement checks. A limited failure is not a proof of infeasibility.

## Timing and musical assumptions

- At most 100 tracks. Exact count in tracks/all modes.
- Estimated timing equals each full duration multiplied by `playFraction`; cue trimming and transition overlaps are not measured.
- Application generation arranges the whole eligible pool; it has no user-facing count or minute target.
- New elapsed anchors allow ±1 second. Legacy clock anchors convert to elapsed time using the saved start clock across midnight; converted clock/intermediate duration-progress anchors retain ±30 seconds through `toleranceSeconds`.
- Count/all progress anchors map to positions; minute 0%/100% anchors mean opener/closer.
- Artist spacing uses estimated start times and tagged names, split on common collaboration delimiters. Aliases and every naming convention are not resolved.
- Missing duration excludes optional tracks and causes an actionable error for required tracks. Unknown BPM/key incurs a penalty, rather than becoming a fabricated match.
- Key scores are tag-based heuristics controlled by the tempo–harmony balance; retired transition styles never affect costs. ±1-semitone controller suggestions are separate from half/double-time tempo interpretation. Previews and playlist exports do not transpose audio.
- Continuous pitch effects without controller key lock are not modeled and are disclosed in result notes.
- Section preferences measure song midpoint progress through the whole selected set. Their soft penalty is 18 times distance outside the requested third; competing musical costs can outweigh it. No automatic energy level, curve or audio analysis is implied.

## Act breaks

Entry `breakAfter` is an optional boolean. It marks the track as the closing song of its act. A break cannot also lock a transition to the following track. No pause duration or echo effect is rendered.

With breaks present, all existing draft tracks are retained in their current act. Additional selected tracks join the final unbroken act, or start a new act after a trailing break. An empty trailing act is not generated. Each act is planned separately with its closer fixed as last; artist history, controller shifts and incoming musical cost reset at act boundaries. Section preferences apply to thirds within that act.

Global position/progress and elapsed anchors remain global: the service converts them to act-local offsets, generates the act, then restores global start times. A global anchor outside its current act fails clearly instead of moving the track across a break. Search time is shared across acts with a reserved share for each remaining act.

Output steps optionally carry zero-based `actIndex`. At an act opener, `tempoCost`, `keyCost`, `shiftCost` and semitones are zero; a conflicting soft section preference can still contribute `sectionCost`. Independent validation checks membership, closing songs and these boundary costs against the input partition.

Project JSON retains break flags. Numbered text exports include act headings and stop/echo-out cues; M3U8 includes safe comments. Ordinary playlists preserve track order and do not perform an audio stop automatically.
