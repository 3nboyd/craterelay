import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from craterelay.catalog import Catalog,write_new_file


XML='''<VirtualDJ_Database Version="2026"><Song FilePath="D:/USB/A &amp; B.mp3"><Tags Title="A &amp; B" Author="Artist"/><Infos SongLength="120"/><Scan Bpm="0.5" Key="Am"/><Poi Pos="1.5" Type="cue" Num="1" Name="Intro"/><Poi Type="automix" Pos="0"/></Song><Song FilePath="D:/USB/Unknown.mp3"><Tags Title="Unknown"/></Song></VirtualDJ_Database>'''

def workspace(ids):return {'version':2,'name':'A set','draft':[{'trackId':ids[0],'locked':False,'transitionLocked':False,'anchor':{'kind':'elapsed','value':'00:30'}}],'selectedIds':ids,'mustPlay':[],'banned':[],'brief':{'mode':'all','artistSpacing':20,'explicitPolicy':'Any / unknown allowed','keyLock':True,'allowSemitoneShift':False,'playFraction':1.0,'scoring':{'tempoWeight':1.0,'keyWeight':1.0}}}


class CatalogTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);self.file=self.root/'database.xml';self.file.write_text(XML);self.catalog=Catalog(self.root/'app.sqlite')
 def tearDown(self):self.catalog.db.close();self.temp.cleanup()
 def load(self):return self.catalog.import_library(str(self.file),pathMappings=[{'from':'D:','to':'/Volumes/SANDISK'}])
 def test_readonly_import_and_fields(self):
  before=hashlib.sha256(self.file.read_bytes()).hexdigest();data=self.load();t=data['tracks'][0]
  self.assertEqual(t['bpm'],120);self.assertEqual(t['key'],'Am');self.assertEqual(t['cues'][0]['position'],1.5)
  self.assertEqual(t['originalPath'],'D:/USB/A & B.mp3');self.assertEqual(t['path'],'/Volumes/SANDISK/USB/A & B.mp3')
  self.assertIsNone(data['tracks'][1]['bpm']);self.assertNotIn('energy',t);self.assertEqual(before,hashlib.sha256(self.file.read_bytes()).hexdigest())
 def test_companion_list_order_and_explicit_mapping(self):
  folder=self.root/'MyLists';folder.mkdir();(folder/'Party.vdjfolder').write_text('<VirtualFolder><song path="/Volumes/SANDISK/USB/Unknown.mp3"/><song path="/Volumes/SANDISK/USB/A &amp; B.mp3"/><song path="/Volumes/SANDISK/USB/Unknown.mp3"/></VirtualFolder>')
  result=self.catalog.import_library(str(self.file),str(folder),[{'from':'D:','to':'/Volumes/SANDISK'}]);ids=result['collections'][0]['trackIds'];self.assertEqual(ids,[result['tracks'][1]['id'],result['tracks'][0]['id']])
 def test_explicit_virtualdj_order_and_protection_after_switch(self):
  folder = self.root / 'MyLists'
  folder.mkdir()
  (folder / 'Party.vdjfolder').write_text(
   '<VirtualFolder ordered="yes"><song path="D:/USB/A &amp; B.mp3" idx="1"/>'
   '<song path="D:/USB/Unknown.mp3" idx="0"/></VirtualFolder>'
  )
  imported = self.load()
  expected = [track['id'] for track in reversed(imported['tracks'])]
  self.assertEqual(imported['collections'][0]['trackIds'], expected)
  other = self.catalog.import_library(self.file)
  result = self.catalog.export_content(
   workspace([track['id'] for track in other['tracks']]), 'csv', metadata=True,
  )
  self.assertIn('/Volumes/SANDISK', result['protectedRoots'])
 def test_bad_import_keeps_library_and_workspace(self):
  data=self.load();w=workspace([t['id'] for t in data['tracks']]);self.catalog.save_workspace(w);self.file.write_text('<Bad/>')
  with self.assertRaises(ValueError):self.load()
  self.assertEqual(len(self.catalog.load()['tracks']),2);self.assertEqual(self.catalog.load()['workspace'],w)
 def test_xxe_is_rejected(self):
  self.file.write_text('<!DOCTYPE x [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><VirtualDJ_Database>&xxe;</VirtualDJ_Database>')
  with self.assertRaises(Exception):self.load()
 def test_project_roundtrip_and_duplicate_rejection(self):
  data=self.load();w=workspace([t['id'] for t in data['tracks']]);self.catalog.save_workspace(w);self.assertEqual(self.catalog.load()['workspace'],w)
  w['draft']*=2
  with self.assertRaises(ValueError):self.catalog.save_workspace(w)
 def test_export_order_escaping_and_no_overwrite(self):
  data=self.load();w=workspace([t['id'] for t in data['tracks']]);m3u=self.catalog.export_content(w,'m3u8');self.assertIn('/Volumes/SANDISK/USB/A & B.mp3',m3u)
  vdj=self.catalog.export_content(w,'vdjfolder');self.assertIn('A &amp; B',vdj)
  target=self.root/'new.m3u8';write_new_file(target,m3u)
  with self.assertRaises(FileExistsError):write_new_file(target,'replace')
  self.assertEqual(target.read_text(),m3u)
 def test_saved_list_export_preserves_order_and_resolved_media_paths(self):
  import base64
  import csv
  import io
  from craterelay.native_import import records, text

  folder = self.root / 'MyLists'
  folder.mkdir()
  (folder / 'Party.vdjfolder').write_text(
   '<VirtualFolder><song path="D:/USB/Unknown.mp3"/><song path="D:/USB/A &amp; B.mp3"/></VirtualFolder>'
  )
  data = self.catalog.import_library(str(self.file), str(folder), [{'from':'D:', 'to':'/Volumes/SANDISK'}])
  collection_id = data['collections'][0]['id']
  first, second = data['tracks']
  self.catalog.locate_media(second['id'], '/Volumes/SANDISK/Relink/Unknown.mp3')
  content = self.catalog.export_content(None, 'csv', collection_id)
  rows = list(csv.DictReader(io.StringIO(content)))
  self.assertEqual([row['Position'] for row in rows], ['1', '2'])
  self.assertEqual([row['File Path'] for row in rows], [
   '/Volumes/SANDISK/Relink/Unknown.mp3', first['path'],
  ])
  crate = self.catalog.export_content(None, 'crate', collection_id, metadata=True)
  self.assertEqual(crate['encoding'], 'base64')
  self.assertEqual(crate['name'], 'Party')
  self.assertIn('/Volumes/SANDISK', crate['protectedRoots'])
  paths = [
   text(value) for tag, payload in records(base64.b64decode(crate['content'])) if tag == b'otrk'
   for key, value in records(payload) if key == b'ptrk'
  ]
  self.assertEqual(paths, ['Relink/Unknown.mp3', 'USB/A & B.mp3'])
  self.catalog.locate_media(second['id'], '/Music/Unknown.mp3')
  with self.assertRaisesRegex(ValueError, 'crates per drive'):
   self.catalog.export_content(None, 'crate', collection_id)
 def test_rekordbox_tracks_cues_and_list(self):
  self.file.write_text('''<DJ_PLAYLISTS><COLLECTION><TRACK TrackID="1" Name="Test" Location="file://localhost/C:/Music/A.mp3" AverageBpm="128"><POSITION_MARK Type="0" Start="3" Num="0"/></TRACK></COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT"><NODE Type="1" Name="Test list"><TRACK Key="1"/></NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>''')
  d=self.load();self.assertEqual(d['tracks'][0]['path'],'C:/Music/A.mp3');self.assertEqual(d['tracks'][0]['cues'][0]['position'],3);self.assertEqual(len(d['collections'][0]['trackIds']),1)
 def test_audio_relink_preserves_vendor_track_path(self):
  data=self.load();track=data['tracks'][0]
  self.assertEqual(self.catalog.media_path(track['id'])['path'],track['path'])
  self.catalog.locate_media(track['id'],'/local/music/example.mp3')
  self.assertEqual(self.catalog.media_path(track['id'])['path'],'/local/music/example.mp3')
  self.assertEqual(self.catalog.load()['tracks'][0]['path'],track['path'])
  with self.assertRaises(ValueError):self.catalog.media_path('unknown-track')
 def test_old_project_migration_preserves_anchors_and_removes_energy(self):
  data=self.load();old=workspace([t['id'] for t in data['tracks']]);old['version']=1;old['curve']=[2,4,7,9,5];old['brief']['minBpm']=60;old['brief']['maxBpm']=180;del old['brief']['allowSemitoneShift']
  self.catalog.save_workspace(old);new=self.catalog.load()['workspace']
  self.assertEqual(new['version'],2);self.assertEqual(new['draft'],old['draft']);self.assertNotIn('curve',new);self.assertNotIn('minBpm',new['brief']);self.assertFalse(new['brief']['allowSemitoneShift'])
 def test_numbered_text_and_half_step_preference(self):
  data=self.load();w=workspace([t['id'] for t in data['tracks']]);w['brief']['allowSemitoneShift']=True;self.catalog.save_workspace(w)
  self.assertTrue(self.catalog.load()['workspace']['brief']['allowSemitoneShift'])
  self.assertEqual(self.catalog.export_content(w,'txt'),'A set\n\n1. Artist — A & B\n')
 def test_app_preferences_roundtrip(self):
  preferences={'showArtwork':False,'previewStart':'beginning','defaultExport':'m3u8','playFraction':0.5,'scoring':{'tempoWeight':2,'keyWeight':0},'keyNotation':'camelot','libraryView':'tiles','sideLibraryView':'double','sideLibraryOpen':True}
  self.catalog.save_preferences(preferences);self.assertEqual(self.catalog.load()['preferences'],preferences)
  with self.assertRaises(ValueError):self.catalog.save_preferences({'showArtwork':'yes'})

 def test_legacy_project_timing_is_independent_of_new_preferences(self):
  from craterelay.projects import migrate_workspace
  data=self.load();ids=[t['id'] for t in data['tracks']]
  for version in [1,2]:
   old=workspace(ids);old['version']=version
   old['brief'].pop('playFraction');old['brief'].pop('scoring')
   migrated=migrate_workspace(old)
   self.assertEqual(migrated['brief']['playFraction'],1)
   self.assertEqual(migrated['brief']['scoring'],{'tempoWeight':1,'keyWeight':1})
   self.assertNotIn('playFraction',old['brief'])
  for version in [1,2]:
   old=workspace(ids);old['version']=version;old['brief']['playFraction']=0.5
   old['brief']['scoring']={'tempoWeight':2,'keyWeight':0}
   self.assertEqual(migrate_workspace(old)['brief'],old['brief'])

 def test_legacy_genre_and_peak_migrate_without_losing_manual_work(self):
  from craterelay.projects import migrate_workspace
  data=self.load();ids=[t['id'] for t in data['tracks']]
  old=workspace(ids);old['draft'][0]['peak']=True
  old['brief']['scoring']['genreWeight']=3
  old['draft'][0]['transitionInfo']={'genreCost':1}
  old['plan']={'algorithm':'legacy'}
  migrated=migrate_workspace(old)
  self.assertEqual(migrated['brief']['scoring'],{'tempoWeight':1,'keyWeight':1})
  self.assertEqual(migrated['mustPlay'],[ids[0]])
  self.assertEqual(migrated['draft'][0]['anchor'],old['draft'][0]['anchor'])
  self.assertNotIn('peak',migrated['draft'][0])
  self.assertNotIn('transitionInfo',migrated['draft'][0])
  self.assertNotIn('plan',migrated)
  old['draft'][0].pop('anchor')
  self.assertIn(ids[0],migrate_workspace(old)['mustPlay'])
  self.assertNotIn('anchor',migrate_workspace(old)['draft'][0])
  prefs={'showArtwork':True,'previewStart':'middle','defaultExport':'txt',
         'scoring':{'tempoWeight':2,'keyWeight':0,'genreWeight':99},'playFraction':.5}
  self.assertEqual(self.catalog.save_preferences(prefs)['scoring'],{'tempoWeight':2,'keyWeight':0})

 def test_legacy_clock_and_duration_progress_migrate_to_elapsed(self):
  from craterelay.projects import migrate_workspace
  data=self.load();ids=[t['id'] for t in data['tracks']]
  for version in (1,2):
   old=workspace(ids);old['version']=version
   old['brief'].update(mode='minutes',target=90,startTime='23:57',transition='Cut')
   old['draft']=[{'trackId':ids[0],'locked':True,'transitionLocked':True,
                  'anchor':{'kind':'clock','value':'00:00'}},
                 {'trackId':ids[1],'locked':False,'transitionLocked':False,
                  'anchor':{'kind':'progress','value':'50'}}]
   old['plan']={'algorithm':'old-style'}
   migrated=migrate_workspace(old)
   self.assertEqual(migrated['draft'][0]['anchor'],{'kind':'elapsed','value':'03:00','toleranceSeconds':30})
   self.assertEqual(migrated['draft'][1]['anchor'],{'kind':'elapsed','value':'45:00','toleranceSeconds':30})
   self.assertTrue(migrated['draft'][0]['locked']);self.assertTrue(migrated['draft'][0]['transitionLocked'])
   self.assertEqual(migrated['brief']['mode'],'all')
   for key in ('target','startTime','transition'):self.assertNotIn(key,migrated['brief'])
   self.assertNotIn('plan',migrated)
   self.assertEqual(migrate_workspace(migrated),migrated)
   self.assertEqual(old['draft'][0]['anchor']['kind'],'clock')

 def test_legacy_count_progress_retains_relative_intent(self):
  from craterelay.projects import migrate_workspace
  data=self.load();old=workspace([t['id'] for t in data['tracks']])
  old['brief'].update(mode='tracks',target=30)
  old['draft'][0]['anchor']={'kind':'progress','value':'50'}
  self.assertEqual(migrate_workspace(old)['draft'],old['draft'])

 def test_old_preferences_receive_library_defaults(self):
  old={'showArtwork':False,'previewStart':'beginning','defaultExport':'txt',
       'playFraction':.5,'scoring':{'tempoWeight':1,'keyWeight':1}}
  with self.catalog.db:self.catalog.db.execute("INSERT OR REPLACE INTO settings VALUES('preferences',?)",(json.dumps(old),))
  loaded=self.catalog.get_preferences()
  self.assertEqual({key:loaded[key] for key in ('keyNotation','libraryView','sideLibraryView','sideLibraryOpen')},
                   {'keyNotation':'standard','libraryView':'double','sideLibraryView':'rows','sideLibraryOpen':False})
  self.assertEqual(self.catalog.save_preferences(old),loaded)

 def test_invalid_library_preferences_do_not_replace_saved_values(self):
  defaults=self.catalog.get_preferences()
  self.catalog.save_preferences(defaults)
  for key,bad in [('keyNotation','openkey'),('keyNotation',None),
                  ('libraryView','grid'),('sideLibraryView','list'),
                  ('sideLibraryOpen',1),('sideLibraryOpen','false')]:
   with self.subTest(key=key,bad=bad):
    with self.assertRaises(ValueError):self.catalog.save_preferences({**defaults,key:bad})
    self.assertEqual(self.catalog.get_preferences(),defaults)

 def test_virtualdj_groups_preserve_nested_folders_without_fake_root(self):
  folder=self.root/'MyLists';folder.mkdir()
  nested=folder/'House.subfolders'/'Late.subfolders';nested.mkdir(parents=True)
  literal=folder/'Archive.subfolders.notes';literal.mkdir()
  content='<VirtualFolder><song path="D:/USB/Unknown.mp3"/></VirtualFolder>'
  for file in [folder/'Root.vdjfolder',nested/'Afterhours.vdjfolder',literal/'Old.vdjfolder']:
   file.write_text(content)
  data=self.catalog.import_library(str(self.file),str(folder))
  groups={c['name']:c['group'] for c in data['collections'] if c['kind']=='playlist'}
  self.assertEqual(groups,{'Root':'','Afterhours':'House / Late','Old':'Archive.subfolders.notes'})

 def test_virtualdj_empty_subfolder_is_preserved_as_folder(self):
  folder=self.root/'MyLists';(folder/'House.subfolders'/'Empty.subfolders').mkdir(parents=True)
  (folder/'House.vdjfolder').write_text('<VirtualFolder><song path="D:/USB/Unknown.mp3"/></VirtualFolder>')
  data=self.catalog.import_library(str(self.file),str(folder))
  self.assertEqual([(c['name'],c['group'],c['trackIds']) for c in data['collections'] if c['kind']=='folder'],
                   [('House','',[]),('Empty','House',[])])


if __name__=='__main__':unittest.main()
