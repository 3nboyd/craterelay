# Verification history

Branch: **final-project**. Earlier heap/backtracking checkpoints below describe the preserved **full-software** implementation. Current class-version results are recorded at the end.

## Initial checkpoint — November 30, 2026

The checked story is: native file selection → Python XML adapter → application SQLite → React collection → manual set → project save/reopen → new-file playlist export.

- TypeScript strict/no-unused compilation and Vite production build passed.
- Eight Python tests passed: read-only import and metadata preservation, list order/root mapping, failed-import rollback, XML external entity rejection, project round trip and duplicate rejection, export escaping/order and no overwrite, synthetic Rekordbox import, and the explicitly absent algorithm.
- Electron source run passed full native-bridge integration with the private SanDisk snapshot.
- Packaged macOS ARM64 `.app` passed the same integration checks using its bundled Python executable, including restart persistence.
- Native dialogs were stubbed in automation to select local test paths; actual IPC, filesystem reads/writes, Python process, SQLite and rendering were exercised.
- Manual editor automation passed folder browsing, search, cue filter, HTML drag reorder, undo, clock/progress anchors, pointer and keyboard energy edits, and the minimum 1100×720 layout.
- No renderer exceptions were observed in the full integration check.
- All 269 private snapshot files still match their original SHA-256 manifest after development/testing.
- Runtime dependency audit reported zero vulnerabilities.

The real-data check imported 2,801 tracks, 98 lists and 5,590 cue entries. Smart Crate 1 resolved 44 references with the explicitly supplied D: mapping; 482 references across all lists remained unmatched and were reported. No title-based matching was performed.

Not verified: Windows execution/installer, Intel Mac, signing/notarization, full-library media availability, arbitrary third-party library formats, or import into actual DJ software. Playlist files were checked for order and contents, not loaded into live DJ applications.

At the initial UI checkpoint the algorithm was still a stub; the 0.2.0 section below supersedes that checkpoint. Timing remains a full-track sum.

## Dark UI and audio preview update (0.1.1)

Dark mode is the default. Barlow / Barlow Condensed fonts are bundled locally under their OFL licenses. Main controls and track text are larger; promotional labels and persistent technical footers have been removed. The energy curve is explicitly a target; track energy remains unknown.

A play control in the library, manual set, and track inspector uses a shared player that starts at the audio file's midpoint. The bottom player offers pause/resume, a scrubber, volume and 15-second skips. Missing paths can be relinked through a native file dialog, stored only in the application catalog. Vendor metadata, audio tags and USB files are never edited. A private tokenized protocol streams only catalog-selected files and supports byte-range seeking.

Verified against actual MP3, FLAC and M4A files from the mounted SanDisk, including midpoint position, track switching, pause/resume, scrubbing, missing-file feedback, relinking and stopping playback. Nine Python tests and two byte-range streaming tests passed.

## 0.1.2 graph and inline workflow

Twelve Python tests and two byte-range streaming tests pass. New cases cover v1→v2 project migration preserving anchors, dropping retired controls, semitone-permission persistence, numbered text ordering, and application settings. Native-bridge UI automation covers other-folder search, one-click library pinning, embedded artwork from the USB, inline clock anchors, fixed-position protection, manual graph reordering, settings toggles, text export and restart persistence. Generation was still unimplemented at the 0.1.2 checkpoint; see the implemented 0.2.0 core below.

## 0.2.0 class-level planner

35 Python tests pass, including heap ordering, key normalization, half/double-time versus semitone distinction, greedy/non-optimal behavior, required/fixed/paired/timed constraints, spacing, midnight/progress anchors, duration/count targets, search-limit reporting, malformed metadata and preserved source state. Two audio byte-range tests also pass. UI automation verifies Generate through the actual native/Python/SQLite/rendering flow, fixed opener preservation, explanations, undo, failure preserving the old set, and restart persistence.

A read-only benchmark against the 2,801-track app catalog found a 12-track result in about 0.14 seconds and a 90-minute result in about 0.24 seconds on this Mac. These are observations from those cases, not guaranteed limits or proof of set quality.

## December 6, 2026: readable algorithm and video comments

The live planner now uses explicit loops for required-song checks and cost totals, temporary variables for heap swaps, string checks for key parsing, and a separate `make_next_state` helper. Lowercase comments explain the data structures, scoring rules, constraints, copied state, recursion and search limits. The three-song demo and algorithm guide were updated to match.

- All 38 Python tests passed. Added regression cases cover key-label spacing and invalid endings, artist spacing inside locked blocks, and an expired time limit.
- A reproducible comparison with the pre-edit source matched 2,769 key labels and all result fields for 600 varied requests: 210 successful orders, 192 exhausted searches and 198 limited searches. The comparison froze the deadline clock to compare decisions independently of runtime; it is not a performance benchmark. Inputs were unchanged.
- The source Electron app passed `npm run test:generation`.
- The Python backend was rebuilt with `npm run bundle:python`, and the unsigned Apple Silicon app was rebuilt with `npx electron-builder --mac --dir --publish never`.
- The rebuilt app passed the same generation check with `CRATE_TEST_APP` pointing to `release/mac-arm64/Crate Relay.app`: native bridge, Python generation, fixed opener, explanations, undo, half-step permission, failed generation preserving the draft, and save/restart persistence.
- Both the project demo and standalone demo returned `a -> b -> c`, cost `3.3237`, with `optimal` false.

