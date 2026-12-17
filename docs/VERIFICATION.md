# Verification — 0.8.0

Checked December 16, 2026 on Apple Silicon macOS. All public screenshots use fictional tracks. Personal catalogs and music are not needed for these checks.

## Repeatable source checks

| Command                                   | Result                                                                                                                                                                                 |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                                | 88 passing Python tests covering imports, hardened XML parsing, CSV encodings/delimiters, immutable source files, project migration, preferences, constraints, timing and optimization |
| `npm run test:ui-models`                  | 7 passing tests for stable group moves, constraints, act markers and key mappings                                                                                                      |
| `npm run test:audio`                      | 2 passing streaming/range tests                                                                                                                                                        |
| `npm run test:projects`                   | 6 passing tests for project targets, recovery, external edits, source-file protection, bindings and byte limits                                                                        |
| `npm run test:source-tree`                | Nested groups, parent playlists, empty folders, duplicate names and POSIX/Windows/UNC paths                                                                                            |
| `npm run test:files`                      | Native File commands, default folder, autosave, recovery, Save As, Open and restart bindings                                                                                           |
| `npm run test:layout`                     | Folder alignment, pointer and keyboard resizing, Sideview collapse, trash/Undo and nonoverlapping set cards                                                                            |
| `npm run build`                           | TypeScript and production UI build pass                                                                                                                                                |
| `npm run test:databases`                  | Synthetic Serato, Engine and Pioneer imports, USB-folder discovery, independent database sets/restart, XML handoff and unchanged source hashes                                         |
| `npm run test:release`                    | Isolated Electron walkthrough passes                                                                                                                                                   |
| `npm run test:preview`                    | Generated local WAV plays from its midpoint, pauses and resumes                                                                                                                        |
| `npm audit --omit=dev --audit-level=high` | No production dependency vulnerabilities reported at this checkpoint                                                                                                                   |

The desktop walkthrough also checks interactive tutorial clicks and left/right navigation reaching real controls, entering/exiting demo without changing the saved catalog, timestamped autosave, and that the side Running order matches the saved set, sidebar list drops route to either browser or the set with confirmation for nonempty sets, bottom side tabs can be opened and removed, and live group drag previews without saving on hover, canceled drags, one-step Undo, multi-selection right-click actions, all three library layouts with at least four main tiles per row, no side search or native dropdowns, and source selection through the left sidebar, global key-notation toggling and color stability, persisted display preferences, and the accent-colored Generate button at the bottom right.

The desktop walkthrough checks compact song menus, first/last anchor shortcuts, act membership and closing songs, zero musical boundary costs, act exports/restart persistence, the full-width set above a dense two-column library, and all-pool arrangement, unique IDs, fixed opener, timed anchor overriding a flexible section preference, position/pair locks, manual reorder/undo, failure preserving the draft, pace summaries, tempo–harmony balance and one-click settings persistence, all five export formats across the two walkthroughs, restart persistence, native CSV import, source immutability, minimum 1100×720 layout and absence of renderer errors. It verifies at least four square columns and 12 fully visible main-library tracks at 1440×900, and 8 tracks in Double view at 1100×720, along with complete card bounds. It writes screenshots and fixture files to an isolated ignored `work/release-check-*` directory.

Independent review also exercised 80 adversarial constraint cases combining fixed positions, a locked pair, timed opener, play fractions and scoring weights. All produced valid results after fixing timed-anchor prefix pruning. A separate 60-case optimizer check found no score worse than the valid seed. These are additional development checks, not claims about every possible input or musical quality.

## Packaging

The Apple Silicon macOS app is built locally with the bundled Python core. This 0.8.0 pass builds an Apple Silicon DMG and exercises the bundled app. The same isolated release walkthrough is run against the packaged `.app`, not only the development Electron process. Generated packages stay outside Git.

```sh
npm run package:mac
CRATE_TEST_APP="$PWD/release/mac-arm64/Crate Relay.app" npm run test:release
```

The app is unsigned and not notarized. Windows installation/execution, Intel Mac installation, clean-machine installation and third-party vendor round trips remain unverified. The packaging workflow is available for target-OS builds; configuration alone is not proof of those checks.

## Modeling limits

Planning is bounded, supports up to 100 tracks, and does not prove global optimality. A search-limit result does not prove infeasibility. Timing is a chosen fraction of full duration, with no measured cue trimming or overlap. Start/Middle/End are flexible placement preferences, not audio energy analysis. Key shifts are controller suggestions and do not transpose audio or playlists. Read README.md and ENGINE_CONTRACT.md for supported formats and constraints.
