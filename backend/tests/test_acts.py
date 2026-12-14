import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from craterelay.catalog import Catalog
from craterelay.planning_service import generate_for_workspace,make_request
from test_catalog import workspace


class ActTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
        self.catalog=Catalog(self.root/'app.sqlite')
        source=self.root/'library.xml'
        source.write_text('<VirtualDJ_Database>'+''.join(
            f'<Song FilePath="/music/{i}.mp3"><Tags Title="Track {i}" Author="Artist {i}"/>'
            f'<Infos SongLength="180"/><Scan Bpm="{60/(80+i*9)}" Key="{["C","C#","G","D","Am","F#","A#","E"][i]}"/></Song>'
            for i in range(8))+'</VirtualDJ_Database>')
        self.data=self.catalog.import_library(str(source))
        self.ids=[t['id'] for t in self.data['tracks']]
        self.w=workspace(self.ids);self.w['draft']=[]
        self.w['brief'].update(artistSpacing=0,allowSemitoneShift=True)

    def tearDown(self):
        self.catalog.db.close();self.temp.cleanup()

    def draft(self,indices,breaks=()):
        self.w['draft']=[{'trackId':self.ids[i],'locked':False,'transitionLocked':False,
                          **({'breakAfter':True} if i in breaks else {})} for i in indices]

    def test_break_resets_music_shifts_and_artist_spacing(self):
        for track in self.data['tracks'][:2]:
            track['artist']='Same DJ'
            with self.catalog.db:self.catalog.db.execute('UPDATE tracks SET data=? WHERE id=?',(json.dumps(track),track['id']))
        self.w['brief']['artistSpacing']=60
        self.draft([0,1],[0])
        result=generate_for_workspace(self.catalog,self.w,[])
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['order'],self.ids[:2])
        self.assertEqual(result['score'],0)
        self.assertEqual(len(result['acts']),2)
        step=result['steps'][1]
        for field in ('cost','tempoCost','keyCost','shiftCost','semitones'):self.assertEqual(step[field],0)
        self.assertEqual(step['keyRelation'],'opener')
        self.assertEqual(step['startSeconds'],180)
        self.assertTrue(result['entries'][0]['breakAfter'])
        self.w['draft'][0].pop('breakAfter')
        self.assertNotEqual(generate_for_workspace(self.catalog,self.w,self.ids[:2])['status'],'ok')

    def test_membership_closer_and_new_tracks_in_final_unbroken_act(self):
        self.draft([0,1,2,3],[1])
        result=generate_for_workspace(self.catalog,self.w,self.ids[4:7])
        self.assertEqual(result['status'],'ok')
        self.assertEqual(set(result['order'][:2]),set(self.ids[:2]))
        self.assertEqual(result['order'][1],self.ids[1])
        self.assertEqual(set(result['order'][2:]),set(self.ids[2:7]))
        self.assertEqual(len(result['acts']),2)
        self.assertEqual(result['seconds'],7*180)
        saved={**self.w,'draft':result['entries']}
        self.catalog.save_workspace(saved)
        self.assertEqual(self.catalog.load()['workspace'],saved)
        self.assertTrue(json.loads(self.catalog.export_content(saved,'json'))['draft'][1]['breakAfter'])
        text=self.catalog.export_content(saved,'txt')
        self.assertIn('Act 2\n3. ',text)
        self.assertIn('[Act break · stop / echo out]',text)
        m3u=self.catalog.export_content(saved,'m3u8')
        self.assertEqual(m3u.count('# Act break: stop / echo out'),1)
        self.assertEqual(sum(line.startswith('/music/') for line in m3u.splitlines()),7)

    def test_trailing_break_has_no_empty_act_but_new_pool_starts_next_act(self):
        self.draft([0,1],[1])
        old=generate_for_workspace(self.catalog,self.w,[])
        self.assertEqual(len(old['acts']),1)
        self.assertEqual(old['order'][-1],self.ids[1])
        added=generate_for_workspace(self.catalog,self.w,self.ids[2:4])
        self.assertEqual(len(added['acts']),2)
        self.assertEqual(added['order'][:2],self.ids[:2])
        self.assertEqual(set(added['order'][2:]),set(self.ids[2:4]))

    def test_global_anchors_and_estimated_offsets_survive_act_planning(self):
        self.w['brief']['playFraction']=.5
        self.draft([0,1,2,3],[1])
        self.w['draft'][0]['anchor']={'kind':'progress','value':'0'}
        self.w['draft'][2]['anchor']={'kind':'elapsed','value':'03:00'}
        self.w['draft'][2]['locked']=True
        self.w['draft'][3]['anchor']={'kind':'progress','value':'100'}
        result=generate_for_workspace(self.catalog,self.w,[])
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['order'],self.ids[:4])
        self.assertEqual([step['startSeconds'] for step in result['steps']],[0,90,180,270])
        self.assertEqual(result['seconds'],360)
        self.assertEqual(result['fullDurationSeconds'],720)
        self.assertEqual(result['acts'][1]['startSeconds'],180)
        self.assertEqual(result['entries'][2]['anchor'],self.w['draft'][2]['anchor'])

    def test_sections_are_relative_to_each_act(self):
        self.draft([0,1,2,3,4,5],[2])
        for i,section in enumerate(['middle','start','end','end','middle','start']):
            self.w['draft'][i]['section']=section
        self.w['brief']['scoring']={'tempoWeight':0,'keyWeight':0}
        result=generate_for_workspace(self.catalog,self.w,[])
        self.assertEqual(result['status'],'ok')
        self.assertEqual([e['section'] for e in result['entries']],['start','middle','end']*2)
        self.assertEqual(result['score'],0)

    def test_invalid_breaks_and_cross_act_global_anchors_fail_clearly(self):
        self.draft([0,1],[0])
        self.w['draft'][0]['transitionLocked']=True
        with self.assertRaisesRegex(ValueError,'Unlock the transition pair'):
            self.catalog.validate_workspace(self.w)
        self.w['draft'][0]['transitionLocked']=False
        self.w['draft'][0]['breakAfter']='yes'
        with self.assertRaisesRegex(ValueError,'Invalid act break'):
            make_request(self.catalog,self.w,[])
        self.w['draft'][0]['breakAfter']=True
        self.w['draft'][1]['anchor']={'kind':'progress','value':'0'}
        with self.assertRaisesRegex(ValueError,'outside its act'):
            generate_for_workspace(self.catalog,self.w,[])

    def test_output_verification_rejects_cross_act_tracks_and_boundary_costs(self):
        self.draft([0,1],[0])
        valid=generate_for_workspace(self.catalog,self.w,[])
        crossed=copy.deepcopy(valid);crossed['order'].reverse();crossed['steps'].reverse()
        for index,step in enumerate(crossed['steps']):step['startSeconds']=index*180
        with patch('craterelay.planning_service.generate_acts',return_value=crossed):
            with self.assertRaisesRegex(ValueError,'across an act break'):
                generate_for_workspace(self.catalog,self.w,[])
        indexed=copy.deepcopy(valid);indexed['steps'][1]['actIndex']=0
        with patch('craterelay.planning_service.generate_acts',return_value=indexed):
            with self.assertRaisesRegex(ValueError,'inconsistent act index'):
                generate_for_workspace(self.catalog,self.w,[])
        scored=copy.deepcopy(valid);scored['steps'][1]['tempoCost']=1;scored['steps'][1]['cost']=1;scored['score']=1
        with patch('craterelay.planning_service.generate_acts',return_value=scored):
            with self.assertRaisesRegex(ValueError,'musical transition across an act break'):
                generate_for_workspace(self.catalog,self.w,[])

    def test_shared_search_budget_reserves_time_for_later_acts(self):
        from craterelay.planner import generate_plan
        self.draft([0,1,2,3],[1])
        now=[0.0];budgets=[]
        def plan_spending_its_budget(request):
            budgets.append(request['maxSeconds'])
            result=generate_plan(request)
            # Model an optimizer using its complete allocation and a tiny
            # scheduling overrun. The next act must still get a seed search.
            now[0]+=request['maxSeconds']+.001
            return result
        with patch('craterelay.planning_service.time.monotonic',side_effect=lambda:now[0]), \
             patch('craterelay.planning_service.generate_plan',side_effect=plan_spending_its_budget):
            result=generate_for_workspace(self.catalog,self.w,[])
        self.assertEqual(result['status'],'ok')
        self.assertEqual(len(budgets),2)
        self.assertEqual(budgets[0],2.5)
        self.assertGreater(budgets[1],2)
        self.assertEqual([step['actIndex'] for step in result['steps']],[0,0,1,1])

    def test_saved_act_index_is_a_bounded_integer(self):
        self.draft([0,1],[0])
        result=generate_for_workspace(self.catalog,self.w,[])
        saved={**self.w,'draft':result['entries']}
        for bad in (-1,100,True,1.5):
            malformed=copy.deepcopy(saved)
            malformed['draft'][1]['transitionInfo']['actIndex']=bad
            with self.assertRaisesRegex(ValueError,'Invalid act index'):
                self.catalog.validate_workspace(malformed)

    def test_success_envelope_rejects_missing_steps_ids_and_false_totals(self):
        self.draft([0,1],[0])
        self.catalog.save_workspace(self.w)
        valid=generate_for_workspace(self.catalog,self.w,[])
        malformed=[]
        for steps in ([],valid['steps'][:1]):
            value=copy.deepcopy(valid);value['steps']=steps;malformed.append(value)
        value=copy.deepcopy(valid);value['steps'][1]['trackId']=self.ids[0];malformed.append(value)
        value=copy.deepcopy(valid);value['order']=[self.ids[0]];value['steps']=value['steps'][:1];malformed.append(value)
        value=copy.deepcopy(valid);value['order'][1]=self.ids[2];malformed.append(value)
        for field,bad in [('seconds',1),('score',1),('seconds',float('nan')),
                          ('score',float('inf')),('seconds',True)]:
            value=copy.deepcopy(valid);value[field]=bad;malformed.append(value)
        value=copy.deepcopy(valid);value['steps'][0]['cost']=float('nan');malformed.append(value)
        for value in malformed:
            with self.subTest(value=value):
                with patch('craterelay.planning_service.generate_acts',return_value=value):
                    with self.assertRaises(ValueError):
                        generate_for_workspace(self.catalog,self.w,[])
                self.assertEqual(self.catalog.load()['workspace'],self.w)


if __name__=='__main__':unittest.main()
