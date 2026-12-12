> Historical walkthrough of the original greedy seed. The current open source planner adds bounded block relocation, swapping and optional-track replacement after finding a valid seed, plus adjustable scoring and play-fraction timing. See [ENGINE_CONTRACT.md](ENGINE_CONTRACT.md) for current behavior. The separate `final-project` branch preserves the coursework version.

# Crate Relay algorithm walkthrough

The main algorithm is in **`backend/craterelay/planner.py`**. Key-label cleanup is in **`backend/craterelay/parsing.py`**, and music-specific transition costs are in **`backend/craterelay/scoring.py`**. These files are independent of the app, database, and music-file importer. They use ordinary Python lists, dictionaries, sets, loops, and recursion. There is no AI service or optimization library involved.

The easiest way to describe it is: **a greedy walk through a weighted graph, using a min-heap to choose the next song, with limited backtracking when a choice gets stuck.**

## reading the file for the video

the source has lowercase walkthrough comments, with short line-specific notes at the end of a line and broader explanations above a section. the loops are written out instead of using generator expressions or compact set operations. heap swaps use a temporary variable.

the main file no longer contains the camelot table, key-name parsing, or the detailed music-scoring formulas. those are supporting helpers you can mention briefly without scrolling through them.

a useful order to show things is:

1. `generate_plan`: show the inputs, the empty state, and the call to `search`.
2. `MinHeap`: explain the list indices, moving up on insert, and moving down on removal.
3. `try_block`: show how a hard rule rejects a candidate before it enters the heap. the call to `transition_cost` in `scoring.py` supplies a number for ranking the candidates.
4. `make_next_state`: show the copies that let us try a choice without changing the old state.
5. `search`: connect the candidate heap, recursive call, and retry after a dead end.

for the helper files, a short explanation is enough: "parsing turns different music-key labels into a consistent format, and scoring gives each possible transition a cost based on bpm, key, and genre. the planner uses those costs in its min-heap."

the functions inside `generate_plan` share its inputs and limits. they are still ordinary functions; nesting just avoids passing the same settings on every recursive call. the shared `limits` dictionary remembers whether any call skipped choices because of a limit.

the default branch limit is per state, not a total backtrack count. the planner tries up to 8 choices at each state, and also stops at the state or time limit. a valid result found first is returned even if another order might cost less.

run `node scripts/python.cjs scripts/demo_planner.py` from the project folder to see the three-song example below. the demo is commented too. the existing packaged app contains a bundled copy of python code, so source changes require rebuilding that bundle before they appear in the packaged app.

## What the graph means

Each song is a vertex. A possible transition to another song is a directed edge. Its cost represents the tempo gap, key relationship, genre change, and any suggested one-semitone key shift. Smaller costs are preferred.

The graph is implicit: the program calculates the outgoing edges it needs while planning. It does not store every possible song-to-song edge. A 2,801-song collection would otherwise have millions of directed edges even before considering constraints.

A locked pair or chain is treated as a block. Choosing that block adds its songs together, in order. This preserves adjacency without trying to repair it afterward.

## The data structures

| Structure | Where it is used | Why it is useful |
| --- | --- | --- |
| List | Heap storage, ordered set, locked blocks | Preserves order and supports indexed access. |
| Dictionary | `tracks[id]`, fixed slots, artist start times | Finds a song or rule by its key, with average O(1) lookup. |
| Set | Used songs and required songs | Tests membership and prevents duplicate song IDs. |
| Binary min-heap | Candidate next blocks | Removes the lowest-priority eligible choice first. |
| Recursion | `search` inside `generate_plan` | Lets the planner return to the previous choice if it gets stuck. |

## 1. `MinHeap`

The heap is a list-based binary tree. For an item at index `i`, its parent is `(i - 1) // 2`; its children are `2*i + 1` and `2*i + 2`.

`push` adds an item at the end, then moves it upward until its parent is smaller. `pop` removes the root, moves the last item to the root, and moves that item downward until the heap order is restored. Both take O(log n) time; checking the smallest item would be O(1).

Heap items are `(priority, block_index)` tuples. Python compares the priority first, then the index. The index gives a consistent tie-break instead of making tied choices random.

## optional helper details: `parsing.py` and `scoring.py`

