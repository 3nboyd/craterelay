"""the part of crate relay that actually picks the song order.

the main idea is a greedy walk through a weighted graph:
    - each song is a vertex
    - a possible transition is an edge, and lower costs are better
    - a min-heap lets us try the cheapest next choice first
    - if that choice gets stuck, we backtrack and try another one

we calculate edges as we need them instead of storing every possible pair.
a valid seed is improved with bounded whole-block moves. No global optimum is claimed.

for the video, i would start at generate_plan to show the overall process,
then go through the heap, constraint checks, and backtracking below.
parsing.py handles key labels, and scoring.py handles the music-specific costs.
this file only uses song data. the app, database, and audio are handled elsewhere.
"""

import time
from .parsing import parse_key
from .scoring import transition_cost


# 1. the priority queue
# the tree is stored in a list, so we do not need separate node objects.
# for index i: parent = (i - 1) // 2, left = 2*i + 1, right = 2*i + 2.
# // is integer division, since a list index has to be a whole number.
class MinHeap:
    def __init__(self):
        self.items = []  # this list stores the heap

    def push(self, item):
        # each item is (priority, block_index). python compares the priority
        # first, then the index if priorities tie. this keeps ties consistent.
        self.items.append(item)
        child = len(self.items) - 1  # index of the item we just added

        # the new item starts at the bottom. move it up while its parent is
        # larger. only this path can be out of order after an insertion.
        while child > 0:
            parent = (child - 1) // 2  # find its parent in the list
            if self.items[parent] <= self.items[child]:
                break

            temp = self.items[parent]
            self.items[parent] = self.items[child]
            self.items[child] = temp
            child = parent  # keep checking from the new position

    def pop(self):
        if len(self.items) == 0:
            raise IndexError('pop from an empty heap')

        # the root is always the smallest item, but the rest of the list is
        # not fully sorted. save the root before moving the last item there.
        smallest = self.items[0]  # save the answer before changing the tree
        last = self.items.pop()  # remove the last item from the list

        # if there was just one item, pop already left an empty list.
        if len(self.items) > 0:
            self.items[0] = last  # fill the empty root, then fix the order
            parent = 0
            while parent * 2 + 1 < len(self.items):
                left_child = parent * 2 + 1
                right_child = left_child + 1  # the right child might not exist
                smaller_child = left_child

                # swap with the smaller child so neither child ends up
                # smaller than its parent once we finish moving down.
                if right_child < len(self.items):
                    if self.items[right_child] < self.items[left_child]:
                        smaller_child = right_child
                if self.items[parent] <= self.items[smaller_child]:
                    break

                temp = self.items[parent]
                self.items[parent] = self.items[smaller_child]
                self.items[smaller_child] = temp
                parent = smaller_child

        # push and pop each follow one tree path, so both are o(log n).
        return smallest

    def __len__(self):
        return len(self.items)  # lets us use len(heap)


