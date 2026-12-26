import json
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from craterelay.catalog import Catalog
from craterelay.planning_service import generate_for_workspace,make_request
from test_catalog import workspace

class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.catalog=Catalog(Path(self.temp.name)/'app.sqlite')
        file=Path(self.temp.name)/'library.xml'
        file.write_text('<VirtualDJ_Database>'+''.join(f'<Song FilePath="/music/{i}.mp3"><Tags Title="Track {i}" Author="Artist {i}"/><Infos SongLength="180"/><Scan Bpm="0.5" Key="C"/></Song>' for i in range(8))+'</VirtualDJ_Database>')
        self.data=self.catalog.import_library(str(file));self.ids=[t['id'] for t in self.data['tracks']]
        self.w=workspace(self.ids);self.w['draft']=[];self.w['brief'].update(artistSpacing=0)
    def tearDown(self):self.catalog.db.close();self.temp.cleanup()

    def set_keys(self, *keys):
        with self.catalog.db:
            for track, key in zip(self.data['tracks'], keys):
                self.catalog.db.execute('UPDATE tracks SET data=? WHERE id=?',
                                        (json.dumps({**track, 'key': key}), track['id']))

    def test_harmonic_cut_is_advisory_and_kept_track_is_protected(self):
        self.set_keys('C', 'C', 'F#')
        self.w['draft'] = [{'trackId': self.ids[0], 'locked': True, 'transitionLocked': False}]
        outlier = self.ids[2]
        result = generate_for_workspace(self.catalog, self.w, self.ids[:3])
        self.assertEqual(result['order'], self.ids[:3])
        self.assertEqual([step['fitScore'] for step in result['steps']], [100, 70, 40])
        self.assertEqual(result['cutSuggestions'], [{'trackId': outlier, 'improvement': 60}])
        plan = {key: result[key] for key in ('algorithm', 'score', 'seconds', 'notes', 'stats', 'cutSuggestions')}
        self.catalog.save_workspace({**self.w, 'draft': result['entries'], 'plan': plan})
        reopened = self.catalog.load()['workspace']
        self.assertEqual(reopened['plan']['cutSuggestions'], result['cutSuggestions'])
        self.assertEqual(reopened['draft'][2]['transitionInfo']['fitScore'], 40)

        self.w['mustPlay'] = [outlier]
        result = generate_for_workspace(self.catalog, self.w, self.ids[:2])
        self.assertIn(outlier, result['order'])
        self.assertEqual(result['cutSuggestions'], [])

        self.w['mustPlay'] = []
        self.w['banned'] = [outlier]
        result = generate_for_workspace(self.catalog, self.w, self.ids[:3])
        self.assertNotIn(outlier, result['order'])
        self.assertEqual([step['fitScore'] for step in result['steps']], [100, 100])
        self.assertEqual(result['cutSuggestions'], [])

    def test_harmonic_fit_uses_key_shifts_and_ignores_act_breaks(self):
        self.set_keys('C', 'C#', '')
        self.w['brief']['allowSemitoneShift'] = True
        self.w['draft'] = [
            {'trackId': self.ids[0], 'locked': True, 'transitionLocked': False},
            {'trackId': self.ids[1], 'locked': False, 'transitionLocked': False, 'breakAfter': True},
            {'trackId': self.ids[2], 'locked': False, 'transitionLocked': False},
        ]
        result = generate_for_workspace(self.catalog, self.w, self.ids[:3])
        self.assertEqual([step['fitScore'] for step in result['steps']], [100, 100, None])
        self.assertEqual(result['steps'][1]['semitones'], -1)
        self.assertEqual(result['cutSuggestions'], [])

        self.w['draft'] = []
        result = generate_for_workspace(self.catalog, self.w, self.ids[1:3])
        self.assertEqual([step['fitScore'] for step in result['steps']], [None, None])
        self.assertEqual(result['cutSuggestions'], [])

    def test_cut_is_not_suggested_when_it_would_break_fixed_slots(self):
        self.set_keys('C', 'F#', 'C', 'C')
        self.w['draft'] = [{'trackId': track_id, 'locked': index != 1, 'transitionLocked': False}
                           for index, track_id in enumerate(self.ids[:4])]
        result = generate_for_workspace(self.catalog, self.w, self.ids[:4])
        self.assertEqual(result['order'], self.ids[:4])
        self.assertEqual(result['steps'][1]['fitScore'], 40)
        self.assertEqual(result['cutSuggestions'], [])

    def test_pool_bans_required_and_source_immutability(self):
        self.w['banned']=[self.ids[0]];self.w['mustPlay']=[self.ids[-1]]
        result=generate_for_workspace(self.catalog,self.w,self.ids[:6])
        self.assertEqual(result['status'],'ok');self.assertIn(self.ids[-1],result['order']);self.assertNotIn(self.ids[0],result['order'])
        self.assertEqual(self.catalog.load()['workspace'],None)
    def test_clock_anchor_and_locked_pair(self):
        self.w['brief']['startTime']='21:00'
        self.w['draft']=[{'trackId':self.ids[0],'locked':True,'transitionLocked':True}, {'trackId':self.ids[1],'locked':False,'transitionLocked':False,'anchor':{'kind':'clock','value':'21:03'}}]
        result=generate_for_workspace(self.catalog,self.w,self.ids)
        self.assertEqual(result['status'],'ok');self.assertEqual(result['order'][:2],self.ids[:2])
        self.assertEqual(result['entries'][1]['anchor'],{'kind':'elapsed','value':'03:00','toleranceSeconds':30})
    def test_progress_slot_and_midnight(self):
        self.w['draft']=[{'trackId':self.ids[3],'locked':False,'transitionLocked':False,'anchor':{'kind':'progress','value':'100'}}]
        result=generate_for_workspace(self.catalog,self.w,self.ids)
        self.assertEqual(result['order'][-1],self.ids[3])
        self.w['brief']['startTime']='23:57';self.w['draft'][0]['anchor']={'kind':'clock','value':'00:00'}
        _,req,_=make_request(self.catalog,self.w,self.ids);self.assertEqual(req['timeAnchors'][self.ids[3]][0],180)
    def test_conflicting_flags_do_not_modify_the_old_set(self):
        self.w['mustPlay']=[self.ids[0]];self.w['banned']=[self.ids[0]]
        self.catalog.save_workspace(self.w)
        with self.assertRaises(ValueError):generate_for_workspace(self.catalog,self.w,self.ids)
        self.assertEqual(self.catalog.load()['workspace'],self.w)
    def test_legacy_duration_target_no_longer_rejects_short_pool(self):
        self.w['brief'].update(mode='minutes',target=90)
        result=generate_for_workspace(self.catalog,self.w,self.ids)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(len(result['order']),len(self.ids))
        self.w['brief']['explicitPolicy']='Clean only'
        with self.assertRaisesRegex(ValueError,'No eligible'):generate_for_workspace(self.catalog,self.w,self.ids)

    def test_elapsed_anchor_tolerance_is_not_silently_relaxed(self):
        self.w['draft']=[{'trackId':self.ids[1],'locked':False,'transitionLocked':False,'anchor':{'kind':'elapsed','value':'03:01'}}]
        result=generate_for_workspace(self.catalog,self.w,self.ids)
        self.assertEqual(result['status'],'ok')
        step=next(s for s in result['steps'] if s['trackId']==self.ids[1])
        self.assertLessEqual(abs(step['startSeconds']-181),1)
        self.w['draft'][0]['anchor']['value']='03:03'
        self.assertNotEqual(generate_for_workspace(self.catalog,self.w,self.ids)['status'],'ok')

    def test_duration_progress_closer_and_missing_duration(self):
        self.w['brief'].update(mode='minutes',target=12)
        self.w['draft']=[{'trackId':self.ids[4],'locked':False,'transitionLocked':False,'anchor':{'kind':'progress','value':'100'}}]
        result=generate_for_workspace(self.catalog,self.w,self.ids)
        self.assertEqual(result['status'],'ok');self.assertEqual(result['order'][-1],self.ids[4])
        track=self.data['tracks'][0];track['duration']=None
        with self.catalog.db:self.catalog.db.execute('UPDATE tracks SET data=? WHERE id=?',(json.dumps(track),track['id']))
        self.w['mustPlay']=[track['id']]
        with self.assertRaisesRegex(ValueError,'duration'):generate_for_workspace(self.catalog,self.w,self.ids)

    def test_malformed_saved_explanations_are_rejected(self):
        self.w['draft']=[{'trackId':self.ids[0],'locked':False,'transitionLocked':False,'semitones':5}]
        with self.assertRaises(ValueError):self.catalog.save_workspace(self.w)
        self.w['draft'][0]['semitones']=0;self.w['plan']={'algorithm':'x','score':'wrong'}
        with self.assertRaises(ValueError):self.catalog.save_workspace(self.w)

    def test_arrange_all_timing_section_and_preferences_roundtrip(self):
        self.w['brief'].update(mode='all',target=999,playFraction=0.5,
                              scoring={'tempoWeight':2,'keyWeight':0})
        self.w['draft']=[{'trackId':self.ids[2],'locked':False,'transitionLocked':False,
                          'section':'end','anchor':{'kind':'position','value':'1'}}]
        self.w['banned']=[self.ids[1]]
        result=generate_for_workspace(self.catalog,self.w,self.ids[:5])
        self.assertEqual(result['status'],'ok')
        self.assertEqual(len(result['order']),4)
        self.assertEqual(result['seconds'],360)
        self.assertEqual(result['fullDurationSeconds'],720)
        self.assertEqual(result['entries'][0]['section'],'end')
        self.assertGreater(result['entries'][0]['transitionInfo']['sectionCost'],0)
        self.assertEqual(result['order'][0],self.ids[2])
        self.assertEqual(result['steps'][1]['startSeconds'],90)
        checked={**self.w,'draft':result['entries']}
        self.catalog.save_workspace(checked)
        self.assertEqual(self.catalog.load()['workspace'],self.catalog.validate_workspace(checked))

    def test_invalid_weights_and_fractions_are_rejected(self):
        for settings in [{'playFraction':0},{'playFraction':True},
                         {'scoring':{'tempoWeight':float('nan'),'keyWeight':1}},
                         {'scoring':{'tempoWeight':-1,'keyWeight':1}},
                         {'scoring':{'tempoWeight':1}}]:
            with self.subTest(settings=settings):
                w={**self.w,'brief':{**self.w['brief'],**settings}}
                with self.assertRaises(ValueError):make_request(self.catalog,w,self.ids)

    def test_timed_anchor_uses_mix_estimate(self):
        self.w['brief']['playFraction']=0.5
        self.w['draft']=[{'trackId':self.ids[1],'locked':False,'transitionLocked':False,
                          'anchor':{'kind':'elapsed','value':'01:30'}}]
        result=generate_for_workspace(self.catalog,self.w,self.ids)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['order'][1],self.ids[1])

    def test_all_mode_ignores_obsolete_target(self):
        self.w['brief']['mode']='all'
        # A target value from a previously saved duration brief is ignored.
        self.w['brief']['target']=120
        result=generate_for_workspace(self.catalog,self.w,self.ids)
        self.assertEqual(len(result['order']),len(self.ids))

    def test_all_mode_rejects_over_100_instead_of_truncating(self):
        file=Path(self.temp.name)/'large.xml'
        file.write_text('<VirtualDJ_Database>'+''.join(
            f'<Song FilePath="/music/large{i}.mp3"><Infos SongLength="180"/></Song>'
            for i in range(101))+'</VirtualDJ_Database>')
        data=self.catalog.import_library(str(file))
        ids=[t['id'] for t in data['tracks']]
        w=workspace(ids);w['draft']=[];w['brief'].update(mode='all',artistSpacing=0)
        with self.assertRaisesRegex(ValueError,'up to 100'):
            generate_for_workspace(self.catalog,w,ids)

    def test_multiple_section_preferences_arrange_flexible_thirds(self):
        self.w['brief'].update(mode='all',playFraction=1)
        self.w['draft']=[{'trackId':self.ids[i],'locked':False,'transitionLocked':False,
                         'section':section} for i,section in
                         [(0,'end'),(1,'middle'),(2,'start'),(3,'end'),(4,'start'),(5,'middle')]]
        result=generate_for_workspace(self.catalog,self.w,[])
        self.assertEqual(result['status'],'ok')
        self.assertEqual(len(result['order']),6)
        self.assertEqual({e['section'] for e in result['entries'][:2]},{'start'})
        self.assertEqual({e['section'] for e in result['entries'][2:4]},{'middle'})
        self.assertEqual({e['section'] for e in result['entries'][4:]},{'end'})
        self.assertEqual(sum(step['sectionCost'] for step in result['steps']),0)
        for step in result['steps']:
            self.assertNotIn('genreCost',step)
            self.assertAlmostEqual(step['cost'],sum(step[k] for k in
                                   ('tempoCost','keyCost','shiftCost','sectionCost')),places=3)

    def test_section_timing_uses_estimated_minutes_and_locks_win(self):
        self.w['brief'].update(mode='minutes',target=6,playFraction=.5)
        self.w['draft']=[{'trackId':self.ids[0],'locked':True,'transitionLocked':False,'section':'end'},
                         {'trackId':self.ids[1],'locked':False,'transitionLocked':False,'section':'start'}]
        result=generate_for_workspace(self.catalog,self.w,self.ids[:4])
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['order'][0],self.ids[0])
        self.assertGreater(result['steps'][0]['sectionCost'],0)
        self.assertEqual(result['seconds'],360)
        self.assertEqual(result['entries'][0]['section'],'end')

    def test_migrated_midnight_anchor_retains_30_second_tolerance(self):
        self.w['brief'].update(startTime='23:57',playFraction=5/6)
        self.w['draft']=[{'trackId':self.ids[0],'locked':True,'transitionLocked':True},
                         {'trackId':self.ids[1],'locked':False,'transitionLocked':False,
                          'anchor':{'kind':'clock','value':'00:00'}}]
        result=generate_for_workspace(self.catalog,self.w,self.ids[:3])
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['steps'][1]['startSeconds'],150)
        self.assertEqual(result['entries'][1]['anchor']['toleranceSeconds'],30)
        saved={**self.w,'draft':result['entries']}
        self.catalog.save_workspace(saved)
        reopened=self.catalog.load()['workspace']
        self.assertNotIn('startTime',reopened['brief'])
        self.assertEqual(reopened['draft'][1]['anchor'],result['entries'][1]['anchor'])
        self.assertEqual(make_request(self.catalog,reopened,self.ids[:3])[1]['timeAnchors'][self.ids[1]],(180,30))
        self.w['brief']['playFraction']=149/180
        self.assertNotEqual(generate_for_workspace(self.catalog,self.w,self.ids[:3])['status'],'ok')

    def test_invalid_elapsed_tolerance_rejected_and_missing_clock_base_rejected(self):
        for tolerance in (-1,31,True,float('nan')):
            self.w['draft']=[{'trackId':self.ids[0],'locked':False,'transitionLocked':False,
                              'anchor':{'kind':'elapsed','value':'00:00','toleranceSeconds':tolerance}}]
            with self.assertRaises(ValueError):make_request(self.catalog,self.w,self.ids)
        self.w['draft'][0]['anchor']={'kind':'clock','value':'21:00'}
        with self.assertRaisesRegex(ValueError,'saved set start'):make_request(self.catalog,self.w,self.ids)

if __name__=='__main__':unittest.main()
