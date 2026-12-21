"""All vendor inputs here are generated fixtures, never personal databases."""
import hashlib
from pathlib import Path
import sqlite3
from contextlib import closing
import struct
import tempfile
import unittest
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from craterelay.catalog import Catalog, parse_rekordbox
from craterelay.native_import import discover, ENGINE_KEYS
from craterelay.projects import BRIEF_DEFAULTS,SCORING_DEFAULTS
from defusedxml import ElementTree as ET


def chunk(kind,value):
    payload=value.encode('utf-16-be') if isinstance(value,str) else value
    return kind.encode()+struct.pack('>I',len(payload))+payload


def make_serato(root):
    folder=root/'_Serato_';folder.mkdir(parents=True)
    data=chunk('vrsn','2.0')
    for i in [1,2]:
        data+=chunk('otrk',b''.join(chunk(k,v) for k,v in {'pfil':f'Music/{i}.mp3','tsng':f'Serato {i}','tart':'Fictional artist','tbpm':str(120+i),'tkey':'Am' if i==1 else 'C','tlen':'04:00'}.items()))
    file=folder/'database V2';file.write_bytes(data)
    (folder/'Subcrates').mkdir();(folder/'Subcrates'/'Night%%Warmup.crate').write_bytes(chunk('vrsn','1.0')+chunk('otrk',chunk('ptrk','Music/2.mp3'))+chunk('otrk',chunk('ptrk','Music/1.mp3')))
    return file


