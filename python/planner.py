"""the simple version for my data structures final project.

songs are vertices in a weighted graph, and transition costs are edge weights.
we do a greedy walk: scan the possible next choices, take the cheapest valid
one, and repeat. we do not build every edge ahead of time.

list = the song order, dictionary = songs by id, set = songs already used.
there is no heap, recursion, backtracking, or search-limit tuning here.
parsing, music scoring, and app rules are supporting helpers in other files.
"""

from backend.parsing import parse_key
from rules import goal_reached, try_block


def generate_plan(request):
    tracks = {}  # average O(1) lookup by song id
    for original in request['tracks']:
        track = original.copy()  # do not change the original library record
        track['_key'] = parse_key(track.get('key'))
        tracks[track['id']] = track

    # keep one current order. we never copy whole paths or go back to an old one.
    state = {
        'order': [],  # a list keeps the songs in playback order
        'used': set(),  # fast membership checks stop duplicate songs
        'steps': [],  # transition costs and explanations for the app
        'artists': {},  # most recent start time for each tagged artist
        'seconds': 0.0,
    }
    score = 0
    # keep the app's saved stats format; backtracks is always zero here.
    stats = {'states': 0, 'edgesScored': 0, 'backtracks': 0}

    while not goal_reached(state, request):
        # reset these each round. None means we have not found a choice yet;
        # starting best_cost at 0 would reject every positive-cost transition.
        best_block = None
        best_steps = None
        best_cost = None
        stats['states'] += 1

        # a block is one song, or a locked pair that has to stay together.
        # scanning the choices is simpler than building a priority queue.
        for block in request['blocks']:
            # the app makes non-overlapping blocks, so checking the first
            # song is enough to tell whether this block was already picked.
            if block[0] in state['used']:
                continue  # this block was already added
            steps = try_block(block, state, tracks, request)
            if steps is None:
                continue  # a rule rejected it, so it cannot be our next choice

            cost = 0
            # a locked block can have several transitions, so total them.
            for step in steps:
                cost += step['cost']
            stats['edgesScored'] += len(steps)

            if best_cost is None or cost < best_cost:
                # strict < keeps the first candidate if two costs are equal.
                best_cost = cost
                best_block = block
                best_steps = steps  # keep the cheapest valid choice seen so far

        if best_block is None:
            # greedy choices can box us in. this is not proof that no valid
            # order exists; this version just does not go back and try again.
            return {
                'status': 'greedy_dead_end',
                'message': 'The simple greedy planner got stuck. Try fewer restrictions or a different pool. A valid order may still exist.',
                'stats': stats,
            }

        for track_id in best_block:
            state['order'].append(track_id)
            state['used'].add(track_id)
        # the rest is bookkeeping for the app and its next rule checks.
        for step in best_steps:
            state['steps'].append(step)
            track = tracks[step['trackId']]
            for artist in track['artists']:
                state['artists'][artist] = step['startSeconds']
            state['seconds'] += track['duration']
        score += best_cost
        # now loop again with the longer order and choose its next block.

    # locally cheapest does not mean globally cheapest. we stop as soon as
    # the order meets the target and the rules, without comparing full sets.
    return {
        'status': 'ok',
        'order': state['order'],
        'steps': state['steps'],
        'seconds': state['seconds'],
        'score': round(score, 4),
        'algorithm': 'greedy-scan-v1',
        'optimal': False,
        'stats': stats,
    }
