"""app-specific checks that keep the main algorithm short.

these checks still enforce positions, times, required songs, locked pairs,
and artist spacing. they do not pick songs or try alternative orders.
the simpler planner can get stuck even when a different order would work.
"""

from .scoring import transition_cost


def try_block(block, state, tracks, request):
    # a block is usually one song. a locked pair/chain is one block too,
    # because its songs have to be added together in their existing order.
    # None means the block breaks a rule. otherwise return its scored steps.
    # a closer already picked cannot have anything after it.
    if request['closer'] in state['used']:
        return None

    # keep enough count slots for must-play songs. optional songs cannot
    # take a slot once every remaining slot is needed for a required song.
    if request['mode'] == 'tracks':
        remaining_required = set()
        for track_id in request['required']:
            if track_id not in state['used']:
                remaining_required.add(track_id)
        spaces = request['targetCount'] - len(state['order'])
        if len(remaining_required) > spaces:
            return None
        if len(remaining_required) == spaces:
            for track_id in block:
                if track_id not in remaining_required:
                    return None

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

        # elapsed is the start time of this song, using full song lengths.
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
        edge['trackId'] = track_id
        edge['startSeconds'] = elapsed
        placements.append(edge)
        elapsed += track['duration']  # next start uses the full song length
        previous = track
        previous_shift = edge['semitones']

        # the closer cannot have another song after it inside this block.
        if track_id == request['closer'] and offset != len(block) - 1:
            return None

    if request['mode'] == 'tracks':
        new_count = len(state['order']) + len(block)
        if new_count > request['targetCount']:
            return None
    if request['mode'] == 'minutes':
        latest_end = request['targetSeconds'] + request['durationTolerance']
        if elapsed > latest_end:
            return None

        # required songs still need time after this block. this is only a
        # space check, not a search through different future orders.
        required_seconds = 0
        for track_id in request['required']:
            if track_id not in state['used'] and track_id not in block:
                required_seconds += tracks[track_id]['duration']
        if elapsed + required_seconds > latest_end:
            return None

    if request['closer'] in block:
        # only add the closer when this block can actually finish the set.
        for track_id in request['required']:
            if track_id not in state['used'] and track_id not in block:
                return None
        if request['mode'] == 'tracks':
            if len(state['order']) + len(block) != request['targetCount']:
                return None
        elif abs(elapsed - request['targetSeconds']) > request['durationTolerance']:
            return None

    # hard rules reject a block completely. musical preferences only affect
    # its cost. even a great key match cannot override a fixed position.
    return placements


def goal_reached(state, request):
    # this is just a yes/no check, not another search.
    for track_id in request['required']:
        if track_id not in state['used']:
            return False
    if request['closer']:
        if len(state['order']) == 0 or state['order'][-1] != request['closer']:
            return False
    if request['mode'] == 'tracks':
        # count mode is exact; duration mode below allows a small tolerance.
        return len(state['order']) == request['targetCount']
    difference = abs(state['seconds'] - request['targetSeconds'])
    return difference <= request['durationTolerance']
