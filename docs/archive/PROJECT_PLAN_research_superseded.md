# DJ Setlist Engine: research-backed product and implementation plan

Status: research baseline with desktop implementation checkpoint  
Research snapshot: 2026-09-29  
Source proposal: CSE 20312 final project, expanded here into a real open-source product plan

Implementation details and known gaps: [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). Algorithm handoff: [ENGINE_CONTRACT.md](ENGINE_CONTRACT.md). The early desktop framework now exists; all algorithm sections below remain proposals.

## Current delivery requirements — November 30, 2026

These requirements supersede earlier CLI-first release and browser-only delivery language below.

- Ship an installable desktop app for macOS and Windows from the first public release. Linux is optional future scope.
- Bundle the runtime and frontend assets. Users must not need Python, Node, a terminal, or a development server to install and run the app.
- Implement the planning algorithm and its data structures in Python or C. Use Python for the initial core; C remains permitted if later needed. Framework freedom applies to the interface and shell.
- Keep graph construction, transition scoring, constraint checks, sequencing and repair in the core, callable without the GUI. The frontend displays results and sends user edits through a versioned boundary.
- Keep application data in a separate local SQLite catalog. Vendor databases and music tags remain read-only inputs.
- Build and test installation, launch, import, planning, persistence and export on both operating systems. Bundling, signing and installer tooling still need selection and verification.
- Use the verified SanDisk metadata snapshot under `local-data/backups/SANDISK_2026-11-30_195623` as private local development evidence. Do not distribute personal databases with fixtures or app packages.

The desktop UI, import/persistence layer and packaging framework are implemented. The planning core is deliberately left to the owner; Windows execution and public installer signing remain unverified.

## 1. Product definition

DJ Setlist Engine will be a local-first planning assistant that turns a DJ's own library into several editable, explainable set drafts. It is aimed first at working event and open-format DJs, for whom a set must satisfy both musical flow and operational rules: clean edits, must-plays, do-not-plays, requests, artist spacing, genre windows, tempo changes, event moments, and an approximate duration.

The engine is not an automatic mixer and should not pretend that key plus BPM determines a good set. It should reduce library-search and sequencing work while leaving creative and live decisions with the DJ.

### Product promise

Given a local library or selected crate/playlist, a target duration or track count, an energy curve, anchors, and event rules, produce three to five feasible running orders that:

- contain no accidental duplicate tracks or versions;
- satisfy every declared hard constraint;
- stay within a configurable duration tolerance;
- make transition tradeoffs visible;
- can be partially locked and repaired;
- export without modifying the source library; and
- can be regenerated deterministically from a saved plan specification and seed.

### Primary users

1. Wedding and event DJs planning multi-hour, open-format sets.
2. Club DJs planning a coherent arc from a large local collection.
3. Radio and mix-series curators who want reproducible, annotated drafts.
4. Developers and MIR researchers who need a clean, extensible sequencing baseline.

### Jobs to be done

- "Build a three-hour dance set from these crates, rising from 4/10 to 9/10, with two reset moments."
- "Keep these five requests, remove explicit tracks, and avoid the same artist within 30 minutes."
- "Give me a safe harmonic version and a more adventurous version."
- "I moved this anchor to 10:30 p.m.; repair the tracks around it without changing the rest."
- "Explain why this transition is risky and offer three replacements."
- "Export the result into the workflow I already use."

### Competitive landscape and product wedge