# 2. check whether a whole block can be added to the current order
def try_block(block, state, tracks, request):
    # a block is usually one song. a locked pair/chain is one block too,
    # because its songs have to be added together in their existing order.
    # None means the block breaks a rule. otherwise return its scored steps.
    placements = []
    elapsed = state['seconds']  # the next song would start here
    previous = None
    previous_shift = 0
    if len(state['order']) > 0:
        previous_id = state['order'][-1]  # -1 gets the last song
        previous = tracks[previous_id]
        previous_shift = state['steps'][-1]['semitones']

    # this holds artist starts inside the block we are testing. the state
    # only knows about songs that were added before this block.
    block_artists = {}
    for offset in range(len(block)):
        track_id = block[offset]
        if track_id in state['used']:
            return None
        slot = len(state['order']) + offset  # this song's zero-based position
        if slot >= request['maxTracks']:
            return None

        # slots are zero-based, so slot 0 is the opener. check both ways:
        # do not replace a pinned song, or use it in a different slot.
        if slot in request['fixed']:
            if request['fixed'][slot] != track_id:
                return None
        if track_id in request['fixedByTrack']:
            if request['fixedByTrack'][track_id] != slot:
                return None

        # elapsed uses the service-normalized play-duration estimate.
        if track_id in request['timeAnchors']:
            target, tolerance = request['timeAnchors'][track_id]
            if abs(elapsed - target) > tolerance:
                return None

        track = tracks[track_id]
        for artist in track['artists']:
            last_start = None
            if artist in block_artists:
                last_start = block_artists[artist]
            elif artist in state['artists']:
                last_start = state['artists'][artist]

            # spacing is measured from one song's start to the next start,
            # not from the first song's end. unknown artists are not guessed.
            if last_start is not None:
                if elapsed - last_start < request['artistSpacingSeconds']:
                    return None
            block_artists[artist] = elapsed

        # the music details are in scoring.py; here we only need the edge cost.
        edge = transition_cost(previous, track, previous_shift, request)
        section = request.get('sections', {}).get(track_id)
        section_cost = 0.0
        if section:
            if request['mode'] == 'tracks':
                progress = (slot + 0.5) / request['targetCount']
            else:
                progress = (elapsed + track['duration'] / 2) / request['targetSeconds']
            lower = {'start': 0.0, 'middle': 1/3, 'end': 2/3}[section]
            # Distance from the requested third, not from an exact target.
            # No cost inside the third; no hard rule outside it.
            section_cost = round(18 * max(lower-progress, progress-(lower+1/3), 0), 4)
            edge['section'] = section
        edge['sectionCost'] = section_cost
        edge['cost'] = round(edge['cost'] + section_cost, 4)
        edge['trackId'] = track_id
        edge['startSeconds'] = elapsed
        placements.append(edge)
        elapsed += track['duration']  # next estimated start
        previous = track
        previous_shift = edge['semitones']

        # the closer cannot have another song after it inside this block.
        if track_id == request['closer'] and offset != len(block) - 1:
            return None

    # Do not spend limited candidate branches on a move that already misses
    # an unplaced timed anchor. In particular, an expensive locked opener
    # must remain discoverable even among many cheaper impossible openers.
    for track_id, (target, tolerance) in request['timeAnchors'].items():
        if track_id not in state['used'] and track_id not in block:
            if elapsed > target + tolerance:
                return None

    if request['mode'] == 'tracks':
        new_count = len(state['order']) + len(block)
        if new_count > request['targetCount']:
            return None
    if request['mode'] == 'minutes':
        latest_end = request['targetSeconds'] + request['durationTolerance']
        if elapsed > latest_end:
            return None

    # hard rules reject a block completely. musical preferences only affect
    # its cost. even a great key match cannot override a fixed position.
    return placements


def make_next_state(state, block, placements, tracks):
    # make separate containers for this choice. if it fails later, the old
    # state is still there, so we do not have to undo each individual change.
    # copy() is a shallow copy. that is enough because we do not edit old
    # step dictionaries or track records; we only append new steps.
    next_state = {
        'order': state['order'].copy(),
        'used': state['used'].copy(),
        'steps': state['steps'].copy(),
        'artists': state['artists'].copy(),
        'seconds': state['seconds'],
    }
    for track_id in block:
        next_state['order'].append(track_id)
        next_state['used'].add(track_id)
    for step in placements:
        next_state['steps'].append(step)
        track = tracks[step['trackId']]
        for artist in track['artists']:
            next_state['artists'][artist] = step['startSeconds']
        next_state['seconds'] += track['duration']
    return next_state


