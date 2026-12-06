import copy
import random
import sys
import unittest
from unittest.mock import patch
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from craterelay.planner import generate_plan
from craterelay.parsing import parse_key, key_name
from craterelay.scoring import transition_cost


def song(name, bpm=120, key='C', duration=180, artist=None):
    return {'id': name, 'title': name, 'artist': artist or name,
            'artists': [artist or name], 'bpm': bpm, 'key': key,
            'duration': duration, 'genre': 'House', '_key': parse_key(key)}


def request(tracks, count=3, **changes):
    result = {'tracks': tracks, 'blocks': [[t['id']] for t in tracks], 'required': [],
              'fixed': {}, 'fixedByTrack': {}, 'timeAnchors': {}, 'closer': None,
              'mode': 'tracks', 'targetCount': count, 'targetSeconds': 600,
              'durationTolerance': 30, 'maxTracks': count,
              'artistSpacingSeconds': 0, 'allowSemitoneShift': False,
              'transition': 'Blend'}
    result.update(changes)
    return result


class ScoreTests(unittest.TestCase):
    def test_key_normalization(self):
        self.assertEqual(parse_key('Dbm'), parse_key('C#m'))
        self.assertEqual(parse_key('B♭'), parse_key('A#'))
        self.assertEqual(parse_key('8A'), parse_key('Am'))
        self.assertEqual(parse_key('8B'), parse_key('C'))
        self.assertEqual(len({parse_key(str(i)+mode) for i in range(1,13) for mode in 'AB'}),24)
        self.assertIsNone(parse_key('unknown'))
        self.assertEqual(key_name(parse_key('B'), 1), 'C')

    def test_half_time_is_not_a_semitone_shift(self):
        edge = transition_cost(song('a',128), song('b',64), 0,
                               {'transition':'Blend','allowSemitoneShift':False})
        self.assertEqual(edge['tempoRatio'], 2)
        self.assertEqual(edge['bpmChangePercent'], 0)
        self.assertEqual(edge['semitones'], 0)

    def test_key_labels_accept_spacing_but_reject_unrecognized_endings(self):
        self.assertEqual(parse_key('  Db minor  '), parse_key('C#m'))
        self.assertEqual(parse_key('C\tmaj'), parse_key('C'))
        self.assertEqual(parse_key('12a'), parse_key('C#m'))
        self.assertEqual(parse_key('Cb'), parse_key('B'))
        for label in [None, '', '13A', '01A', 'C #m', 'C##', 'C blues', 'C MINOR']:
            with self.subTest(label=label):
                self.assertIsNone(parse_key(label))

    def test_semitone_permission_and_shift_consistency(self):
        left, right = song('a',120,'C'), song('b',120,'C#')
        no = transition_cost(left,right,0,{'transition':'Blend','allowSemitoneShift':False})
        yes = transition_cost(left,right,0,{'transition':'Blend','allowSemitoneShift':True})
        self.assertEqual(no['semitones'],0)
        self.assertEqual(yes['semitones'],-1)
        self.assertEqual(yes['performanceKey'],'C')
        self.assertLess(yes['cost'],no['cost'])
        next_edge=transition_cost(right,song('c',120,'G'),-1,{'transition':'Blend','allowSemitoneShift':False})
        self.assertEqual(next_edge['keyRelation'],'neighbor on the circle of fifths')

    def test_unknown_metadata_is_not_a_fabricated_match(self):
        edge=transition_cost(song('a'),song('b',None,''),0,{'transition':'Blend','allowSemitoneShift':True})
        self.assertEqual(edge['keyRelation'],'unknown key')
        self.assertEqual(edge['semitones'],0)
        self.assertGreater(edge['cost'],0)


