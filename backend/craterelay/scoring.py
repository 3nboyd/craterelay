"""the music rules that turn a possible transition into an edge cost.

the numbers here are preferences for this project, not data structures.
planner.py just calls transition_cost and uses the returned cost in its heap.
"""

from .parsing import key_name


def key_cost(left, right):
    # these costs are project choices, not strict rules about what sounds good.
    # return both the number and a short explanation for the app.
    if left is None or right is None:
        return (8.0, 'unknown key')
    if left == right:
        return (0.0, 'same key')

    left_pitch, left_mode = left
    right_pitch, right_mode = right
    if left_mode != right_mode:
        major_pitch = left_pitch
        minor_pitch = right_pitch
        if left_mode == 'minor':
            major_pitch = right_pitch
            minor_pitch = left_pitch

        # a relative minor starts 9 semitones above its relative major.
        # for example, c is 0 and a minor is 9.
        if (minor_pitch - major_pitch) % 12 == 9:
            return (1.0, 'relative major/minor')

    # moving 7 semitones up or 5 up reaches a neighboring key on the
    # circle of fifths. we only use this rule when the modes also match.
    gap = (right_pitch - left_pitch) % 12
    if left_mode == right_mode and gap in (5, 7):
        return (2.0, 'neighbor on the circle of fifths')
    return (6.0, 'less closely related keys')


# assign a cost to one possible transition
def transition_cost(left, right, left_shift, options):
    # left is the previous song and right is the song we might add.
    # a missing bpm gets a penalty, instead of pretending it is a perfect match.
    tempo_cost = 4.0  # default penalty when a bpm is unknown
    best_percent = None
    best_ratio = 1.0
    if left is not None and left.get('bpm') and right.get('bpm'):
        # some music can be counted at half or double time. a 64 bpm song
        # can match 128 bpm this way. this is separate from shifting its key.
        for ratio in (1.0, 0.5, 2.0):
            adjusted_bpm = right['bpm'] * ratio
            percent = abs(adjusted_bpm / left['bpm'] - 1) * 100
            if best_percent is None or percent < best_percent:
                best_percent = percent
                best_ratio = ratio
        tempo_cost = best_percent / 5.0  # a 5 percent gap adds 1 to the cost

    if left is None:
        # the opener has nothing before it, so there is no transition to score.
        tempo_cost = 0.0

    genre_cost = 0.0
    if left is not None and left.get('genre') and right.get('genre'):
        # casefold compares text without treating capitalization as a difference.
        if left['genre'].casefold() != right['genre'].casefold():
            genre_cost = 1.0

    weights = options.get('scoring', {})
    tempo_cost *= weights.get('tempoWeight', 1.0)
    genre_cost *= weights.get('genreWeight', 1.0)

    # cuts have less melodic overlap, so key gets less weight here.
    key_weight = 1.0
    if options['transition'] in ('Cut', 'Echo out', 'Unconstrained'):
        key_weight = 0.35

    key_weight *= weights.get('keyWeight', 1.0)

    shifts = [0]
    if options['allowSemitoneShift'] and right['_key'] is not None:
        shifts = [0, -1, 1]  # only try these if the user allows key shifts

    best_edge = None
    for shift in shifts:
        harmonic_cost = 0.0
        relation = 'opener'
        if left is not None:
            previous_key = left['_key']
            current_key = right['_key']

            # keep the previous song's chosen shift when scoring its outgoing
            # transition. we cannot use two different keys for the same song.
            if previous_key is not None:
                pitch, mode = previous_key
                previous_key = ((pitch + left_shift) % 12, mode)
            if current_key is not None:
                pitch, mode = current_key
                current_key = ((pitch + shift) % 12, mode)
            harmonic_cost, relation = key_cost(previous_key, current_key)

        # a shift has a small penalty so we do not suggest one for no benefit.
        # these are controller suggestions; this code does not change the audio.
        shift_cost = abs(shift) * 0.5
        cost = tempo_cost + harmonic_cost * key_weight + genre_cost + shift_cost
        edge = {
            'cost': round(cost, 4),
            'semitones': shift,
            'performanceKey': key_name(right['_key'], shift),
            'bpmChangePercent': best_percent,
            'tempoRatio': best_ratio,
            'keyRelation': relation,
            'tempoCost': tempo_cost,
            'keyCost': harmonic_cost * key_weight,
            'genreCost': genre_cost,
        }

        # keep the first option on a tie. since 0 is checked first, we prefer
        # leaving the key alone when shifting does not lower the cost.
        if best_edge is None or edge['cost'] < best_edge['cost']:
            best_edge = edge
    return best_edge


