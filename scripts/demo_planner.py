"""a small example to run while explaining the algorithm in the video."""

import sys
from pathlib import Path

# the project keeps the algorithm under backend, so let python look there.
# the standalone copy imports the algorithm from its own folder instead.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from craterelay.planner import generate_plan

# keep the data small enough to follow by hand. all songs last 3 minutes,
# and the artists are different so artist spacing does not affect this demo.
tracks = [
    {
        'id': 'a',
        'title': 'Opener',
        'artists': ['Artist A'],
        'bpm': 120,
        'key': 'C',
        'genre': 'House',
        'duration': 180,
    },
    {
        'id': 'b',
        'title': 'Close tempo',
        'artists': ['Artist B'],
        'bpm': 121,
        'key': 'C',
        'genre': 'House',
        'duration': 180,
    },
    {
        'id': 'c',
        'title': 'Next key',
        'artists': ['Artist C'],
        'bpm': 128,
        'key': 'G',
        'genre': 'House',
        'duration': 180,
    },
]

# fix a as the opener. each song is its own block because none are paired.
# in count mode, targetCount is used and targetSeconds is not the goal.
request = {
    'tracks': tracks,
    'blocks': [['a'], ['b'], ['c']],
    'required': [],
    'fixed': {0: 'a'},
    'fixedByTrack': {'a': 0},
    'timeAnchors': {},
    'closer': None,
    'mode': 'tracks',
    'targetCount': 3,
    'targetSeconds': 540,
    'durationTolerance': 0,
    'maxTracks': 3,
    'artistSpacingSeconds': 0,
    'allowSemitoneShift': False,
    'transition': 'Blend',
}

result = generate_plan(request)
if result['status'] != 'ok':
    print(result['message'])
    sys.exit(1)

# from a, b has the same key and a much smaller bpm gap than c.
# expect a -> b -> c, with a total transition cost of 3.3237.
print('Order:', ' -> '.join(result['order']))
for step in result['steps']:
    print(step['trackId'], '|', step['keyRelation'], '| cost:', step['cost'])
print('Total cost:', result['score'])

# finding a valid order does not prove we found the cheapest possible order.
print('Optimal?', result['optimal'])
print('Candidate transitions checked:', result['stats']['edgesScored'])
