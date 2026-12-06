# Simple planner interface — final-project branch

`backend/craterelay/planner.py` runs a greedy scan using a list, dictionary and set. There is no heap, recursion, backtracking, search deadline or branch limit. The fuller implementation is preserved on `full-software`.

## Inputs

The app sends its workspace and selected pool through Electron to `planning_service.py`. That service validates the workspace, filters excluded/ineligible tracks, includes required songs, groups locked chains, and translates anchors into plain values.

The core's normalized request contains:

- `tracks`: ids, titles, artists, durations, bpm, key and genre;
- `blocks`: disjoint nonempty lists of song ids; a locked chain is one block;
- `required`, `fixed`, `fixedByTrack`, `timeAnchors`, and optional `closer`;
- `mode`, `targetCount`, `targetSeconds`, `durationTolerance`, and `maxTracks`;
- `artistSpacingSeconds`, `allowSemitoneShift`, and `transition`.

A fresh scan chooses the lowest-cost valid next block. Ties keep the first block in input order. There is no required-song priority bonus; rule checks reserve enough count slots or duration for remaining required songs.

## Results

- `ok`: the walk found an order that satisfies the modeled rules. `optimal` remains false.
- `greedy_dead_end`: no next candidate fits the current partial order. Another order may still work. No partial order is applied to the app.

Success includes `order`, `steps`, `seconds`, `score`, `algorithm: greedy-scan-v1` and statistics. `backtracks` stays zero for compatibility with saved plan records; the code does not backtrack.

The service independently checks returned ids, uniqueness, required songs, count/duration, fixed slots, locked pairs, timed anchors, spacing and allowed shifts. The renderer only applies an `ok` result if the workspace has not changed during generation. Failed generation preserves the existing draft; success can be undone.

## Supporting helpers

- `parsing.py`: numeric keys and display labels;
- `scoring.py`: musical transition costs;
- `rules.py`: candidate eligibility and the goal check;
- `planning_service.py`: app input conversion and independent output validation.

## Modeled limits

Count targets are exact and capped at 100 songs. Duration targets allow ±5%, capped at 60 seconds. Timing adds full track lengths without cue trimming or overlap. Elapsed anchors allow ±1 second; clock and duration-progress anchors allow ±30 seconds. Artist spacing uses tagged artist start times. Missing durations exclude tracks; unknown bpm/key gets a penalty. Key shifts are controller suggestions and do not transpose previews or exported audio.

These rules can cause the simple greedy walk to fail on a feasible request. It does not retry different prefixes or prove infeasibility. For an easy class demo, use a small pool, a track-count target, no artist-spacing requirement and optionally a fixed opener.
