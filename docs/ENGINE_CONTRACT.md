# Planner interface

The implemented algorithm lives in `backend/craterelay/planner.py`. It uses a custom min-heap, dictionaries, sets, a greedy walk through an implicit directed weighted graph, and limited backtracking. See ALGORITHM_GUIDE.md for the class presentation walkthrough.

Key-label parsing and display names live in `parsing.py`; musical transition costs live in `scoring.py`. The planner imports these helpers so its source stays focused on the data structures and search. The request/result interface is unchanged.

## Application entry point

The renderer sends `generate({workspace, poolIds})` over the native bridge. `backend/craterelay/planning_service.py` validates the workspace, reads catalog records, filters excluded/ineligible tracks, adds required/anchored/locked tracks to the pool, groups locked pairs, and translates clock/progress anchors.

It calls the pure `generate_plan(request)` function with normalized tracks and constraints. The algorithm imports no Electron, database, XML or audio code.

Normalized request fields:

- `tracks`: ID, title, tagged artists, positive known duration, BPM/key and genre.
- `blocks`: disjoint lists of song IDs; a block is one song or a locked adjacent chain.
- `required`: all must-play, anchored and locked song IDs.
- `fixed` / `fixedByTrack`: exact zero-based slot requirements in both directions.
- `timeAnchors`: ID to target seconds and tolerance.
- `closer`: optional required last song.
- `mode`, `targetCount`, `targetSeconds`, `durationTolerance`, `maxTracks`.
- `artistSpacingSeconds`, `allowSemitoneShift`, `transition`.
- Optional test/search limits: `maxSeconds`, `maxStates`, `branchLimit`.

## Result

The core returns `ok`, `no_solution` or `search_limit`. A successful result has ordered IDs, a per-song step list, start times, edge costs, chosen semitone shifts, planned performance keys, total full-track duration, score and search statistics. `optimal` is always false.

The application service independently checks returned IDs, count/duration, fixed slots, required songs, locked pairs, time anchors, artist spacing and allowed shifts. It reconstructs saved graph entries with the original anchor/lock fields. The renderer applies the result only if the user has not changed the workspace while generation was running. It saves the plan summary and explanations through the normal autosave path. Failed generation leaves the prior draft intact; successful generation is undoable.

Manual changes to order, brief, must-play or exclusion rules clear stale scoring/shift suggestions. Renaming a set does not invalidate its plan. Regeneration preserves fixed track positions and pair adjacency; it may choose new controller-shift suggestions.

## Modeled limits

- Count targets are exact and capped at 100 tracks.
- Duration targets allow ±5%, capped at 60 seconds; no overlap or cue trimming is modeled.
- Elapsed-time anchors allow ±1 second; clock and intermediate duration-progress anchors allow ±30 seconds. Clock times wrap across midnight.
- Count-mode progress anchors map to slots; duration 0%/100% means opener/closer.
- Artist spacing uses tagged artist starts, with common comma/semicolon/feat splitting; aliases and every collaboration naming style are not resolved.
- Missing/invalid durations exclude a track; a required one causes a clear error. Unknown key/BPM carries a penalty instead of a guessed value.
- Half-step permission enables ±1-semitone controller suggestions, separate from half/double-time BPM interpretation. Previews and ordinary playlists do not transpose audio.
- Key costs are heuristic tag comparisons. Continuous pitch changes from tempo adjustment without key lock are not modeled and are disclosed in result notes.
- The default search tries up to 8 candidates per state, 2,000 expanded states, 5 seconds and 100 tracks. A limited failure is not a proof of infeasibility.

No energy input, curve, score or analysis is part of the planner.
