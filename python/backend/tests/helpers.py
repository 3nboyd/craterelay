"""small example songs and inputs shared by the three test files."""


def song(track_id, bpm=120):
    return {
        'id': track_id, 'title': track_id, 'artist': track_id,
        'artists': [track_id], 'bpm': bpm, 'key': 'G',
        '_key': (7, 'major'), 'duration': 180, 'genre': 'House',
    }


def request(tracks, count=None):
    if count is None:
        count = len(tracks)
    return {
        'tracks': tracks, 'blocks': [[track['id']] for track in tracks],
        'required': [], 'fixed': {}, 'fixedByTrack': {},
        'timeAnchors': {}, 'closer': None,
        'mode': 'tracks', 'targetCount': count, 'maxTracks': count,
        'targetSeconds': 600, 'durationTolerance': 30,
        'artistSpacingSeconds': 0, 'allowSemitoneShift': False,
        'transition': 'Blend',
    }


def empty_state():
    return {'order': [], 'used': set(), 'steps': [],
            'artists': {}, 'seconds': 0}