# 3. put the pieces together and search for an order
def generate_plan(request):
    # planning_service.py turns the app's settings into this request first.
    # its field names stay the same so this file still plugs into the app.
    # request['tracks'] is the eligible pool; blocks group locked songs.
    tracks = {}
    for original in request['tracks']:
        # copy the record before adding our numeric key, so the caller's
        # original data stays unchanged. _key is just our helper field.
        track = original.copy()  # leave the caller's record alone
        track['_key'] = parse_key(track.get('key'))  # key cleanup is in parsing.py
        tracks[track['id']] = track  # look up songs by id instead of scanning

    # dictionary lookup finds a song by id in average o(1) time.
    # sets also have average o(1) membership checks and store no duplicates.
    required = set(request['required'])  # songs that must make the final order
    stats = {'states': 0, 'edgesScored': 0, 'backtracks': 0}

    # the search could otherwise try a huge number of orders. cap the time,
    # number of expanded states, and choices tried from each state.
    # monotonic measures elapsed time without changes to the wall clock.
    deadline = time.monotonic() + request.get('maxSeconds', 5)
    max_states = request.get('maxStates', 2000)  # get uses this default if missing
    branch_limit = request.get('branchLimit', 8)  # choices to try per state

    # all recursive calls share this one flag. a dictionary lets them update
    # it without needing a global variable or python's nonlocal keyword.
    limits = {'hit': False}

    # these functions are inside generate_plan so they can read the same
    # tracks, request, and search limits without passing them every time.
    def goal_reached(state):
        for track_id in required:
            if track_id not in state['used']:
                return False
        if request['closer']:
            if len(state['order']) == 0:
                return False
            if state['order'][-1] != request['closer']:
                return False
        if request['mode'] == 'tracks':
            return len(state['order']) == request['targetCount']
        # duration mode allows a small tolerance; count mode is exact.
        difference = abs(state['seconds'] - request['targetSeconds'])
        return difference <= request['durationTolerance']

    def search(state):
        # recursive base case: a complete valid order can go straight back
        # through the earlier calls. we stop at this first valid result.
        if goal_reached(state):
            return state
        if stats['states'] >= max_states or time.monotonic() >= deadline:
            limits['hit'] = True
            return None
        stats['states'] += 1  # count this partial order as an expanded state

        # stop dead ends before scoring more candidates. a closer already
        # in an unfinished order cannot have more songs after it.
        if request['closer'] in state['used']:
            return None
        if len(state['order']) >= request['maxTracks']:
            return None
        for track_id in request['timeAnchors']:
            target, tolerance = request['timeAnchors'][track_id]
            if track_id not in state['used']:
                if state['seconds'] > target + tolerance:
                    return None

        remaining_required = set()
        for track_id in required:
            if track_id not in state['used']:
                remaining_required.add(track_id)

        # if all remaining slots are needed for required songs, optional
        # songs have to be skipped. there is no room left for them.
        only_required = False
        if request['mode'] == 'tracks':
            spaces = request['targetCount'] - len(state['order'])
            if len(remaining_required) > spaces:
                return None
            if len(remaining_required) == spaces:
                only_required = True

        heap = MinHeap()
        for index in range(len(request['blocks'])):
            if stats['states'] >= max_states or time.monotonic() >= deadline:
                limits['hit'] = True
                return None
            block = request['blocks'][index]
            # the service provides disjoint blocks, so if the first song
            # is already used, this whole block has already been added.
            if block[0] in state['used']:
                continue
            if only_required:
                has_optional_song = False
                for track_id in block:
                    if track_id not in remaining_required:
                        has_optional_song = True
                        break
                if has_optional_song:
                    continue

            placements = try_block(block, state, tracks, request)
            if placements is None:
                continue  # a hard rule rejected this block
            cost = 0
            for step in placements:
                cost += step['cost']
            stats['edgesScored'] += len(placements)

            # give a required block a small priority bonus so we are less
            # likely to leave it too late. apply it once per block, not once
            # per required song. it does not change the reported music cost.
            priority = cost
            for track_id in block:
                if track_id in remaining_required:
                    priority -= 1.0  # smaller numbers come out of the heap first
                    break
            heap.push((priority, index))  # keep its rank and where to find it

        attempts = 0
        while len(heap) > 0 and attempts < branch_limit:
            # this is the greedy choice: try the cheapest eligible block.
            # the index points back to its song ids in request['blocks'].
            candidate = heap.pop()  # lowest priority first
            index = candidate[1]
            block = request['blocks'][index]
            placements = try_block(block, state, tracks, request)
            next_state = make_next_state(state, block, placements, tracks)

            # recursion asks the same question with a longer partial order:
            # can we finish the set from here? the call stack remembers the
            # earlier state and heap while this next choice is being tried.
            result = search(next_state)
            if result is not None:
                return result

            # that choice boxed us in. the previous state was never changed,
            # so backtracking is just trying the next item in its heap.
            stats['backtracks'] += 1
            attempts += 1  # this candidate failed, so count the retry
            if stats['states'] >= max_states or time.monotonic() >= deadline:
                limits['hit'] = True
                return None

        # candidates left in the heap mean the branch limit stopped us.
        # do not claim no solution exists if we skipped possible choices.
        if len(heap) > 0:
            limits['hit'] = True
        return None

    # a state is everything we need to keep building one partial set:
    # order = song ids in order, used = fast membership checks,
    # steps = transition explanations, artists = most recent start per artist,
    # seconds = total duration so far. set() is empty; {} would be a dict.
    initial = {
        'order': [],
        'used': set(),
        'steps': [],
        'artists': {},
        'seconds': 0.0,
    }
    result = search(initial)  # start with no songs picked
    if result is None:
        status = 'no_solution'
        message = 'No order satisfies these constraints using the eligible tracks.'
        if limits['hit']:
            status = 'search_limit'
            message = 'No valid set found within the greedy search limits. This does not prove one is impossible.'
        return {'status': status, 'message': message, 'stats': stats}

    # Improve the complete seed rather than stopping at the first feasible
    # walk. Every move is rechecked against the same hard rules, including
    # timed anchors, spacing and chained transitions. Blocks stay indivisible.
    block_by_first = {block[0]: block for block in request['blocks']}
    chosen = []
    index = 0
    while index < len(result['order']):
        block = block_by_first[result['order'][index]]
        chosen.append(block)
        index += len(block)
    stats['improvements'] = 0
    stats['optimizationChecks'] = 0
    incumbent_cost = sum(step['cost'] for step in result['steps'])
    max_checks = request.get('maxOptimizationChecks', 2000)

    def evaluate(blocks):
        state = initial
        for block in blocks:
            placements = try_block(block, state, tracks, request)
            if placements is None:
                return None
            state = make_next_state(state, block, placements, tracks)
        return state if goal_reached(state) else None

    # Replacement can improve which optional songs make a count/time-limited
    # set. Required songs and fixed chains are still checked by evaluate.
    # Relocation escapes poor greedy choices, while swapping can improve an
    # order whose intervening fixed slots make relocation impossible.
    for _ in range(4):
        improved = False
        chosen_ids = {track_id for block in chosen for track_id in block}
        for slot in range(len(chosen)):
            if any(track_id in required for track_id in chosen[slot]):
                continue
            for block in request['blocks']:
                if any(track_id in chosen_ids for track_id in block):
                    continue
                if stats['optimizationChecks'] >= max_checks or time.monotonic() >= deadline:
                    break
                candidate = chosen.copy()
                candidate[slot] = block
                stats['optimizationChecks'] += 1
                trial = evaluate(candidate)
                if trial is None:
                    continue
                cost = sum(step['cost'] for step in trial['steps'])
                if cost < incumbent_cost - 0.00001:
                    chosen, result, incumbent_cost = candidate, trial, cost
                    chosen_ids = {track_id for part in chosen for track_id in part}
                    stats['improvements'] += 1
                    improved = True
            if stats['optimizationChecks'] >= max_checks or time.monotonic() >= deadline:
                break
        for left in range(len(chosen)):
            for right in range(len(chosen)):
                if left == right:
                    continue
                for move in ('swap', 'relocate'):
                    if stats['optimizationChecks'] >= max_checks or time.monotonic() >= deadline:
                        break
                    candidate = chosen.copy()
                    if move == 'swap':
                        candidate[left], candidate[right] = candidate[right], candidate[left]
                    else:
                        candidate.insert(right, candidate.pop(left))
                    stats['optimizationChecks'] += 1
                    trial = evaluate(candidate)
                    if trial is None:
                        continue
                    cost = sum(step['cost'] for step in trial['steps'])
                    if cost < incumbent_cost - 0.00001:
                        chosen, result, incumbent_cost = candidate, trial, cost
                        stats['improvements'] += 1
                        improved = True
                if stats['optimizationChecks'] >= max_checks or time.monotonic() >= deadline:
                    break
            if stats['optimizationChecks'] >= max_checks or time.monotonic() >= deadline:
                break
        if not improved or stats['optimizationChecks'] >= max_checks or time.monotonic() >= deadline:
            break

    total_cost = 0
    for step in result['steps']:
        total_cost += step['cost']

    # a min-heap does not automatically make this dijkstra's algorithm.
    # we rank immediate choices, not shortest distances from a source.
    # backtracking escapes dead ends and local moves compare valid orders,
    # but this bounded search does not enumerate every possible order. that is why optimal stays False even when we succeed.
    return {
        'status': 'ok',
        'order': result['order'],
        'steps': result['steps'],
        'seconds': result['seconds'],
        'score': round(total_cost, 4),
        'algorithm': 'constrained-local-search-v2',
        'optimal': False,
        'stats': stats,
    }
