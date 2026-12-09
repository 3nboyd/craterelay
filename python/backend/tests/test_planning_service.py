import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from backend.catalog import Catalog
from backend.planning_service import generate_for_workspace,make_request
from backend.tests.test_catalog import workspace

class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.catalog=Catalog(Path(self.temp.name)/'app.sqlite')
        file=Path(self.temp.name)/'library.xml'
        file.write_text('<VirtualDJ_Database>'+''.join(f'<Song FilePath="/music/{i}.mp3"><Tags Title="Track {i}" Author="Artist {i}"/><Infos SongLength="180"/><Scan Bpm="0.5" Key="C"/></Song>' for i in range(8))+'</VirtualDJ_Database>')
        self.data=self.catalog.import_library(str(file));self.ids=[t['id'] for t in self.data['tracks']]
        self.w=workspace(self.ids);self.w['draft']=[];self.w['brief'].update(mode='tracks',target=4,artistSpacing=0)
    def tearDown(self):self.catalog.db.close();self.temp.cleanup()
    def test_arrange_all_ignores_old_brief_and_keeps_required_tracks(self):
        self.w['brief'].update(mode='minutes',target=90,artistSpacing=1440,
                               explicitPolicy='Clean only',allowSemitoneShift=True)
        self.w['banned']=[self.ids[0]]
        self.w['draft']=[{'trackId':self.ids[-1],'locked':False,
                         'transitionLocked':False,
                         'anchor':{'kind':'progress','value':'100'}}]
        self.catalog.save_workspace(self.w)
        result=generate_for_workspace(self.catalog,self.w,self.ids[:5],arrange_all=True)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(set(result['order']),set(self.ids[1:5]+[self.ids[-1]]))
        self.assertEqual(result['order'][-1],self.ids[-1])
        self.assertTrue(all(step['semitones']==0 for step in result['steps']))
        self.assertEqual(self.catalog.load()['workspace'],self.w)
    def test_pool_bans_required_and_source_immutability(self):
        self.w['banned']=[self.ids[0]];self.w['mustPlay']=[self.ids[-1]]
        result=generate_for_workspace(self.catalog,self.w,self.ids[:6])
        self.assertEqual(result['status'],'ok');self.assertIn(self.ids[-1],result['order']);self.assertNotIn(self.ids[0],result['order'])
        self.assertEqual(self.catalog.load()['workspace'],None)
    def test_clock_anchor_and_locked_pair(self):
        self.w['draft']=[{'trackId':self.ids[0],'locked':True,'transitionLocked':True}, {'trackId':self.ids[1],'locked':False,'transitionLocked':False,'anchor':{'kind':'clock','value':'21:03'}}]
        result=generate_for_workspace(self.catalog,self.w,self.ids)
        self.assertEqual(result['status'],'ok');self.assertEqual(result['order'][:2],self.ids[:2])
        self.assertEqual(result['entries'][1]['anchor'],self.w['draft'][1]['anchor'])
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
    def test_short_pool_and_clean_only_fail_clearly(self):
        self.w['brief'].update(mode='minutes',target=90)
        with self.assertRaisesRegex(ValueError,'too short'):generate_for_workspace(self.catalog,self.w,self.ids)
        self.w['brief'].update(mode='tracks',target=3,explicitPolicy='Clean only')
        with self.assertRaisesRegex(ValueError,'only 0'):generate_for_workspace(self.catalog,self.w,self.ids)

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
        import json
        track=self.data['tracks'][0];track['duration']=None
        with self.catalog.db:self.catalog.db.execute('UPDATE tracks SET data=? WHERE id=?',(json.dumps(track),track['id']))
        self.w['mustPlay']=[track['id']]
        with self.assertRaisesRegex(ValueError,'duration'):generate_for_workspace(self.catalog,self.w,self.ids)

    def test_malformed_saved_explanations_are_rejected(self):
        self.w['draft']=[{'trackId':self.ids[0],'locked':False,'transitionLocked':False,'semitones':5}]
        with self.assertRaises(ValueError):self.catalog.save_workspace(self.w)

    def test_greedy_dead_end_keeps_the_saved_draft(self):
        import copy
        import json

        first = dict(self.data['tracks'][0])
        first['duration'] = 200
        with self.catalog.db:
            self.catalog.db.execute('UPDATE tracks SET data=? WHERE id=?',
                                    (json.dumps(first), first['id']))
        self.w['brief']['target'] = 3
        self.w['draft'] = [{'trackId': self.ids[2], 'locked': False,
                            'transitionLocked': False,
                            'anchor': {'kind': 'elapsed', 'value': '03:00'}}]
        before = copy.deepcopy(self.w)
        self.catalog.save_workspace(self.w)
        result = generate_for_workspace(self.catalog, self.w, self.ids[:3])
        self.assertEqual(result['status'], 'greedy_dead_end')
        self.assertNotIn('entries', result)
        self.assertEqual(self.catalog.load()['workspace'], before)
        self.assertEqual(self.w, before)
        self.w['draft'][0]['semitones']=0;self.w['plan']={'algorithm':'x','score':'wrong'}
        with self.assertRaises(ValueError):self.catalog.save_workspace(self.w)

if __name__=='__main__':unittest.main()