The source backup and reproducible comparison script are under `work/planner-before/` and `work/check-planner-refactor.py`. Integration checks used separate copied test catalogs. This update does not establish Windows or Intel Mac execution support.

### Helper-file split for the video

Moved `parse_key` and `key_name` into `parsing.py`, and `key_cost` and `transition_cost` into `scoring.py`. The main planner now contains 381 lines, down from 555, focusing on the custom heap, block checks, state copying and search. Short line-specific comments appear beside code; broader explanations stay above their sections.

All eight class/function definitions have identical Python syntax trees to the pre-split source, excluding comments and source locations. All 38 tests passed, as did the same 2,769-label/600-request comparison and standalone demo. The Python bundle and Apple Silicon app were rebuilt, and the packaged generation integration check passed with the new module imports, including undo and save/restart persistence. The pre-split backup is under `work/planner-before-split/`.

## December 6, 2026: final-project branch

The fuller implementation was committed and pushed to `full-software` at `291be4716af8da217dce6e7a6db4411a00159de5` before simplifying it. The existing remote `main` remained at `481559ac8dc9bb6df2e9ff5cc2399514d89b26f8`.

The class planner is one 92-line function, including comments and whitespace. It uses a list, dictionary, set and a running minimum over eligible next blocks. The heap, recursion, path copying, backtracking, required-song priority bonus and search-limit tuning have been removed. Parsing/scoring remain supporting helpers; `rules.py` keeps candidate eligibility checks separate from the choice algorithm.

Checks completed for this version:

- All 36 Python tests passed, including 100 seeded random count/fixed/required cases, locked blocks, spacing, timing, duration/closer checks, input preservation, and honest greedy failure. Obsolete heap and backtracking-limit tests remain with the full version; class tests cover its deliberately weaker behavior instead.
- A test demonstrates a feasible request that greedy misses, then finds it when given the successful opener. Another shows a locally cheapest order costing 101 while an alternative costs 3.
- A genuine `greedy_dead_end` preserves both the caller's workspace and the saved catalog draft, with no partial result entries.
- TypeScript compilation and the Vite production build passed.
- Source Electron generation integration passed.
- The bundled Python backend and unsigned Apple Silicon app were rebuilt. The packaged app passed generation through the native bridge, pinned opener preservation, explanations, undo, semitone preference, invalid-target preservation, and save/restart persistence.
- The standalone five-file demo returned `a -> b -> c`, total cost `3.3237`, and `Optimal? False`.

The current algorithm identifier is `greedy-scan-v1`. There is no optimality guarantee, no proof of infeasibility on failure, and no new Windows/Intel/signing verification. Private snapshots and personal catalogs remain outside Git; integration checks use separate copied catalogs.


## Oral exam preparation

Added lowercase comments for the running-minimum sentinel, ties, disjoint blocks and app bookkeeping. The main planner is now 99 lines including comments, with unchanged executable syntax. Corrected the stale heap reference in the scoring helper.

Reformatted the VirtualDJ metadata reader and SQLite catalog setup/load for a readable one-minute walkthrough. All 36 Python tests passed. All 2,801 parsed records from the private XML snapshot and the entire loaded application catalog matched the preceding implementation exactly.

The recording setup uses a separate SQLite backup in `work/oral-exam-profile`, opened from a read-only source connection. It starts with Smart Crate 1, 44 selected candidates, target 6, spacing 0, shifts disabled and one pinned opener. Its actual UI sequence passed: Generate produced six unique songs with the opener preserved, explanations opened, Undo restored one song, and regeneration succeeded. The test left that recording profile reset to one opener. Personal catalogs and generated recording assets remain ignored by Git.

VS Code tasks provide the three-song Python demo, a Mac recording-profile reset/launch, and Python checks. The oral script and personal narrative are local outputs rather than repository files.

## Presentation file organization

Moved the three presentation modules to `python/planner.py`, `python/scoring.py`, and `python/rules.py`. Parsing, catalog, application services, requirements and tests now live under `python/backend/`. Updated imports, the desktop service entry point, demo/recording setup, test discovery, packaging search paths and the build workflow. The planner remains 99 lines including comments; the algorithm is unchanged.

All 36 Python tests and the three-song demo passed after relocation. Source Electron generation integration passed, including undo and save/restart persistence. The rebuilt standalone Python bundle loaded the copied 2,801-track catalog and generated a six-song result using the relocated modules. Saved VS Code workspaces point at the new Python import root. Historical paths above describe their earlier checkpoints; `full-software` retains its preserved structure.
