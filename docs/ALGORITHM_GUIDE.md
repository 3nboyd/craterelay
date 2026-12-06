# simple planner walkthrough for the video

this guide is for the `final-project` branch. the fuller version is preserved at [full-software](https://github.com/3nboyd/craterelay/tree/full-software).

the file to explain is **python/planner.py**. it has one function: `generate_plan`.

`scoring.py` and `rules.py` sit beside it in `python/`. all other python support code is inside `python/backend/`, including `parsing.py`, `catalog.py`, and `planning_service.py`. the three top-level files are the ones to open for the algorithm walkthrough.

## the main idea

"i treat each song as a vertex, and a possible transition as a weighted edge. a smaller weight means a better match. at each step i scan the valid next choices and add the cheapest one. then i repeat until the set meets the target."

this is a greedy walk through an implicit weighted graph. implicit just means we calculate the edges when needed, instead of storing every possible song pair.

## the three data structures

| structure | where it is used | why |
| --- | --- | --- |
| list | `state['order']` and the candidate blocks | preserves playback order |
| dictionary | `tracks` | finds the full song record from its id, average O(1) |
| set | `state['used']` | checks whether we already picked a song, average O(1) |

there is no priority queue or recursion in this version. finding the cheapest choice is a normal loop with a running minimum.

## walk through the function

1. build the `tracks` dictionary. copy each record before adding the parsed key so the input library stays unchanged.
2. start with an empty order, an empty used-song set, and zero seconds.
3. while the target has not been reached, reset `best_block`, `best_steps`, and `best_cost`.
4. scan the candidate blocks. a block is usually one song; a locked pair is a block of two songs that stay together.
5. skip used blocks. ask `try_block` whether the next block fits the app's rules. it returns `None` for a rejected choice, or its scored steps if it fits.
6. add up that block's transition costs. if it is cheaper than the best choice so far, remember it. using `<` instead of `<=` keeps the first choice on a tie.
7. if nothing fits, report a greedy dead end. the app keeps the previous draft.
8. otherwise append the chosen songs to the list, add their ids to the set, and update the time and artist starts.
9. loop again. when the goal is reached, return the ordered ids and their explanations.

in pseudocode:

```text
start with an empty order and used set
while the target is not reached:
    best = none
    for each possible next block:
        skip it if already used or a rule rejects it
        keep it if its cost is lower than the best seen so far
    if nothing fits:
        report that this greedy walk got stuck
    add the best block to the order and used set
return the order
```

## what the helper files do

these do not need a detailed walkthrough in the video:

- `parsing.py` turns music-key labels into a consistent numeric format. the camelot table is just a lookup table.
- `scoring.py` calculates a cost from bpm, key, genre, and allowed shifts. the weights are project choices, not universal rules about music.
- `rules.py` checks count/duration, used songs, fixed positions, timed anchors, artist spacing and locked blocks. it also reserves enough room for required songs. it does not search other orders.
- `planning_service.py` connects the app to this function and independently validates a successful result.

one sentence is enough: "the helper files clean up the music tags, score a transition, and check whether a choice is allowed. the algorithm's job is to compare those choices and build the order."

## a small example

| song | bpm | key |
| --- | --- | --- |
| a | 120 | c |
| b | 121 | c |
| c | 128 | g |

all three have different artists and the same genre. fix a as the opener.

- from a, b costs about 0.1667 and c costs about 3.3333, so choose b.
- from b, only c remains, costing about 3.1570.
- return a -> b -> c with total cost 3.3237.

run the example from the project folder:

```sh
node scripts/python.cjs scripts/demo_planner.py
```

the result deliberately says `Optimal? False`.

## why it can be worse

suppose a -> b costs 1, a -> c costs 2, b -> c costs 100, and c -> b costs 1. starting at a, the algorithm chooses b first because 1 is cheaper than 2. the total is then 101. choosing c first would give a total of 3.

so a locally cheapest choice is not necessarily the globally cheapest order. this is also not dijkstra's algorithm: we do not keep shortest-known distances from a source.

with anchors or spacing rules, an early choice can also prevent the rest of the set from fitting. the simple version reports `greedy_dead_end`, which is not proof that the constraints are impossible. the `full-software` branch has limited backtracking to recover from some of these cases.

## complexity

for the simple one-song-block case, if scoring and rule checks take constant time, choosing k songs from n candidates takes O(k n) time: k rounds, with a scan of up to n choices each round. we only remember the best choice from each scan.

the app's extra rules can add work, such as checking required-song ids or artists inside a block. include that overhead when describing the full app. storage is O(n + k) with a fixed number of artists per song: the song dictionary plus the chosen order, used ids, and explanations. we do not store an n-by-n graph or a tree of alternate orders.

## what to be ready to answer

- why does the order use a list, while duplicate checks use a set?
- what does the dictionary let us look up quickly?
- where are the vertices and edge weights if there is no graph object?
- how does the running minimum pick the next song?
- why does a greedy choice not guarantee the best complete set?
- what happens if no next song fits?

keep the answer focused on the scan, the running minimum, and the three data structures. the rest is app support.