def make_engine(root):
    file=root/'Engine Library'/'Database2'/'m.db';file.parent.mkdir(parents=True)
    db=sqlite3.connect(file)
    db.executescript('CREATE TABLE Track(id INTEGER,path TEXT,filename TEXT,title TEXT,artist TEXT,album TEXT,genre TEXT,bpm INTEGER,bpmAnalyzed REAL,key INTEGER,length INTEGER,rating INTEGER);CREATE TABLE Playlist(id INTEGER,title TEXT,parentListId INTEGER);CREATE TABLE PlaylistEntity(id INTEGER,listId INTEGER,trackId INTEGER,nextEntityId INTEGER);')
    db.executemany('INSERT INTO Track VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[(1,'../Music/1.mp3','1.mp3','Engine 1','Fictional artist','','',120,121.5,1,240,80),(2,'../Music/2.mp3','2.mp3','Engine 2','Fictional artist','','',124,None,23,180,60)])
    db.execute('INSERT INTO Playlist VALUES(1,"Warmup",0)')
    # Linked order is deliberately different from row/id order.
    db.executemany('INSERT INTO PlaylistEntity VALUES(?,?,?,?)',[(10,1,1,0),(11,1,2,10)])
    db.commit();db.close();return file


def short(value):
    if not value.isascii():
        data=value.encode('utf-16-le');return b'\x90'+struct.pack('<H',len(data)+4)+b'\0'+data
    data=value.encode('ascii');return bytes([(len(data)+1)*2+1])+data


def make_pdb(root,title="Pioneer demo"):
    from craterelay.vendor.rekordbox_pdb import _TRACK_FIXED
    file=root/'PIONEER'/'rekordbox'/'export.pdb';file.parent.mkdir(parents=True)
    values=[0]*len(_TRACK_FIXED.unpack(bytes(_TRACK_FIXED.size)))
    for index,value in {3:44100,10:1,16:12650,17:1,18:1,19:1,20:7,25:245}.items():values[index]=value
    strings=['']*21;strings[17]=title;strings[19]='demo.mp3';strings[20]='/Music/demo.mp3'
    offset=_TRACK_FIXED.size+42;offsets=[];payload=b''
    for text in strings:
        offsets.append(offset);encoded=short(text);payload+=encoded;offset+=len(encoded)
    trackrow=_TRACK_FIXED.pack(*values)+struct.pack('<21H',*offsets)+payload
    keyrow=struct.pack('<II',1,0)+short('Dm')
    folderrow=struct.pack('<IIIII',0,0,1,3,0)+short('USB set')
    entryrow=struct.pack('<III',0,7,3)
    artist=bytearray(10);struct.pack_into('<HHI',artist,0,0x60,0,1);artist[9]=10
    album=bytearray(22);struct.pack_into('<I',album,8,1);struct.pack_into('<I',album,12,1);album[21]=22
    tables=[(0,trackrow),(1,struct.pack('<I',1)+short('House')),(2,bytes(artist)+short('Fictional artist')),(3,bytes(album)+short('Demo album')),(5,keyrow),(7,folderrow),(8,entryrow)]
    data=bytearray(4096*(len(tables)+1));struct.pack_into('<II',data,4,4096,len(tables))
    for page_index,(kind,row) in enumerate(tables,1):
        struct.pack_into('<IIII',data,28+(page_index-1)*16,kind,0,page_index,page_index)
        page=memoryview(data)[page_index*4096:(page_index+1)*4096]
        page[24]=1;page[27]=0;page[40:40+len(row)]=row
        struct.pack_into('<H',page,4092,1);struct.pack_into('<H',page,4090,0)
    file.write_bytes(data);return file


def workspace(library):
    return {'version':2,'name':'Synthetic saved set','draft':[{'trackId':library['tracks'][0]['id'],'locked':False,'transitionLocked':False}],'selectedIds':[],'mustPlay':[],'banned':[],'brief':{**BRIEF_DEFAULTS,'playFraction':.75,'scoring':SCORING_DEFAULTS}}


class NativeTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name);self.catalog=Catalog(self.root/'app'/'catalog.sqlite')
    def tearDown(self):self.catalog.db.close();self.tmp.cleanup()
    def test_serato_metadata_and_order_without_source_writes(self):
        file=make_serato(self.root/'drive');before={p:p.read_bytes() for p in file.parent.rglob('*') if p.is_file()}
        result=self.catalog.import_library(str(file));self.assertEqual([t['bpm'] for t in result['tracks']],[121,122]);self.assertEqual(result['tracks'][0]['key'],'Am');self.assertEqual(result['tracks'][0]['duration'],240)
        self.assertEqual(result['collections'][0]['trackIds'],[result['tracks'][1]['id'],result['tracks'][0]['id']]);self.assertEqual(result['collections'][0]['group'],'Night')
        self.assertEqual(before,{p:p.read_bytes() for p in before})
    def test_engine_analyzed_tempo_enum_keys_linked_order_and_readonly(self):
        file=make_engine(self.root/'drive');before=hashlib.sha256(file.read_bytes()).hexdigest();before_names=set(file.parent.iterdir())
        result=self.catalog.import_library(str(file));self.assertEqual(result['tracks'][0]['bpm'],121.5);self.assertEqual([t['key'] for t in result['tracks']],['Am','Dm']);self.assertEqual(result['tracks'][1]['duration'],180)
        self.assertEqual(result['collections'][0]['trackIds'],[result['tracks'][1]['id'],result['tracks'][0]['id']]);self.assertEqual(ENGINE_KEYS[0],'C');self.assertEqual(ENGINE_KEYS[19],'Cm')
        self.assertEqual(before,hashlib.sha256(file.read_bytes()).hexdigest());self.assertEqual(before_names,set(file.parent.iterdir()))
    def test_device_sql_metadata_and_playlist(self):
        file=make_pdb(self.root/'drive');before=file.read_bytes();result=self.catalog.import_library(str(file));t=result['tracks'][0]
        self.assertEqual((t['title'],t['bpm'],t['key'],t['duration']),('Pioneer demo',126.5,'Dm',245));self.assertEqual(t['path'],str((self.root/'drive/Music/demo.mp3').resolve()).replace("\\","/"))
        self.assertEqual(result['collections'][0]['trackIds'],[t['id']]);self.assertEqual(file.read_bytes(),before)
        self.assertEqual((t['artist'],t['album'],t['genre']),('Fictional artist','Demo album','House'))
    def test_unicode_pdb_metadata(self):
        file=make_pdb(self.root/'drive',title='Señal 夜');self.assertEqual(self.catalog.import_library(str(file))['tracks'][0]['title'],'Señal 夜')
    def test_native_failures_preserve_active_database_and_set(self):
        good=self.catalog.import_library(str(make_serato(self.root/'drive')));draft=workspace(good);self.catalog.save_workspace(draft)
        bad=self.root/'bad'/'database V2';bad.parent.mkdir();bad.write_bytes(b'otrk\x00\x00\xff\xffbad')
        with self.assertRaises(ValueError):self.catalog.import_library(str(bad))
        self.assertEqual(self.catalog.load()['workspace'],draft)
        engine=make_engine(self.root/'other');Path(str(engine)+'-wal').write_bytes(b'pending')
        with self.assertRaisesRegex(ValueError,'pending journal'):self.catalog.import_library(str(engine))
        self.assertEqual(self.catalog.load()['tracks'],good['tracks'])
    def test_profiles_switch_sets_reimport_and_restart(self):
        file=make_serato(self.root/'drive');first=self.catalog.import_library(str(file));a=first['activeLibraryId'];draft=workspace(first);self.catalog.save_workspace(draft)
        second=self.catalog.import_library(str(make_engine(self.root/'engine')));b=second['activeLibraryId'];self.assertEqual(len(second['libraries']),2)
        self.assertEqual(self.catalog.switch_library(a)['workspace'],draft);self.assertEqual(self.catalog.switch_library(a)['workspace'],draft)
        self.assertEqual(self.catalog.switch_library(b)['tracks'],second['tracks'])
        self.catalog.import_library(str(file));self.assertEqual(len(self.catalog.load()['libraries']),3);self.assertEqual(self.catalog.switch_library(a)['workspace'],draft)
        self.catalog.db.close();self.catalog=Catalog(self.root/'app/catalog.sqlite');self.assertEqual(self.catalog.load()['activeLibraryId'],a)
        with self.assertRaises(ValueError):self.catalog.switch_library('missing')
        self.assertEqual(self.catalog.load()['workspace'],draft)
    def test_failed_profile_switch_is_atomic(self):
        import json
        first=self.catalog.import_library(str(make_serato(self.root/'drive')));a=first['activeLibraryId'];self.catalog.save_workspace(workspace(first))
        second=self.catalog.import_library(str(make_engine(self.root/'engine')));b=second['activeLibraryId']
        row=self.catalog.db.execute('SELECT snapshot FROM library_profiles WHERE id=?',(a,)).fetchone();snapshot=json.loads(row[0]);snapshot['workspace']['draft'][0]['trackId']='missing'
        with self.catalog.db:self.catalog.db.execute('UPDATE library_profiles SET snapshot=? WHERE id=?',(json.dumps(snapshot),a))
        with self.assertRaises(ValueError):self.catalog.switch_library(a)
        after=self.catalog.load();self.assertEqual(after['activeLibraryId'],b);self.assertEqual(after['tracks'],second['tracks'])
    def test_hide_last_library_and_restore_after_restart(self):
        source = make_serato(self.root / 'drive')
        imported = self.catalog.import_library(str(source))
        library_id = imported['activeLibraryId']
        saved = workspace(imported)
        self.catalog.save_workspace(saved)
        snapshot = Path(imported['report']['snapshotPath'])
        original_bytes = source.read_bytes()
        result = self.catalog.set_library_hidden(library_id, True)
        self.assertIsNone(result['activeLibraryId'])
        self.assertEqual(result['tracks'], [])
        self.assertIsNone(result['workspace'])
        self.assertTrue(result['libraries'][0]['hidden'])
        with self.assertRaises(ValueError):
            self.catalog.switch_library(library_id)
        self.catalog.db.close()
        self.catalog = Catalog(self.root / 'app/catalog.sqlite')
        restored = self.catalog.set_library_hidden(library_id, False)
        self.assertEqual(restored['activeLibraryId'], library_id)
        self.assertFalse(restored['libraries'][0]['hidden'])
        self.assertEqual(restored['workspace'], saved)
        self.assertEqual(snapshot.read_bytes(), original_bytes)
        self.assertEqual(source.read_bytes(), original_bytes)
    def test_discovery_only_reports_known_files(self):
        root=self.root/'drive';make_serato(root);make_engine(root);make_pdb(root)
        candidates=discover(root);self.assertEqual({c['format'] for c in candidates},{'Serato','Engine DJ','Rekordbox USB'})
    def test_engine_playlist_uses_database_and_origin_track_identity(self):
        file = make_engine(self.root / 'drive')
        with closing(sqlite3.connect(file)) as db, db:
            db.executescript("""
                ALTER TABLE Track ADD COLUMN originDatabaseUuid TEXT;
                ALTER TABLE Track ADD COLUMN originTrackId INTEGER;
                ALTER TABLE PlaylistEntity ADD COLUMN databaseUuid TEXT;
                CREATE TABLE Information(uuid TEXT);
                INSERT INTO Information VALUES('local');
                UPDATE Track SET originDatabaseUuid='foreign',originTrackId=12 WHERE id=1;
                UPDATE PlaylistEntity SET trackId=12,databaseUuid='foreign' WHERE id=11;
                UPDATE PlaylistEntity SET databaseUuid='local' WHERE id=10;
                INSERT INTO PlaylistEntity VALUES(12,1,2,11,'unrelated');
            """)
        result = self.catalog.import_library(str(file))
        self.assertEqual(result['collections'][0]['trackIds'], [result['tracks'][0]['id']])
        self.assertTrue(any('1 external or missing' in note for note in result['report']['notes']))

    def test_serato_4_location_database_resolves_ordered_crates(self):
        drive = self.root / 'new-drive'
        file = drive / '_Serato_' / 'Library' / 'location.sqlite'
        file.parent.mkdir(parents=True)
        with closing(sqlite3.connect(file)) as db, db:
            db.executescript("""
                CREATE TABLE asset(id, file_name, portable_id, name, artist, album, genre,
                                   bpm, key, length_sec, length_ms, rating, dj_play_count);
                INSERT INTO asset VALUES
                  (1,'First.mp3','Music/First.mp3','First','Fake','','House',124,'Am',240,240500,0.5,3),
                  (2,'Second.mp3','Music/Second.mp3','Second','Fake','','House',125,'Am',240,NULL,0.5,0);
                CREATE TABLE container(id, parent_id, name, type, list_order);
                INSERT INTO container VALUES (1,NULL,'Root',0,0),(2,1,'Warmup',1,0);
                CREATE TABLE space_asset(id, asset_id);
                INSERT INTO space_asset VALUES (21,1),(22,2);
                CREATE TABLE container_asset(id, container_id, space_asset_id, list_order);
                INSERT INTO container_asset VALUES (45,2,21,1),(46,2,22,0);
            """)
        self.assertEqual(discover(drive)[0]['format'], 'Serato 4')
        before = file.read_bytes()
        result = self.catalog.import_library(str(file))
        songs = result['tracks']
        self.assertEqual(songs[0]['path'], (drive.resolve() / 'Music/First.mp3').as_posix())
        self.assertEqual(songs[0]['duration'], 240.5)
        self.assertEqual(songs[0]['playCount'], 3)
        self.assertEqual(result['collections'][0]['trackIds'], [songs[1]['id'], songs[0]['id']])
        self.assertEqual(Path(result['report']['snapshotPath']).read_bytes(), before)
        self.assertEqual(file.read_bytes(), before)

    def test_snapshot_preserves_media_roots_and_survives_disconnection(self):
        drive = self.root / 'drive'
        source = make_serato(drive)
        originals = {item.relative_to(source.parent): item.read_bytes()
                     for item in source.parent.rglob('*') if item.is_file()}
        mounted_root = self.root / 'Music USB'
        result = self.catalog.import_library(
            str(source), sourceLabel='Imported USB', relativeMediaRoot=str(mounted_root),
        )
        snapshot = Path(result['report']['snapshotPath'])
        self.assertEqual(snapshot.parent.name, '_Serato_')
        self.assertEqual(result['libraries'][0]['name'], 'Imported USB')
        self.assertEqual(result['tracks'][0]['path'], (mounted_root / 'Music/1.mp3').as_posix())
        for relative, content in originals.items():
            self.assertEqual((snapshot.parent / relative).read_bytes(), content)
            self.assertEqual((source.parent / relative).read_bytes(), content)
        drive.rename(self.root / 'unmounted')
        other = make_pdb(self.root / 'other')
        self.catalog.import_library(str(other))
        self.catalog.db.close()
        self.catalog = Catalog(self.root / 'app/catalog.sqlite')
        restored = self.catalog.switch_library(result['activeLibraryId'])
        self.assertEqual(restored['tracks'], result['tracks'])
        self.assertEqual(restored['collections'], result['collections'])

    def test_discovers_virtualdj_root_database_and_copies_companion_lists(self):
        drive = self.root / 'drive'
        source = drive / 'database.xml'
        playlist = drive / 'MyLists' / 'Sets.subfolders' / 'Warmup.vdjfolder'
        playlist.parent.mkdir(parents=True)
        source.write_text('<VirtualDJ_Database><Song FilePath="D:/a.mp3"/></VirtualDJ_Database>')
        playlist.write_text('<VirtualFolder><song path="D:/a.mp3"/></VirtualFolder>')
        self.assertEqual(discover(drive)[0]['path'], str(source.resolve()))
        result = self.catalog.import_library(str(source))
        snapshot = Path(result['report']['snapshotPath'])
        self.assertEqual(snapshot.read_bytes(), source.read_bytes())
        self.assertEqual((snapshot.parent / playlist.relative_to(drive)).read_bytes(), playlist.read_bytes())
        warmup = next(c for c in result['collections'] if c['kind'] == 'playlist')
        self.assertEqual((warmup['group'], warmup['trackIds']), ('Sets', [result['tracks'][0]['id']]))

    def test_rekordbox_export_round_trip_is_new_xml(self):
        result=self.catalog.import_library(str(make_serato(self.root/'drive')));draft=workspace(result);draft['name']='A & B set';content=self.catalog.export_content(draft,'rekordbox')
        tracks,lists=parse_rekordbox(ET.fromstring(content),[]);self.assertEqual(tracks[0]['bpm'],121);self.assertEqual(tracks[0]['key'],'Am');self.assertEqual(lists[0]['name'],'A & B set');self.assertEqual(tracks[0]['path'],result['tracks'][0]['path'])
    def test_malformed_pdb_cycle_is_rejected(self):
        file=make_pdb(self.root/'drive');data=bytearray(file.read_bytes());struct.pack_into('<I',data,28+12,99);struct.pack_into('<I',data,4096+12,1);file.write_bytes(data)
        with self.assertRaisesRegex(ValueError,'Cyclic'):self.catalog.import_library(str(file))

    def test_engine_parent_folder_and_named_playlist_are_distinct_records(self):
        file=make_engine(self.root/'drive');db=sqlite3.connect(file)
        db.execute('UPDATE Playlist SET parentListId=2 WHERE id=1')
        db.executemany('INSERT INTO Playlist VALUES(?,?,?)',[(0,'',0),(2,'House',0),(3,'Night',2),(4,'Deep',1)])
        db.commit();db.close()
        before=file.read_bytes();data=self.catalog.import_library(str(file))
        by_name={c['name']:c for c in data['collections']}
        self.assertNotIn('Untitled',by_name)
        self.assertEqual(by_name['House']['kind'],'folder')
        self.assertEqual(by_name['House']['trackIds'],[])
        self.assertEqual(by_name['Warmup']['kind'],'playlist')
        self.assertEqual(by_name['Warmup']['group'],'House')
        self.assertEqual(by_name['Deep']['group'],'House / Warmup')
        self.assertEqual(file.read_bytes(),before)

    def test_pdb_empty_folder_record_is_retained(self):
        file=make_pdb(self.root/'drive');data=bytearray(file.read_bytes())
        # The sixth data page is PlaylistTree: set its is_folder flag.
        struct.pack_into('<I',data,4096*6+40+16,1)
        # Its entry now references an absent track, leaving the folder empty.
        struct.pack_into('<I',data,4096*7+40+4,999)
        file.write_bytes(data);before=file.read_bytes()
        imported=self.catalog.import_library(str(file))
        self.assertEqual(imported['collections'][0]['kind'],'folder')
        self.assertEqual(imported['collections'][0]['name'],'USB set')
        self.assertEqual(imported['collections'][0]['trackIds'],[])
        self.assertEqual(file.read_bytes(),before)

if __name__=='__main__':unittest.main()
