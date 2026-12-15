import copy
import random
import sys
import unittest
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from craterelay.planner import MinHeap, generate_plan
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
              'transition': 'Blend', 'maxSeconds': 10, 'maxStates': 10000,
              'branchLimit': 100}
    result.update(changes)
    return result


class HeapTests(unittest.TestCase):
    def test_heap_matches_sorted_input_with_ties(self):
        rng = random.Random(42)
        values = [(rng.randrange(15), i) for i in range(1000)]
        heap = MinHeap()
        for item in values:
            heap.push(item)
        self.assertEqual([heap.pop() for _ in values], sorted(values))
        with self.assertRaises(IndexError):
            heap.pop()

    def test_interleaved_push_and_pop(self):
        heap = MinHeap()
        heap.push((5, 0)); heap.push((1, 0))
        self.assertEqual(heap.pop(), (1, 0))
        heap.push((0, 0))
        self.assertEqual(heap.pop(), (0, 0))
        self.assertEqual(heap.pop(), (5, 0))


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

    def test_scoring_weights_can_disable_or_prioritize_components(self):
        options={'transition':'Blend','allowSemitoneShift':False,
                 'scoring':{'tempoWeight':3,'keyWeight':0,'genreWeight':0}}
        edge=transition_cost(song('a',120,'C'),song('b',126,'C#'),0,options)
        self.assertEqual(edge['cost'],3)
        self.assertEqual(edge['keyCost'],0)
        options['scoring']={'tempoWeight':0,'keyWeight':2,'genreWeight':0}
        self.assertEqual(transition_cost(song('a'),song('b',126,'C#'),0,options)['cost'],12)

    def test_genre_metadata_and_legacy_weight_never_change_cost(self):
        options={'transition':'Blend','allowSemitoneShift':False,
                 'scoring':{'tempoWeight':1,'keyWeight':1,'genreWeight':100}}
        left,right=song('a'),song('b')
        before=transition_cost(left,right,0,options)
        right['genre']='Completely different'
        after=transition_cost(left,right,0,options)
        self.assertEqual(before,after)
        self.assertNotIn('genreCost',after)

    def test_retired_transition_style_never_changes_scoring(self):
        left,right=song('a',120,'C'),song('b',126,'C#')
        expected=transition_cost(left,right,0,{'allowSemitoneShift':True})
        for style in ('Blend','Short blend','Cut','Echo out','Unconstrained'):
            self.assertEqual(transition_cost(left,right,0,{'allowSemitoneShift':True,'transition':style}),expected)

    def test_openkey_matches_camelot_and_named_keys_around_entire_wheel(self):
        major=['C','G','D','A','E','B','F#','C#','Ab','Eb','Bb','F']
        minor=['Am','Em','Bm','F#m','C#m','Abm','Ebm','Bbm','Fm','Cm','Gm','Dm']
        for number in range(1,13):
            camelot=(number+6)%12+1
            for mode,names,suffix in [('d',major,'B'),('m',minor,'A')]:
                with self.subTest(number=number,mode=mode):
                    self.assertEqual(parse_key(f'{number}{mode}'),parse_key(names[number-1]))
                    self.assertEqual(parse_key(f'{number}{mode}'),parse_key(f'{camelot}{suffix}'))
                    self.assertEqual(parse_key(f'{number}{mode.upper()}'),parse_key(f'{number}{mode}'))
        for invalid in ('0d','13m','01d','1 d','2major','12minor'):
            self.assertIsNone(parse_key(invalid))