class PlannerTests(unittest.TestCase):
    def setUp(self):
        self.tracks = [song('a', 120), song('b', 121), song('c', 122),
                       song('d', 125), song('e', 128)]

    def test_count_order_is_repeatable_unique_and_does_not_change_the_input(self):
        req = request(self.tracks)
        before = copy.deepcopy(req)
        result = generate_plan(req)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['order'], ['a', 'b', 'c'])
        self.assertEqual(len(set(result['order'])), 3)
        self.assertEqual(result['algorithm'], 'greedy-scan-v1')
        self.assertFalse(result['optimal'])
        self.assertEqual(result['stats']['backtracks'], 0)
        self.assertEqual(req, before)
        self.assertEqual(result, generate_plan(req))

    def test_required_song_and_fixed_slot(self):
        req = request(self.tracks, required=['e'], fixed={1: 'd'}, fixedByTrack={'d': 1})
        result = generate_plan(req)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['order'][1], 'd')
        self.assertIn('e', result['order'])

    def test_locked_pair_stays_together(self):
        req = request(self.tracks, blocks=[['c', 'e'], ['a'], ['b'], ['d']], required=['c', 'e'])
        result = generate_plan(req)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['order'].index('e'), result['order'].index('c') + 1)

    def test_greedy_can_get_stuck_even_when_a_valid_order_exists(self):
        tracks = [song('a', 100, duration=200), song('b', 120, duration=180),
                  song('c', 121, duration=180)]
        req = request(tracks, required=['c'], timeAnchors={'c': (180, 1)})
        before = copy.deepcopy(req)
        result = generate_plan(req)
        self.assertEqual(result['status'], 'greedy_dead_end')
        self.assertIn('A valid order may still exist', result['message'])
        self.assertEqual(result['stats']['backtracks'], 0)
        self.assertEqual(req, before)

        # b -> c -> a is valid. forcing that opener lets the simple walk find it.
        req['fixed'] = {0: 'b'}
        req['fixedByTrack'] = {'b': 0}
        result = generate_plan(req)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['order'], ['b', 'c', 'a'])
        self.assertEqual(result['steps'][1]['startSeconds'], 180)

    def test_artist_spacing_is_enforced(self):
        tracks = [song('a', artist='same'), song('b', artist='same'), song('c', artist='other')]
        result = generate_plan(request(tracks, artistSpacingSeconds=360))
        self.assertEqual(result['status'], 'ok')
        same = [i for i, track_id in enumerate(result['order']) if track_id in ('a', 'b')]
        self.assertEqual(same, [0, 2])

    def test_duration_target_reserves_time_for_required_closer(self):
        req = request(self.tracks, mode='minutes', targetSeconds=540, durationTolerance=0,
                      maxTracks=5, required=['e'], closer='e')
        result = generate_plan(req)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['seconds'], 540)
        self.assertEqual(result['order'][-1], 'e')

    def test_locked_block_checks_artist_spacing_inside_the_block(self):
        tracks = [song('a', artist='same'), song('b', artist='same'), song('c')]
        req = request(tracks, blocks=[['a', 'b'], ['c']], required=['a', 'b'],
                      artistSpacingSeconds=360)
        self.assertEqual(generate_plan(req)['status'], 'greedy_dead_end')
        req['artistSpacingSeconds'] = 180
        self.assertEqual(generate_plan(req)['status'], 'ok')

    def test_closer_is_not_chosen_early(self):
        req = request(self.tracks, required=['a'], closer='a')
        result = generate_plan(req)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['order'][-1], 'a')
        self.assertEqual(len(result['order']), 3)

    def test_local_cheapest_is_not_a_globally_cheapest_order(self):
        weights = {('a', 'b'): 1, ('a', 'c'): 2, ('b', 'c'): 100, ('c', 'b'): 1}

        def edge(left, right, left_shift, options):
            cost = 0
            if left is not None:
                cost = weights[(left['id'], right['id'])]
            return {'cost': cost, 'semitones': 0, 'performanceKey': 'C', 'keyRelation': 'example'}

        req = request(self.tracks[:3], fixed={0: 'a'}, fixedByTrack={'a': 0})
        with patch('craterelay.rules.transition_cost', side_effect=edge):
            result = generate_plan(req)
        self.assertEqual(result['order'], ['a', 'b', 'c'])
        self.assertEqual(result['score'], 101)
        self.assertFalse(result['optimal'])
        self.assertEqual(weights[('a', 'c')] + weights[('c', 'b')], 3)

    def test_small_random_orders_obey_count_required_and_fixed_position(self):
        rng = random.Random(12)
        for case in range(100):
            tracks = []
            for i in range(6):
                tracks.append(song(str(i), rng.randint(80, 150), rng.choice(['C', 'Am', 'G', 'D'])))
            req = request(tracks, 4, required=['5'], fixed={2: '4'}, fixedByTrack={'4': 2})
            with self.subTest(case=case):
                result = generate_plan(req)
                self.assertEqual(result['status'], 'ok')
                self.assertEqual(len(set(result['order'])), 4)
                self.assertEqual(result['order'][2], '4')
                self.assertIn('5', result['order'])

    def test_too_few_eligible_songs_gives_an_honest_greedy_failure(self):
        req = request(self.tracks[:2], count=3)
        result = generate_plan(req)
        self.assertEqual(result['status'], 'greedy_dead_end')
        self.assertNotIn('order', result)


if __name__ == '__main__':
    unittest.main()