The original claim that no free, open-source project addresses this area is too broad to publish. Mixxx is a mature open-source DJ application with library integrations, BPM/key detection, and Auto DJ, although its own manual says Auto DJ does not account for volume, frequency content, or rhythm and can select randomly from source crates ([Mixxx Auto DJ documentation](https://manual.mixxx.org/2.5/en/chapters/djing_with_mixxx)). Newer GitHub projects also cover parts of the proposal: [djkr8](https://github.com/schoi80/djkr8) optimizes Rekordbox playlists for harmonic mixing, [rekordbox-smart-mcp](https://github.com/interfluve-wav/rekordbox-smart-mcp) exposes Rekordbox analytics and setlist tools, and [WrzDJ](https://github.com/wrzonance/WrzDJ) combines requests with energy-aware drafting.

Therefore, "open source" and "key/BPM ordering" are not sufficient differentiation. This project's wedge should be the combination of:

- vendor-neutral, offline planning for local and unreleased files;
- event-grade hard constraints and timed anchors;
- explicit metadata provenance and uncertainty;
- transition-mode and eventually cue-window-aware scoring;
- constraint-preserving repair after a human edit;
- multiple Pareto-style drafts with complete score explanations; and
- a small reusable planning library, rather than another performance application or AI-chat wrapper.

Before each major release, repeat the landscape review and maintain a comparison in the documentation. Competing projects can also become adapter or interoperability partners; the goal is not to duplicate a full DJ application.

## 2. Important corrections to the original proposal

These are not minor implementation details; they change the product architecture.

### 2.1 Rekordbox XML does not contain an energy rating

The official Rekordbox XML 1.0.0 schema contains track metadata including average BPM, tonality, comments, play count, a 0–5-star `Rating`, beat-grid `TEMPO` elements, cue/loop `POSITION_MARK` elements, and a URI-formatted file location. It does not define an energy field. The star rating must be preserved as a user rating unless the user explicitly configures a mapping. See the [official XML format specification](https://cdn.rekordbox.com/files/20200410160904/xml_format_list.pdf) and [Rekordbox developer instructions](https://rekordbox.com/en/support/developer/).

Consequences:

- store `rating` and `energy` separately;
- record provenance for every derived value;
- support configurable mappings such as comment tags or colors to energy;
- offer local audio-derived energy only as an optional enrichment step; and
- never silently reinterpret five stars as "maximum energy."

### 2.2 Serato CSV is a history export, not a complete collection export

Serato documents CSV, text, and M3U export from the History panel for played sessions. That is useful for learning from past sets but is not a complete library interchange format. See [Serato's History documentation](https://support.serato.com/hc/en-us/articles/223455687-History).

Serato's current documentation also labels the old `database V2` as legacy for versions before 4.0, while `Subcrates` remains relevant. The replacement database schema is not published as a stable public interchange contract. See [What is in the _Serato_ folder?](https://support.serato.com/hc/en-us/articles/204022904-What-is-in-the-Serato-folder).

Consequences:

- call the CSV adapter `serato_history_csv`, not `serato_library_csv`;
- make a filesystem/audio-tag scanner the universal fallback;
- detect Serato versions and keep adapters isolated;
- copy/snapshot vendor databases before any read when locking is possible;
- mark reverse-engineered readers experimental and read-only; and
- do not make direct vendor-database writes part of v1.

### 2.3 The sequencing problem is not ordinary Dijkstra

Dijkstra finds a least-cost path in a weighted graph. The useful product problem adds an exact number of positions or a time budget, no repeated tracks or alternate versions, mandatory anchors, artist spacing, quotas, and position-dependent costs. A layered graph can solve the limited case in which cost depends only on the current position and adjacent pair, but enforcing a simple path and global constraints makes the general problem combinatorial. Related elementary resource-constrained path and orienteering formulations are NP-hard; the [orienteering survey](https://www.sciencedirect.com/science/article/pii/S0377221710002973) is a useful formal reference.

Consequences:

- retain Dijkstra and a custom heap as educational/reference components;
- use layered dynamic programming as a correctness baseline for the relaxed problem;
- use beam search with candidate pruning as the default production solver;
- provide an optional time-limited CP-SAT solver for smaller pools and validation; and
- report "best found" and the search budget, not "optimal," unless optimality is proved.

### 2.4 Real sets are constrained by time, not just N tracks

Track count remains supported, but duration is the primary real-world constraint. Planned duration must account for start/end cues and overlap when those values are known. Before cue-aware analysis exists, the engine should expose its duration estimate assumptions rather than hide them.

### 2.5 Harmonic compatibility is transition-specific

Whole-track key labels are a useful heuristic, not a law. The effect of key depends on how long melodic content overlaps, whether the transition is a cut or long blend, whether key lock is used, and which sections are mixed. Traktor's official manual itself recommends experimenting with percussive sections for some key changes; see [Traktor's harmonic-mixing guidance](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/global-concepts). Research has also proposed frame-level psychoacoustic compatibility instead of relying only on global key; see [Psychoacoustic Approaches for Harmonic Music Mixing](https://doi.org/10.3390/app6050123).

The scorer therefore needs transition modes and, later, intro/outro window features.

## 3. Product principles and non-goals

### Principles

- **Local-first:** audio and personal library metadata stay on the user's computer.
- **Read-only by default:** imports never modify vendor databases or audio tags.
- **Explainable:** every recommendation decomposes into named score components.
- **Uncertainty-aware:** missing data and analysis confidence influence recommendations.
- **Deterministic:** identical inputs, configuration, version, and seed reproduce a result.
- **Human-editable:** lock, move, replace, and repair are first-class operations.
- **Format-neutral internally:** vendor names and encodings end at adapter boundaries.
- **Graceful degradation:** metadata-only planning remains useful without audio analysis.

### Non-goals through v1.0

- generating or rendering an automatically mixed audio file;
- downloading music or resolving tracks through streaming accounts;
- bypassing DRM or analyzing inaccessible streaming files;
- live deck control, beat sync, or performance automation;
- direct writes to Rekordbox or Serato internal databases;
- claiming a universally "perfect" set or transition; and
- training a large recommendation model or requiring a cloud AI service.

## 4. User experience

### 4.1 First-run workflow

1. Import a Rekordbox XML file, an M3U/M3U8 playlist, a supported history CSV, or one or more folders.
2. Review an import report: tracks accepted, missing files, duplicates, unknown keys, invalid BPMs, and metadata conflicts.
3. Choose whether missing metadata should remain unknown or be analyzed locally.
4. Select a candidate pool from playlists, crates, folders, tags, or filters.
5. Create a set brief with duration, energy curve, anchors, and constraints.
6. Generate several named variants such as Safe, Balanced, and Adventurous.
7. Inspect a timeline and a transition card between every adjacent pair.
8. Lock good sections, replace weak tracks, and repair gaps.
9. Export M3U8, JSON plan, CSV report, HTML report, or Rekordbox XML.

### 4.2 Set brief inputs

Required:

- source pool;
- target duration in minutes or exact track count; and
- one preset or custom energy curve.

Optional:

- start/end tracks;
- must-play and banned tracks;
- anchors at a position, normalized progress, or wall-clock time;
- allowed explicitness and version requirements;
- BPM landmarks and maximum tempo-change policy;
- key strictness and key-lock assumption;
- transition mode: blend, short blend, cut, echo-out, or unconstrained;
- genre/subgenre targets or quotas by segment;
- artist, title, remix, and source-recording spacing;
- request priority and deadline windows;
- minimum metadata-confidence threshold;
- familiarity, rating, play-count, or last-played preferences; and
- random seed and search budget.

### 4.3 Output and explanation

Every planned position should show:

- elapsed and projected clock time;
- target versus estimated energy;
- original and performance BPM;
- standard key notation and optional imported notation;
- source playlist/crate and metadata provenance;
- confidence and warnings; and
- why the track occupies that position.

Every transition should show:

- total transition cost on a documented scale;
- BPM change and required percentage stretch;
- harmonic relationship and the rule used;
- energy delta;
- genre/subgenre relationship;
- repetition or diversity penalties;
- transition-mode assumptions;
- data-confidence penalties; and
- the best replacement candidates with the expected score change.

## 5. Scope by release

### v0.1: trustworthy vertical slice

- Rekordbox XML 1.0.0 import, including playlist tree, locations, beat grids, and cue/loop markers.
- Generic folder scan with read-only embedded-tag extraction.
- M3U/M3U8 import.
- Serato History CSV import with header/dialect detection.
- Normalized keys, BPM, genres, ratings, paths, and provenance.
- Selected-playlist candidate pool.
- Fixed-N planning with hard includes/excludes and no duplicate track IDs.
- Piecewise-linear energy curve.
- Sparse transition graph and explainable cost components.
- Layered-DP reference solver and bounded-beam production solver.
- JSON, CSV, M3U8, and self-contained HTML report export.
- Downloadable macOS and Windows desktop builds with a bundled runtime, basic import/plan/export UI, fixtures, tests, benchmarks, and a reproducible demo.
- Internal CLI for engine development and verification.

### v0.2: applied event workflow

- Duration-based planning.
- Anchor times, clean/explicit policy, request windows, artist/title spacing, and genre segments.
- Lock-and-repair editing.
- Three diverse solutions rather than near-identical top results.
- Rekordbox XML playlist export validated by re-import.
- Saved project/configuration format.
- Incremental re-import and metadata conflict UI/report.
- Expanded desktop UI with keyboard-first table, draggable energy curve, and timeline.

### v0.3: richer local analysis

- Optional local BPM, beat, key, loudness, and energy extraction.
- Confidence calibration against public MIR benchmarks.
- Intro/outro energy summaries and transition-window features.
- Duplicate/edit grouping by tags plus optional audio fingerprint.
- Variable-tempo awareness.
- Background analysis queue, cache invalidation, cancellation, and progress.

### v0.4: DJ-software breadth and personalization

- Read-only, version-gated Serato library/crate adapters with fixture-backed compatibility tests.
- Traktor NML and Mixxx playlist/library adapters.
- Import prior set histories and learn local preference weights from explicit user feedback.
- Pluggable format adapters, feature extractors, scorers, and solvers.
- Optional CP-SAT solver for bounded exact/near-exact runs.

### v1.0 release bar

- documented support matrix with real samples from every claimed vendor/version;
- zero destructive vendor-library operations;
- deterministic project files and schema migrations;
- verified packages for macOS and Windows; Linux is optional future scope;
- stable plugin interfaces;
- accessibility pass for the UI;
- security, privacy, contribution, and governance documents;
- reference benchmarks for 500, 2,000, 10,000, and 20,000 tracks; and
- feedback from at least 10 working DJs across event and club workflows.

## 6. System architecture

Use a modular monolith first. Network services and microservices add failure modes without helping a local single-user application.

```text
Input files / folders
        |
        v
Versioned adapters -----> Import diagnostics
        |
        v
Canonical domain model <---- Optional local feature extractors
        |
        v
SQLite catalog + provenance + feature cache
        |
        v
Candidate filters -> sparse edge builder -> scorer
                                            |
                                            v
                                 DP / beam / optional CP-SAT
                                            |
                                            v
                           set plans + explanations + alternatives
                                            |
                                            v
                          exporters / desktop UI / internal CLI
```

### Proposed package layout

```text
src/djset/
  domain/          # immutable Track, Feature, Constraint, SetPlan models
  adapters/        # rekordbox, serato_history, filesystem, m3u
  catalog/         # SQLite repositories, migrations, identity resolution
  features/        # metadata normalization and optional audio analysis
  compatibility/   # BPM, key, genre, energy, transition-mode scoring
  graph/           # manual adjacency list, indexes, sparse graph builder
  solvers/         # layered DP, beam search, optional CP-SAT
  services/        # import, generate, repair, compare, export use cases
  exporters/       # JSON, CSV, M3U8, HTML, Rekordbox XML
  cli/             # command-line interface
  web/             # later local API and frontend boundary
tests/
  unit/
  property/
  integration/
  golden/
  performance/
docs/
examples/
```

### Boundaries

- Domain models do not import vendor libraries, UI frameworks, or database code.
- Adapters return canonical records plus diagnostics; they do not write to the catalog directly.
- Scorers are pure functions over canonical data and configuration.
- Solvers consume an abstract candidate/scoring interface.
- Exporters consume a completed `SetPlan`; no exporter may mutate source records.
- Optional dependencies live behind extras and capability detection.

## 7. Canonical data model

### Track

```text
Track
  id: UUID
  source_refs: list[SourceRef]
  path: normalized local path | null
  path_uri_original: string | null
  title, artists, remix, album, label
  genres: ordered set[string]
  duration_seconds: float | null
  bpm: float | null
  bpm_confidence: float | null
  key: MusicalKey | null
  key_confidence: float | null
  rating: 0..5 | null
  energy_summary: EnergySummary | null
  explicitness: clean | explicit | unknown
  play_count, last_played, date_added
  color, comments, user_tags
  beat_grid: list[TempoMarker]
  cues: list[CueOrLoop]
  technical: codec, sample_rate, bit_rate, file_size
  identity: fingerprint | tag_hash | path_hash
  field_provenance: map[field, Provenance]
  warnings: list[Diagnostic]
```

Do not make artist a single opaque string internally. Preserve the raw value, but also allow normalized artist identities so spacing rules can handle collaborators. The original source value must always be exportable.

### MusicalKey

Internally use `tonic_pitch_class` 0–11, `mode` (major, minor, unknown/other), original text, parser name, and confidence. Render standard notation and Open Key. Parse other vendor notations for compatibility, but do not make a branded wheel the internal model.

### EnergySummary

```text
EnergySummary
  overall: 0.0..1.0
  intro: 0.0..1.0 | null
  body: 0.0..1.0 | null
  outro: 0.0..1.0 | null
  timeline: list[(seconds, value)]
  confidence: 0.0..1.0
  method: user | mapped_tag | dsp_v1 | imported_plugin
```

Energy is collection-relative by default. A raw loudness value is not energy; the derived feature should combine transparent descriptors and then use robust normalization within an appropriate peer group.

### Provenance

Every important field needs `source_type`, `source_file`, `source_record_id`, `imported_at`, `method_version`, `confidence`, and whether the user overrode it. Conflict resolution order should default to:

1. explicit user override;
2. selected primary DJ-library value;
3. embedded file tag;
4. local analysis result; and
5. unknown.

The user must be able to change this policy per field.

### SetBrief and SetPlan

`SetBrief` stores the user intent, hard constraints, soft preferences, energy/tempo curves, anchors, source-pool query, weights, seed, and solver budget. `SetPlan` stores an immutable result: ordered entries, planned timing, per-slot and per-edge score breakdowns, violations/warnings, source versions, algorithm version, and reproducibility metadata.

## 8. Import and export design

### 8.1 Rekordbox XML adapter

Required behavior:

- validate the root/version while tolerating unknown attributes;
- parse incrementally so a large file is not duplicated unnecessarily in memory;
- reject external entity expansion and use a hardened XML parser;
- decode `file://localhost/` URIs correctly on macOS, Windows, and Linux;
- preserve the original URI and report an unresolved path instead of guessing;
- accept playlist references by track ID or location;
- parse multiple `TEMPO` and `POSITION_MARK` children;
- check declared entry counts but treat mismatches as diagnostics;
- preserve unknown fields in an extension map when practical; and
- include golden round-trip fixtures for Unicode, `&`, `%`, `#`, spaces, Windows drives, UNC paths, and missing files.

The exporter should create a new XML file and playlist node; it should not edit the user's export in place. Rekordbox officially supports importing XML playlists, and its current manual also documents M3U/M3U8 playlist import; see the [Rekordbox collection manual](https://cdn.rekordbox.com/files/20260409151936/rekordbox7.214_manual_EN.pdf).

### 8.2 Serato adapters

Ship in this order:

1. History CSV parser: official, low risk, and useful for past-set learning.
2. Filesystem + embedded-tag scanner: stable fallback for the actual audio library.
3. Crate membership reader: experimental, fixture-driven, read-only.
4. Version-specific library readers: experimental, never auto-selected without a compatibility match.

Safety rules:

- never open a vendor SQLite database in writable mode;
- use an immutable copy/snapshot when reading databases that may be active;
- bound binary record lengths before allocation;
- skip unknown record tags safely;
- identify the tested application/version in diagnostics; and
- disable direct crate/database writes until a separate design review and backup/restore test suite exists.

### 8.3 Generic folder scanner

This is a core adapter, not a fallback afterthought. It makes the project useful for custom edits and unreleased files even when no DJ export exists.

- Start with TinyTag for portable read-only metadata; it supports common formats and is MIT-licensed ([project](https://github.com/tinytag/tinytag), [license](https://github.com/tinytag/tinytag/blob/master/LICENSE)).
- Treat TinyTag as the basic common-field reader; add tested container-specific readers behind the same interface for DJ fields such as BPM or initial key when a format stores them in tags TinyTag does not expose.
- Do not modify tags in early releases.
- Ignore hidden/system directories and offer explicit include/exclude patterns.
- Track file size and modification time for incremental scans.
- Treat symlinks, aliases, external volumes, and case sensitivity deliberately.
- Keep a bounded worker pool; metadata I/O and audio analysis have different queues.

### 8.4 Exports

- **M3U8:** absolute paths by default, optional paths relative to the playlist file, UTF-8, and explicit missing-file validation.
- **JSON:** lossless canonical plan for reproducibility and integrations.
- **CSV:** human audit table with one row per planned track and flattened score columns.
- **HTML:** self-contained, printable timeline and transition report; no CDN dependency.
- **Rekordbox XML:** a new importable playlist with stable IDs and properly encoded locations.
- **Serato:** initially export a path list/report with documented manual import steps. Any future `.crate` output must be explicitly experimental, create a backup, and require Serato to be closed.

## 9. Feature extraction and energy model

### 9.1 Metadata-first behavior

Never re-analyze fields that are already trusted unless the user asks. Automatic results should be stored beside imported values and compared, not silently overwrite them.

### 9.2 BPM normalization

Keep the original BPM and calculate performance candidates such as half-time/double-time equivalents only for comparison. For two BPM values, choose an allowed ratio `2^k` that minimizes the absolute log-tempo distance within configured deck limits. Store the selected ratio in the transition explanation.

Use percent tempo change, not raw BPM difference:

```text
tempo_shift(u, v) = 100 * (target_bpm / source_bpm - 1)
```

The cost should be nonlinear near configured limits and infinite outside a hard limit.

### 9.3 Key normalization and compatibility

- Parse standard major/minor names, enharmonic spellings, Open Key, and imported vendor values.
- Score same-key, relative major/minor, adjacent circle-of-fifths relationships, and other configured moves separately.
- Reduce the harmonic weight for cut/percussive transitions.
- Include a confidence penalty for unknown or low-confidence keys rather than inventing a value.
- Later compare chroma summaries from the actual exit and entry windows.

### 9.4 Transparent DSP energy v1

A useful first energy estimator can avoid pretrained models. Analyze loudness-normalized segments and combine:

- integrated and short-term loudness;
- RMS dynamics after loudness normalization;
- onset rate and onset strength;
- low-frequency energy ratio;
- spectral centroid/rolloff;
- beat-synchronous loudness; and
- optionally tempo contribution, capped so fast genres are not automatically "more energetic."

Normalize features robustly (median/IQR or quantiles) within a user-selected collection or genre group. Publish the exact formula and version it. Allow users to correct energy, and retain corrections as ground truth for that library.

### 9.5 Audio stack and licensing

Prefer a permissive default path. Librosa provides beat tracking and chroma features and uses the ISC license; its beat tracker is documented as a dynamic-programming method ([beat-track documentation](https://librosa.org/doc/main/api/generated/librosa.beat.beat_track.html), [license](https://github.com/librosa/librosa/blob/main/LICENSE.md)). Audio decoding remains a platform/codec concern, so document the licenses of the exact distributed builds and avoid silently bundling a GPL-enabled FFmpeg.

Essentia is technically capable, including BPM, key, loudness, danceability, and other descriptors, but the library is AGPL for non-commercial use and its models have additional non-commercial terms. It should be a separately installed plugin, not a default dependency, unless the entire project deliberately chooses compatible licensing. See [Essentia licensing](https://essentia.upf.edu/licensing_information.html).

## 10. Scoring model

Separate hard feasibility from soft preference. A huge penalty is not a substitute for a hard constraint.

For track `v` in position `i`:

```text
slot_cost(i, v) =
    w_energy   * energy_deviation(i, v)
  + w_tempo    * tempo_landmark_deviation(i, v)
  + w_segment  * genre_segment_cost(i, v)
  + w_request  * request_timing_cost(i, v)
  + w_conf     * missing_or_uncertain_data_cost(v)
```

For transition `u -> v`:

```text
edge_cost(i, u, v) =
    w_bpm      * tempo_transition_cost(u, v)
  + w_key      * harmonic_cost(u, v, transition_mode_i)
  + w_energy   * energy_continuity_cost(u.outro, v.intro)
  + w_genre    * genre_transition_cost(u, v)
  + w_variety  * local_repetition_cost(u, v)
  + w_conf     * transition_uncertainty(u, v)
```

The total objective is the sum of slot and edge costs plus explicit global soft penalties. Save the unweighted component values, active weights, and final cost so an explanation remains valid if the UI changes.

### Hard constraints

- exactly one track per position for count-based plans;
- no repeated canonical track or disallowed alternate version;
- must-play, banned, fixed-position, and start/end rules;
- allowed explicitness/version policy;
- maximum tempo stretch or forbidden transition;
- duration bounds;
- required artist/title separation;
- anchor windows;
- minimum metadata confidence when requested; and
- segment quotas that the user labels mandatory.

### Soft constraints

- follow the energy and tempo curves;
- prefer harmonic compatibility;
- favor or avoid genre changes;
- distribute requests and familiar tracks;
- avoid excessive artist, label, era, or remix repetition;
- prefer trusted/user-rated metadata;
- favor underplayed tracks or familiar staples; and
- control adventurousness.

### Genre model

Do not hardcode one universal matrix. Ship readable YAML presets and let users override them. Normalize labels without deleting raw tags. Support hierarchical aliases (`hip-hop > 2000s > club`) and directional costs because moving from dinner soul into disco may be acceptable while the reverse at peak time may not be.

## 11. Graph construction and solvers

### 11.1 Do not build a dense graph

A 20,000-track complete directed graph has almost 400 million ordered pairs before self-edges. Instead:

1. Filter tracks that cannot occupy a slot.
2. Index by BPM bands, key class, genre family, and required tags.
3. Retrieve a broad candidate neighborhood for each track.
4. Score only plausible edges.
5. Keep the best `k` edges per transition mode plus diversity/rescue edges.

With bounded `k`, storage is `O(Vk)` rather than `O(V^2)`. Cache component scores by `(track_a, track_b, scoring_version, transition_mode)`.

### 11.2 Reference layered dynamic program

Create layers `0..N-1`, one candidate track per layer, and edges only between adjacent layers. For local costs:

```text
dp[i][v] = slot_cost(i, v) + min_u(dp[i-1][u] + edge_cost(i, u, v))
```

With a sparse predecessor set of size `k`, time is `O(NVk)` and memory is `O(V)` for scores plus `O(NV)` if all backpointers are retained. This relaxed solver does not by itself enforce arbitrary no-repeat or history-dependent constraints. Its value is speed, a lower-bound/reference result, and a test oracle for compatible cases.

### 11.3 Default bounded beam search

Each state contains the last track, used canonical IDs/version groups, accumulated duration, anchor progress, compact quota/spacing history, score, and backpointer. At every position:

1. expand up to `k` candidate successors;
2. reject hard-constraint violations;
3. calculate the exact incremental score;
4. apply a conservative lower-bound heuristic;
5. deduplicate equivalent states; and
6. retain a configurable beam width `B`, with diversity buckets.

Approximate time is `O(NBk log(Bk))`, excluding candidate generation, and memory is `O(B)` plus compact state/backpointers. Return the search budget, explored-state count, timeout status, and whether any constraints were relaxed.

### 11.4 Optional CP-SAT solver

For smaller candidate pools, model track-at-position Boolean variables, adjacency variables, all-different/version-group constraints, anchors, quotas, and integer-scaled costs. Set a time limit and return the best feasible result plus solver bound/status. Google's OR-Tools provides CP-SAT and is Apache-2.0 licensed ([documentation](https://developers.google.com/optimization/cp/cp_solver), [license/repository](https://github.com/google/or-tools)). Keep it in an optional `exact` extra because it is a substantial dependency.

### 11.5 Role of course data structures

- **Hash table:** educational implementation plus comparison against Python dict; production identity/index interfaces should not depend on its quirks.
- **Adjacency list:** canonical representation for the sparse candidate graph.
- **Min-heap:** frontier/top-k structure for Dijkstra/A* experiments and candidate management.
- **Dijkstra:** demonstrate least-cost navigation on the base transition graph, clearly documenting why it does not solve all set constraints.
- **Dynamic programming matrix:** implement the layered relaxed solver and backtracking.

Keep these in `djset.educational` or behind shared protocols so coursework remains visible without making a hand-built container a production reliability risk.

### 11.6 Multiple useful answers

Top results must be meaningfully different. Use one or more of:

- exclusion cuts after accepting a solution;
- penalize shared edges/tracks with earlier solutions;
- diversity buckets during beam pruning; and
- user-selectable profiles that change documented weights.

Measure pairwise track and edge overlap in the result set and reject nominal alternatives that are nearly identical.

## 12. Downloadable desktop UI

Deliver a desktop application for macOS and Windows with bundled frontend assets and a bundled Python core. The current desktop shell is Electron with React/TypeScript and a bundled Python process. The engine must remain independently callable for development and tests; the CLI is an internal tool, not the first public product. The app must work without an internet connection. UI and engine work can proceed against the same versioned contract.

Core views:

- Library health and import diagnostics.
- Candidate-pool filters and saved views.
- Set brief editor with draggable energy/tempo curves.
- Timeline with tracks, anchors, duration, and warnings.
- Transition inspector with score decomposition and replacements.
- Compare view for multiple generated plans.
- Export/compatibility checklist.

Accessibility requirements include keyboard reordering, non-color encodings for energy and risk, screen-reader labels, visible focus, and reduced motion. Matplotlib remains useful for benchmark plots and static reports, but it should not define the long-term product UI.

## 13. Persistence and reproducibility

Use SQLite in WAL mode for the application's own catalog. Schema migrations are mandatory from the first released version.

Store:

- sources and import runs;
- canonical tracks and source references;
- playlists/crates and membership order;
- normalized and raw metadata with provenance;
- cached feature vectors and method versions;
- duplicate/version groups;
- set briefs, plans, entries, and explanations;
- user overrides and feedback; and
- application/schema version.

Do not store audio blobs. Make the cache relocatable and rebuildable. A project export should be a versioned JSON document with content hashes and path redaction options.

## 14. Safety, privacy, and threat model

- No network access is required for core features.
- No telemetry by default; if ever added, it must be explicit opt-in.
- Never upload file paths, library metadata, or audio without a separate feature and explicit consent.
- Treat XML, CSV, M3U, binary crate files, SQLite files, and audio containers as untrusted input.
- Disable XML external entities and bound nesting/record sizes.
- Prevent formula injection in CSV by escaping cells beginning with `=`, `+`, `-`, or `@` when targeting spreadsheet use.
- Escape all HTML report content and use a restrictive content-security policy.
- Do not follow symlinks outside selected roots unless enabled.
- Redact home-directory prefixes and track names from bug bundles by default.
- Never evaluate configuration as code.
- Open vendor databases read-only from a snapshot.
- Write exports atomically to a new temporary file and rename after validation.
- Refuse to overwrite a source library export unless the user gives an explicit output path and confirmation.

Publish `SECURITY.md`, `PRIVACY.md`, a format threat model, and a security contact before v0.2.

## 15. Testing strategy

### Unit tests

- key parser/converter over all 24 major/minor keys and enharmonic spellings;
- tempo ratio selection and boundary percentages;
- rating-versus-energy separation;
- energy curve interpolation;
- every score component and weight configuration;
- path URI normalization on three operating systems;
- heap invariants, adjacency operations, and educational hash collisions;
- DP recurrence/backtracking;
- hard-constraint validators; and
- deterministic tie-breaking.

### Property-based tests

- heap output is sorted and contains the inserted multiset;
- key normalization is idempotent;
- parse/render/parse preserves the internal key where notation supports it;
- no generated plan repeats a forbidden identity group;
- hard constraints either hold or generation reports infeasibility;
- increasing a single nonnegative penalty cannot improve that component's unchanged candidate score; and
- exported then re-imported canonical plans preserve order and identity.

### Golden adapter tests

Maintain small, hand-auditable fixtures for:

- Rekordbox XML versions and path edge cases;
- malformed counts, unknown attributes, missing collection references, and duplicate IDs;
- Serato History CSV header/localization variants;
- M3U/M3U8 encodings and relative/absolute paths;
- supported audio tag containers; and
- every reverse-engineered vendor version claimed in the compatibility table.

Do not commit commercial music. Generate short synthetic audio under the project license and keep third-party dataset downloads out of the repository.

### Optimizer correctness tests

- brute-force all permutations for tiny pools and compare with DP/beam/CP-SAT where their constraint sets match;
- explicit infeasible cases;
- fixed seeds and snapshot plans;
- duration boundary and anchor-window cases;
- duplicate edits/version-group cases;
- beam-width monotonicity checks on fixed instances; and
- mutation tests for constraint code.

### Fuzzing

- XML attributes/nesting/entities;
- CSV delimiters, quotes, newlines, and encodings;
- M3U path/URI strings;
- binary record headers and declared lengths; and
- malformed key/BPM/user configuration values.

### Performance benchmarks

Keep metadata import, audio analysis, graph construction, and solving as separate benchmarks. Test synthetic catalogs at 500, 2,000, 10,000, and 20,000 tracks with fixed random seeds.

Report:

- wall time and peak resident memory;
- parsed tracks/second;
- number of candidate edges and average degree;
- score cache hit rate;
- states expanded/pruned and beam width;
- feasible-solution latency and total search latency;
- hard-constraint violations (must be zero); and
- solution cost versus a small-instance exact baseline.

Initial release targets on a documented reference machine:

- metadata-only import scales approximately linearly;
- sparse graph edges stay at or below configured `V*k` plus rescue edges;
- first feasible 50-track plan from 20,000 metadata-only tracks in under 10 seconds after indexing;
- default full search under 30 seconds, cancelable; and
- peak memory under 1 GB for 20,000 tracks without audio timelines loaded.

Treat these as hypotheses until benchmarked; do not hide a miss by changing the reference corpus.

### MIR evaluation

When local BPM/key extraction ships, evaluate it separately from set-order quality. The GiantSteps key and tempo datasets were built for electronic music evaluation and are cataloged by the [JKU Computational Perception group](https://www.cp.jku.at/datasets/giantsteps/). Check the license and download terms for each artifact at test time; do not vendor the audio into the repository. Report standard key metrics, tempo accuracy including octave errors, runtime, and confidence calibration.

### Human evaluation

Offline scores are not enough. Run a small blinded evaluation in which DJs compare transitions and whole-set drafts without seeing the algorithm label. Track:

- preferred transition;
- unacceptable transitions;
- edit time to an acceptable set;
- percentage of generated tracks retained;
- reason codes for replacement; and
- trust in explanations.

The strongest product metric is preparation time saved while maintaining or improving the DJ's own acceptance rate.

## 16. Open-source and release engineering

### Recommended license and dependency policy

Recommend Apache-2.0 for the project, subject to owner confirmation. Before adding a runtime dependency, record its SPDX license, distribution implications, platform support, maintenance state, and why it is needed.

Suggested base dependencies should remain permissive. Keep copyleft or non-commercial tools in optional, separately documented plugins. Notable checks:

- TinyTag: MIT, suitable for default read-only tag parsing.
- Librosa: ISC, suitable for an optional analysis extra.
- OR-Tools: Apache-2.0, suitable for an optional exact-solver extra.
- Mutagen: GPL-2.0-or-later, so do not casually add it to a permissively distributed default build.
- Essentia: AGPL/non-commercial conditions and model-specific terms; plugin only unless licensing strategy changes.
- FFmpeg: effective license depends on how it was built; prefer a user-installed executable and document detection rather than bundling an unknown build.

This is engineering guidance, not legal advice; run a license scan before every release.

### Repository essentials

- `LICENSE` after the owner confirms the choice;
- `CONTRIBUTING.md` with setup, architecture boundaries, tests, and fixture rules;
- `CODE_OF_CONDUCT.md`;
- `SECURITY.md` and `PRIVACY.md`;
- issue forms for bug, format compatibility, and feature proposal;
- pull-request template and design-record requirement for adapters/solvers;
- `CHANGELOG.md` and semantic versioning;
- architecture decision records in `docs/adr/`;
- support/compatibility matrix;
- example library and reproducible demo; and
- citations/acknowledgments for research algorithms and datasets.

### CI and releases

- Python type checking, formatting/linting, unit/property/integration tests.
- Test matrix across supported Python versions, macOS and Windows; Linux is optional future scope.
- Golden export validation and package installation smoke tests.
- Dependency review, secret scanning, CodeQL, and generated SBOM.
- Coverage as a diagnostic, with stricter thresholds on parsers and constraints than on UI glue.
- PyPI trusted publishing and signed/checksummed release artifacts.
- Benchmark comparison on tagged releases, not on every contributor fork.

## 17. Milestone plan

The original 10–15 hours is enough for a classroom proof of concept, not a reliable cross-platform DJ tool. Keep the course deliverable as Milestone A and continue through the product milestones.

### Milestone 0: validation and fixture collection (6–10 hours)

- Interview three to five DJs and collect anonymized workflow requirements.
- Obtain consented, redacted Rekordbox XML and Serato history samples from multiple versions/OSes.
- Write a one-page compatibility policy and success metrics.
- Confirm project name and license.

Exit: three real set briefs and legally usable test fixtures exist.

### Milestone A: course-quality algorithm core (15–25 hours)

- Implement and test manual adjacency list, min-heap, and educational hash table.
- Implement key/BPM normalization and transparent edge scoring.
- Generate synthetic track catalogs and a sparse transition graph.
- Implement Dijkstra demonstration and layered fixed-N DP.
- Compare theoretical and measured scaling.
- Document why full no-repeat constrained planning needs a different solver.

Exit: algorithms are correct on brute-force-checkable synthetic cases and the Big-O report is honest.

### Milestone B: first end-to-end desktop slice (original estimate: 25–40 hours)

- Canonical domain model and diagnostics.
- Rekordbox XML importer and generic folder scanner.
- SQLite catalog and migrations.
- Set brief file, energy curve, includes/excludes.
- Beam search with hard no-repeat.
- JSON/M3U8/HTML exports.
- Installable desktop import/plan/export flow and end-to-end tests.

Exit: a user can import a real playlist and produce a safe, inspectable draft without source mutation.

### Milestone C: useful event-DJ beta (40–70 hours)

- Duration estimation, anchors, explicitness, artist spacing, genre segments, and request windows.
- Alternative-plan diversity.
- Lock-and-repair workflow.
- Rekordbox XML export/re-import validation.
- Import health report and metadata overrides.
- Expanded desktop UI.

Exit: five working DJs can complete a real planning task and export the result.

### Milestone D: local audio intelligence (40–80 hours)

- Background decoder/analyzer architecture.
- Transparent energy model and intro/outro summaries.
- Optional BPM/key analysis with benchmark report.
- Confidence, disagreement UI, and correction workflow.
- Fingerprint/version groups.

Exit: analysis is cached, cancelable, benchmarked, and never overwrites trusted metadata.

### Milestone E: ecosystem and v1 hardening (60–120 hours)

- Versioned read-only Serato and additional library adapters.
- Plugin API.
- Optional CP-SAT solver.
- Packaging, security audit, accessibility, docs, and migration tests.
- Larger user evaluation and performance tuning.

Exit: v1.0 release bar in section 5 is met.

## 18. Issue-level implementation backlog

### Epic 1: foundation

1. Choose package name, license, Python support window, and code style.
2. Create `pyproject.toml`, `src/` layout, CI, test groups, and CLI shell.
3. Define diagnostics/result types; avoid throwing away partial imports.
4. Define canonical domain models and JSON schema.
5. Add SQLite schema v1 and migration harness.

### Epic 2: Rekordbox vertical slice

6. Implement hardened URI and key parsers first.
7. Implement streaming Rekordbox collection parser.
8. Implement playlist-tree/reference resolution.
9. Add beat-grid and cue/loop parsing.
10. Build import report and golden fixtures.
11. Implement Rekordbox XML exporter and round-trip tests.

### Epic 3: planning core

12. Define hard-constraint interface and violation diagnostics.
13. Define score-component protocol and configuration schema.
14. Implement BPM, key, energy, genre, confidence, and repetition components.
15. Implement candidate indexes and sparse graph builder.
16. Implement layered DP and brute-force oracle.
17. Implement beam state, pruning, deterministic ties, cancellation, and budgets.
18. Implement alternative diversity and compare report.

### Epic 4: product workflow

19. Implement saved set brief and presets.
20. Implement duration model and anchor windows.
21. Implement lock/replace/repair.
22. Implement JSON, CSV, M3U8, and HTML outputs.
23. Add import/generate/inspect/export CLI commands.
24. Produce demo fixtures, walkthrough, and first release.

### Epic 5: expansion

25. Generic scanner and incremental change detection.
26. Serato history adapter and past-set import.
27. Local audio-analysis queue and cache.
28. Expanded desktop UI.
29. Versioned read-only vendor adapters.
30. Plugin API and optional exact solver.

## 19. Acceptance criteria for the first public release

A release is not ready merely because it emits a playlist. v0.1 must demonstrate:

- A documented sample Rekordbox XML imports with the same track count and playlist order.
- Unknown fields and missing files generate actionable diagnostics, not crashes.
- Source files remain byte-for-byte unchanged.
- Every result contains exactly N unique canonical tracks or clearly reports infeasibility.
- Every hard constraint has a test showing both acceptance and rejection.
- Tiny cases match exhaustive search for the supported objective.
- Same inputs, configuration, version, and seed produce byte-equivalent canonical JSON.
- Every adjacent pair has a complete score explanation.
- Exported M3U8 resolves to the intended existing files.
- HTML is self-contained, escaped, and usable offline.
- Benchmarks and limitations are published.
- Installers and the complete import/plan/save/reopen/export flow work on clean macOS and Windows environments without separately installed developer runtimes.

## 20. Innovation roadmap

The defensible innovation is not another key/BPM sorter. It is a transparent planning system that works with imperfect local collections and supports the way DJs actually revise sets.

### Transition-window compatibility

Use beat-grid/cue information and local analysis to compare the likely outgoing and incoming windows. A long blend should care about harmonic and spectral overlap; a cut should care more about phrase boundary and energy shock. This is substantially more useful than one global key distance.

### Constraint-preserving repair

When a user locks or moves a track, re-optimize the smallest affected region first and widen only if infeasible. Show which constraint caused widening. This makes the engine a collaborative editor instead of a one-shot generator.

### Uncertainty-aware planning

Penalize uncertain metadata and show the value of resolving it: "Analyzing these 12 tracks could unlock 37 additional low-cost transitions." This turns data quality into an actionable workflow.

### Local preference learning

With permission, learn only a small, inspectable adjustment to named weights from accepted/rejected transitions and imported histories. Keep the base scores and learned delta separate, allow reset/export, and avoid a black-box recommendation model.

### Diverse Pareto drafts

Present alternatives along dimensions the DJ understands: safer transitions, closer energy fit, greater genre variety, more requests, or more adventurous moves. Do not collapse every musical tradeoff into a mysterious single ranking.

## 21. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Vendor formats change | Broken imports or corrupted libraries | Version-gated adapters, read-only operation, fixtures, compatibility matrix |
| "Energy" is subjective | Poor trust and generic arcs | Provenance, editable values, collection-relative normalization, transparent formula |
| Dense graph/search explosion | Unusable on large libraries | Indexed candidate pruning, bounded degree, beam budgets, cancellation, cache |
| Solver claims false optimality | Misleading output | Explicit status, bounds where available, exact tiny-instance tests |
| Missing/wrong BPM or key | Bad transitions | Confidence penalties, disagreement UI, user override, optional analysis |
| Key rules overconstrain creativity | Bland sets | Transition modes, adjustable weights, adventurous profile, alternatives |
| Licensing contamination | Cannot distribute permissively | Dependency ledger, optional plugins, SBOM, release license audit |
| Copyrighted fixtures enter Git | Legal/removal burden | Synthetic audio, metadata-only/redacted fixtures, contribution policy |
| Direct database writes corrupt libraries | Severe user harm | Exclude from v1; new-file exports only |
| Scope grows into an auto-DJ | Project stalls | Preserve the planning-only non-goal through v1 |
| UI built before engine contracts stabilize | Rework | Stable core contract and desktop vertical slice in v0.1 |

## 22. Research references

Primary and authoritative sources should be preferred when implementation begins:

- AlphaTheta/Pioneer DJ, [Rekordbox XML format 1.0.0](https://cdn.rekordbox.com/files/20200410160904/xml_format_list.pdf).
- Rekordbox, [developer XML playlist instructions](https://rekordbox.com/en/support/developer/).
- Rekordbox 7 manual, [playlist import/export behavior](https://cdn.rekordbox.com/files/20260409151936/rekordbox7.214_manual_EN.pdf).
- Serato, [History and CSV/M3U export](https://support.serato.com/hc/en-us/articles/223455687-History).
- Serato, [contents of the `_Serato_` folder and legacy markers](https://support.serato.com/hc/en-us/articles/204022904-What-is-in-the-Serato-folder).
- Serato, [DatabaseV2 explanation](https://support.serato.com/hc/en-us/articles/204194250-What-is-the-DatabaseV2-file).
- Native Instruments, [Traktor harmonic mixing and Open Key](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/global-concepts).
- Mixxx, [Auto DJ limitations](https://manual.mixxx.org/2.5/en/chapters/djing_with_mixxx).
- Librosa, [dynamic-programming beat tracker](https://librosa.org/doc/main/api/generated/librosa.beat.beat_track.html) and [ISC license](https://github.com/librosa/librosa/blob/main/LICENSE.md).
- Essentia, [algorithms](https://essentia.upf.edu/algorithms_overview.html) and [licensing](https://essentia.upf.edu/licensing_information.html).
- Google OR-Tools, [CP-SAT](https://developers.google.com/optimization/cp/cp_solver) and [Apache-2.0 repository](https://github.com/google/or-tools).
- GiantSteps, [tempo and key evaluation datasets](https://www.cp.jku.at/datasets/giantsteps/).
- Bader et al., [Psychoacoustic Approaches for Harmonic Music Mixing](https://doi.org/10.3390/app6050123).
- Vansteenwegen et al., [The Orienteering Problem: A Survey](https://www.sciencedirect.com/science/article/pii/S0377221710002973).

## 23. Immediate next decision and first build slice

Before coding, the owner should decide only three things:

1. Confirm Apache-2.0 or choose another license.
2. Confirm the public name and Python package/CLI name.
3. Provide one sanitized Rekordbox XML export and, if relevant, one Serato history CSV for fixtures.

Then implement one narrow vertical slice:

```text
Rekordbox XML -> canonical tracks/playlists -> fixed-N set brief
-> sparse scoring -> beam plan -> JSON + M3U8 + HTML report
```

That slice proves the product's value and architecture. Audio analysis, additional vendor-library readers, advanced desktop editing, and advanced optimization should follow the first end-to-end desktop slice. VirtualDJ XML from the verified local snapshot is an available first adapter input.