class PlannerTests(unittest.TestCase):
    def setUp(self):
        self.tracks=[song('a',120),song('b',121),song('c',122),song('d',125),song('e',128)]

    def test_greedy_count_order_and_input_immutability(self):
        req=request(self.tracks);before=copy.deepcopy(req)
        result=generate_plan(req)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(set(result['order']),{'a','b','c'})
        self.assertFalse(result['optimal'])
        self.assertEqual(req,before)
        self.assertEqual(result,generate_plan(req))

    def test_required_tracks_and_fixed_slot(self):
        req=request(self.tracks,required=['e'],fixed={1:'d'},fixedByTrack={'d':1})
        result=generate_plan(req)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['order'][1],'d')
        self.assertIn('e',result['order'])
        self.assertEqual(len(set(result['order'])),3)

    def test_locked_pair_is_one_block(self):
        req=request(self.tracks,blocks=[['c','e'],['a'],['b'],['d']],required=['c','e'])
        result=generate_plan(req)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['order'].index('e'),result['order'].index('c')+1)

    def test_elapsed_anchor_prunes_invalid_prefix_before_branching(self):
        tracks=[song('a',100,duration=200),song('b',120,duration=180),song('c',121,duration=180)]
        req=request(tracks,required=['c'],timeAnchors={'c':(180,1)})
        result=generate_plan(req)
        self.assertEqual(result['status'],'ok')
        step=next(s for s in result['steps'] if s['trackId']=='c')
        self.assertEqual(step['startSeconds'],180)
        self.assertLessEqual(result['stats']['states'],3)

    def test_artist_spacing_is_a_hard_check(self):
        tracks=[song('a',artist='same'),song('b',artist='same'),song('c',artist='other')]
        req=request(tracks,3,artistSpacingSeconds=360)
        result=generate_plan(req)
        self.assertEqual(result['status'],'ok')
        same=[i for i,t in enumerate(result['order']) if t in ('a','b')]
        self.assertEqual(same,[0,2])

    def test_duration_target_and_closer(self):
        req=request(self.tracks,mode='minutes',targetSeconds=540,durationTolerance=0,
                    maxTracks=5,required=['e'],closer='e')
        result=generate_plan(req)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['seconds'],540)
        self.assertEqual(result['order'][-1],'e')

    def test_locked_block_checks_artist_spacing_inside_the_block(self):
        tracks = [song('a', artist='same'), song('b', artist='same'), song('c')]
        req = request(tracks, blocks=[['a', 'b'], ['c']], required=['a', 'b'],
                      artistSpacingSeconds=360)
        self.assertEqual(generate_plan(req)['status'], 'no_solution')
        req['artistSpacingSeconds'] = 180
        result = generate_plan(req)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['order'].index('b'), result['order'].index('a') + 1)

    def test_expired_time_limit_is_not_reported_as_impossible(self):
        req = request(self.tracks)
        with patch('craterelay.planner.time.monotonic', side_effect=[0, 11]):
            result = generate_plan(req)
        self.assertEqual(result['status'], 'search_limit')
        self.assertEqual(result['stats']['states'], 0)

    def test_impossible_is_distinct_from_a_search_limit(self):
        req=request(self.tracks,required=['e'],timeAnchors={'e':(17,0)})
        result=generate_plan(req)
        self.assertEqual(result['status'],'no_solution')
        req['maxStates']=1
        self.assertEqual(generate_plan(req)['status'],'search_limit')

    def test_branch_limit_does_not_claim_a_feasible_problem_is_impossible(self):
        tracks=[song('a',artist='same'),song('b'),song('c',artist='same'),song('d')]
        req=request(tracks,required=['c'],fixed={1:'c'},fixedByTrack={'c':1},
                    artistSpacingSeconds=360,branchLimit=1)
        self.assertEqual(generate_plan(req)['status'],'search_limit')
        req['branchLimit']=100
        self.assertEqual(generate_plan(req)['status'],'ok')

    def test_optimizer_escapes_greedy_trap_without_claiming_global_optimality(self):
        weights={('a','b'):1,('a','c'):2,('b','c'):100,('c','b'):1}
        def edge(left,right,left_shift,options):
            cost=0 if left is None else weights.get((left['id'],right['id']),999)
            return {'cost':cost,'semitones':0,'performanceKey':'C','keyRelation':'example'}
        req=request(self.tracks[:3],fixed={0:'a'},fixedByTrack={'a':0})
        with patch('craterelay.planner.transition_cost',side_effect=edge):
            result=generate_plan(req)
        self.assertEqual(result['order'],['a','c','b'])
        self.assertEqual(result['score'],3)
        self.assertGreater(result['stats']['improvements'],0)
        self.assertFalse(result['optimal'])
        self.assertLess(result['score'],101)



    def test_expensive_locked_opener_is_not_hidden_by_branch_limit(self):
        tempos=[98,91,118,134,137,112,104,93,128,125,136,135]
        tracks=[song(str(i),bpm,duration=90) for i,bpm in enumerate(tempos)]
        req=request(tracks,12,blocks=[['0','1']]+[[str(i)] for i in range(2,12)],
                    required=['0','1','4','11'], fixed={4:'4',11:'11'},
                    fixedByTrack={'4':4,'11':11},timeAnchors={'0':(0,1)},
                    branchLimit=8,scoring={'tempoWeight':3,'keyWeight':0,'genreWeight':2})
        result=generate_plan(req)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['order'][:2],['0','1'])
        self.assertEqual(result['order'][4],'4')
        self.assertEqual(result['order'][11],'11')

    def test_optimizer_can_replace_an_optional_track(self):
        weights={('a','b'):1,('b','c'):5,('b','d'):6,('a','c'):50,('a','d'):2,('d','c'):0}
        def edge(left,right,left_shift,options):
            cost=0 if left is None else weights.get((left['id'],right['id']),999)
            return {'cost':cost,'semitones':0,'performanceKey':'C','keyRelation':'test'}
        req=request(self.tracks[:4],fixed={0:'a'},fixedByTrack={'a':0})
        with patch('craterelay.planner.transition_cost',side_effect=edge):
            result=generate_plan(req)
        self.assertEqual(result['order'],['a','d','c'])
        self.assertEqual(result['score'],2)
        self.assertGreater(result['stats']['improvements'],0)

    def test_small_random_results_always_obey_count_and_fixed_slot(self):
        rng=random.Random(12)
        for _ in range(25):
            tracks=[song(str(i),rng.randint(80,150),rng.choice(['C','Am','G','D'])) for i in range(6)]
            req=request(tracks,4,required=['5'],fixed={2:'4'},fixedByTrack={'4':2})
            result=generate_plan(req)
            self.assertEqual(result['status'],'ok')
            self.assertEqual(len(set(result['order'])),4)
            self.assertEqual(result['order'][2],'4')
            self.assertIn('5',result['order'])

if __name__=='__main__':unittest.main()