`parse_key` and `key_name` are in `parsing.py`. `key_cost` and `transition_cost` are in `scoring.py`. The rest of this section is background if you want to explain the music rules.

`parse_key` turns standard key names and Camelot labels into a pitch class from 0–11 plus a major/minor mode. That makes enharmonic spellings comparable: C# and Db represent the same pitch class.

`key_cost` uses a small, readable table of rules:

| Relationship | Cost |
| --- | ---: |
| Same key | 0 |
| Relative major/minor | 1 |
| Same mode, adjacent on the circle of fifths | 2 |
| Other known relationship | 6 |
| Unknown key | 8 |

These are project heuristics, not universal rules about what sounds good. The app exposes the explanation so the DJ can audition a transition.

### `transition_cost`

For known BPMs, compare the next song's BPM at normal, half-time, and double-time interpretations:

```text
gap_percent = abs(next_bpm * ratio / previous_bpm - 1) * 100
ratio is one of 1, 0.5, or 2
```

Use the interpretation with the smallest gap. The tempo cost is `gap_percent / 5`. Unknown BPM gets a cost of 4 rather than an invented value.

The transition cost is:

```text
tempo cost + weighted key cost + genre cost + shift cost
```

Different known genre strings add 1. A ±1-semitone shift adds 0.5. Cut, echo-out, and unconstrained transitions use 35% of the normal key weight because this version treats harmonic overlap as less important for those styles.

When half-step key shifts are allowed, the function checks 0, -1, and +1 semitone on the incoming track. It remembers the selected shift, so the next transition uses that same performance key. It does not choose two different keys for the same track's incoming and outgoing transitions.

Half-time BPM matching and a half-step key shift are different things. A 64 BPM track may be compared with 128 BPM even when semitone shifting is disabled. No preview or audio file is actually stretched or transposed by this planner.

These weights are readable constants to experiment with. They were not learned from data or calibrated as probabilities.

## 2. `try_block`

Before considering a candidate, this function checks whether it can be appended:

- Its songs have not already been used.
- It fits the track-count and duration bounds.
- It does not replace another song in a fixed slot.
- A fixed song is not used in the wrong slot.
- Any timed anchor is within its declared tolerance.
- Repeated tagged artists satisfy the spacing rule.
- A closer is not followed by another song in the same locked block.

A failing candidate returns `None`. It never gets an enormous penalty as a substitute for rejecting it.

Artist spacing is measured from song start to song start. The application splits common comma/semicolon/feat artist tags; it does not resolve every artist alias or collaboration format. Timing uses full track durations, without trimming or mixing overlap.

## 3. `generate_plan` and `search`

The main search works like this:

```text
start with an empty order and an empty used-song set

search(current state):
    if the target and required tracks are satisfied:
        return this state

    check the search limits and missed-anchor conditions
    build a min-heap of eligible next blocks

    while there are candidates and retry choices remain:
        remove the cheapest-priority block
        make a new state with that block added
        search from the new state

        if that search succeeds:
            return its result

        otherwise, try the next candidate

    return failure
```

A required block gets a small priority bonus of 1 so it is less likely to be left until the end. When the number of remaining slots equals the number of still-required songs, optional songs are not considered. The priority bonus affects selection order; it is not included in the reported musical transition cost.

`make_next_state` copies the current state's containers, then adds the block one song/step at a time. The new state contains the order, used IDs, transition explanations, recent artist start times, and total seconds. The previous state stays unchanged, which makes backtracking easier to understand and test. A shallow copy is sufficient because the search does not modify old step dictionaries or track records.

The default limits are 8 candidate choices at each state, 2,000 expanded states, 5 seconds, and at most 100 songs. These limits keep the class project usable on a real collection.

## A small example

Three tracks have the same genre and different artists:

| ID | BPM | Key |
| --- | ---: | --- |
| a | 120 | C |
| b | 121 | C |
| c | 128 | G |

Fix `a` as the opener. From `a`, `b` has a small BPM gap and the same key. Its cost is about 0.1667. Track `c` has a larger gap and a neighboring key, costing about 3.3333. The heap chooses `b`.

The remaining track is `c`. Going from `b` to `c` costs about 3.1570. The resulting order is `a → b → c`, with total cost 3.3237.

Run the actual example from the project folder:

```sh
.venv/bin/python scripts/demo_planner.py
```

The output includes `Optimal? False` on purpose. For the downloaded standalone copies, keep `Crate_Relay_Algorithm.py`, `parsing.py`, `scoring.py`, and `Crate_Relay_Demo.py` in the same folder and run `python3 Crate_Relay_Demo.py`.

## Why this is not Dijkstra's algorithm

Both can use a min-heap, but they use it differently. This planner ranks immediate next transitions and tries them in that order. It does not maintain shortest-known distances to every vertex or settle shortest paths.

Dijkstra's ordinary shortest-path problem does not directly express a fixed number of distinct songs, required tracks, locked pairs, artist spacing, and timed anchors. The same last song can have different futures depending on which songs have already been used.

Greedy choices can be globally worse. On a hypothetical graph, let A→B cost 1, A→C cost 2, B→C cost 100, and C→B cost 1. Starting at A, greedy takes A→B→C for 101, even though A→C→B costs 3. Limited backtracking repairs dead ends; it does not keep searching for a cheaper set after finding a valid one.

## Complexity

Let `n` be the eligible song count, `k` the output length, and `a` the maximum number of tagged artists on a song.

A straightforward greedy pass expands about `k` states. At each state, it checks at most `n` songs across the disjoint blocks and builds a heap of at most `n` blocks. Ignoring small artist lists, this is roughly **O(k n log n)** time. Copying path state adds O(k² a) across a single pass.

Backtracking can require many more states. If `S` states are expanded, a useful bound for this implementation is **O(S (n log n + n a + k a))**. An unrestricted search can be exponential; the configured state/time/branch limits bound the work here. Do not describe the entire search as guaranteed O(k n log n).

Heap frontiers remain on the recursion stack. Memory is **O(k n + k² a + n a)** in the worst case for this implementation. It avoids a full stored O(n²) edge table.

## Results and limits

- `ok`: a valid result under the modeled rules was found. This is not a proof of optimality.
- `no_solution`: the explored small search was exhausted without truncation.
- `search_limit`: no valid result was found within a limit. A valid result may still exist.

Count targets are exact. Duration targets allow ±5%, capped at 60 seconds. Elapsed-time anchors allow ±1 second; clock and intermediate duration-progress anchors allow ±30 seconds. In count mode, a progress anchor maps to the nearest slot. In duration mode, 0% is the opener and 100% is the closer.

Tracks without positive known durations are excluded from generation; a required one gives a clear error. Unknown key or BPM remains unknown and carries a penalty. There is no energy score. When key lock is disabled, key costs still use the tags and do not model continuous tempo-linked detuning; the result notes disclose that limitation.

The application checks returned IDs, fixed slots, locked pairs, timed anchors, artist spacing, count/duration and allowed shifts before applying the result. Failed generation preserves the previous draft. Successful generation can be undone.

## Code boundaries

- `planner.py`: the heap, eligibility checks, copied search state, greedy walk, and backtracking. This is the algorithm file to present.
- `parsing.py`: key-label cleanup, including the Camelot lookup table and display names.
- `scoring.py`: music-specific rules for key relationships and transition costs.
- `planning_service.py`: turns app settings into plain algorithm inputs, groups locked tracks, handles clock/progress anchors, and checks the output.
- `catalog.py`: library storage, imports, exports, and saved project validation.
- React/Electron files: buttons, graph cards, audio preview and communication with Python.

## What to be ready to explain

1. Why use a set for used tracks instead of repeatedly scanning the order?
2. How do heap push/pop restore the heap property?
3. What does an edge cost mean, and which values are project choices?
4. Why are hard constraints rejected before inserting a candidate?
5. What state has to be copied for backtracking?
6. Why isn't a greedy answer necessarily optimal?
7. Why does a search-limit failure not prove infeasibility?
8. How does the code keep ±1-semitone suggestions consistent across a track?

Background references: [Python's heap documentation](https://docs.python.org/3.13/library/heapq.html) describes list-based min-heaps; this project implements its own small heap. [Mixxx's harmonic mixing documentation](https://manual.mixxx.org/2.5/en/chapters/djing_with_mixxx.html#harmonic-mixing) explains key lock and key matching. The numerical costs above are this project's own heuristics.
