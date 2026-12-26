"""Read-only vendor import, application-owned storage, and new-file exports."""
import hashlib
import json
import math
import os
import sqlite3
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urlparse
from defusedxml import ElementTree as ET
from .projects import migrate_workspace, PREFERENCES, SCORING_DEFAULTS, migrate_scoring

SCHEMA_VERSION = 1
MAX_IMPORT_BYTES = 64 * 1024 * 1024


def number(value):
    try:
        v = float(value)
        return v if math.isfinite(v) else None
    except (ValueError, TypeError):
        return None


def validate_planning_preferences(settings):
    fraction=settings.get('playFraction',1)
    if type(fraction) not in [int,float] or not math.isfinite(fraction) or not 0.1<=fraction<=1:
        raise ValueError('Play fraction must be between 10% and 100%.')
    scoring=settings.get('scoring',SCORING_DEFAULTS)
    if not isinstance(scoring,dict) or set(scoring)!=set(SCORING_DEFAULTS):
        raise ValueError('Invalid transition scoring preferences.')
    for value in scoring.values():
        if type(value) not in [int,float] or not math.isfinite(value) or not 0<=value<=3:
            raise ValueError('Transition weights must be between 0 and 3.')


def path_key(path):
    return str(path).replace('\\', '/').rstrip('/')


def mapped_path(path, mappings):
    result = path_key(path)
    for m in mappings:
        source = path_key(m.get('from', ''))
        target = path_key(m.get('to', ''))
        if source and target and (result == source or result.startswith(source + '/')):
            return target + result[len(source):]
    return result


def identifier(path):
    return hashlib.sha256(path.encode('utf-8')).hexdigest()[:24]


def read_xml(path):
    if path.stat().st_size > MAX_IMPORT_BYTES:
        raise ValueError('XML exceeds the 64 MB import limit.')
    return ET.parse(path).getroot()


def parse_virtualdj(root, mappings):
    tracks = []
    for s in root.findall('Song'):
        original = s.get('FilePath', '')
        if not original:
            continue
        path = mapped_path(original, mappings)
        tags = s.find('Tags'); info = s.find('Infos'); scan = s.find('Scan')
        tags = tags.attrib if tags is not None else {}
        info = info.attrib if info is not None else {}
        scan = scan.attrib if scan is not None else {}
        period = number(scan.get('Bpm'))
        tag_bpm = number(tags.get('Bpm'))
        bpm = 60 / period if period and period > 0 else tag_bpm
        cues = [{'type': n.get('Type'), 'position': number(n.get('Pos')), 'number': n.get('Num'), 'name': n.get('Name', ''), 'color': n.get('Color'), 'raw': dict(n.attrib)} for n in s.findall('Poi')]
        tracks.append({'id': identifier(path), 'path': path, 'originalPath': original, 'title': tags.get('Title') or Path(path).stem,
            'artist': tags.get('Author', ''), 'album': tags.get('Album', ''), 'genre': tags.get('Genre', ''),
            'bpm': round(bpm, 3) if bpm and 0 < bpm < 1000 else None, 'key': scan.get('Key') or tags.get('Key', ''),
            'duration': number(info.get('SongLength')), 'rating': number(tags.get('Stars')), 'playCount': number(info.get('PlayCount')),
            'explicitness': 'unknown', 'cues': cues, 'folder': path.rsplit('/', 1)[0], 'source': 'VirtualDJ',
            'raw': {'song': dict(s.attrib), 'tags': tags, 'infos': info, 'scan': scan},
            'warnings': [] if bpm else ['Tempo unavailable']})
    return tracks


def parse_rekordbox(root, mappings):
    tracks = []; refs = {}
    for s in root.findall('./COLLECTION/TRACK'):
        uri = s.get('Location', '')
        parsed = urlparse(uri); original = unquote(parsed.path) if parsed.scheme == 'file' else uri
        if len(original) > 3 and original[0] == '/' and original[2] == ':': original = original[1:]
        path = mapped_path(original, mappings)
        if not path: continue
        tid = identifier(path); refs[s.get('TrackID', '')] = tid
        cues = [{'type': 'loop' if n.get('Type') != '0' else 'cue', 'position': number(n.get('Start')), 'number': n.get('Num'), 'name': n.get('Name', ''), 'raw': dict(n.attrib)} for n in s.findall('POSITION_MARK')]
        tracks.append({'id':tid,'path':path,'originalPath':uri,'title':s.get('Name') or Path(path).stem,'artist':s.get('Artist',''),'album':s.get('Album',''),'genre':s.get('Genre',''),'bpm':number(s.get('AverageBpm')),'key':s.get('Tonality',''),'duration':number(s.get('TotalTime')),'rating':number(s.get('Rating')),'playCount':number(s.get('PlayCount')),'explicitness':'unknown','cues':cues,'folder':path.rsplit('/',1)[0],'source':'Rekordbox','raw':{'track':dict(s.attrib),'tempo':[dict(n.attrib) for n in s.findall('TEMPO')]},'warnings':[]})
    lists = []
    def visit(node, parents):
        name = node.get('Name', 'Untitled')
        if node.get('Type') == '1':
            ids = [refs[n.get('Key','')] for n in node.findall('TRACK') if n.get('Key','') in refs]
            lists.append({'id': identifier('rekordbox:'+'/'.join(parents+[name])), 'name':name,'group':' / '.join(parents),'trackIds':list(dict.fromkeys(ids)),'kind':'playlist'})
        for child in node.findall('NODE'): visit(child, parents + ([name] if name != 'ROOT' else []))
    for node in root.findall('./PLAYLISTS/NODE'): visit(node, [])
    return tracks, lists


class Catalog:
    def __init__(self, path):
        self.path = Path(path); self.path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.path)
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.execute('PRAGMA journal_mode=WAL')
        version = self.db.execute('PRAGMA user_version').fetchone()[0]
        if version > SCHEMA_VERSION: raise ValueError('This catalog was created by a newer app.')
        self.db.executescript('CREATE TABLE IF NOT EXISTS tracks(id TEXT PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS collections(id TEXT PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, data TEXT NOT NULL); PRAGMA user_version=1;')
        self.db.execute('CREATE TABLE IF NOT EXISTS library_profiles(id TEXT PRIMARY KEY, name TEXT NOT NULL, format TEXT NOT NULL, imported_at TEXT NOT NULL, snapshot TEXT NOT NULL)')
        self.db.commit()

    def _snapshot(self):
        report=self.db.execute("SELECT data FROM settings WHERE key='import_report'").fetchone()
        workspace=self.db.execute("SELECT data FROM settings WHERE key='workspace'").fetchone()
        media=self.db.execute("SELECT data FROM settings WHERE key='media_paths'").fetchone()
        return {'tracks':[json.loads(r[0]) for r in self.db.execute('SELECT data FROM tracks ORDER BY rowid')],
                'collections':[json.loads(r[0]) for r in self.db.execute('SELECT data FROM collections ORDER BY rowid')],
                'report':json.loads(report[0]) if report else None,'workspace':json.loads(workspace[0]) if workspace else None,
                'media':json.loads(media[0]) if media else None}

    def _archive_active(self):
        snapshot=self._snapshot()
        if not snapshot['tracks']:return
        current=self.db.execute("SELECT data FROM settings WHERE key='active_library'").fetchone()
        lid=json.loads(current[0]) if current else identifier('legacy:'+str(self.path))
        report=snapshot['report'] or {}
        self.db.execute('INSERT INTO library_profiles VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot',
                        (lid,report.get('source','My library'),report.get('format','Imported'),datetime.now(timezone.utc).isoformat(),json.dumps(snapshot)))
        self.db.execute("INSERT OR REPLACE INTO settings VALUES('active_library',?)",(json.dumps(lid),))

    def _hidden_library_ids(self):
        row = self.db.execute("SELECT data FROM settings WHERE key='hidden_libraries'").fetchone()
        return set(json.loads(row[0])) if row else set()

    def _activate_library(self, library_id):
        # Archive first so reselecting a profile retains its latest set.
        self._archive_active()
        self.db.execute('DELETE FROM tracks')
        self.db.execute('DELETE FROM collections')
        keys = [('workspace', 'workspace'), ('import_report', 'report'), ('media_paths', 'media')]
        for key, _ in keys:
            self.db.execute('DELETE FROM settings WHERE key=?', (key,))
        self.db.execute("DELETE FROM settings WHERE key='active_library'")
        if library_id is not None:
            snapshot=json.loads(self.db.execute('SELECT snapshot FROM library_profiles WHERE id=?',(library_id,)).fetchone()[0])
            self.db.executemany('INSERT INTO tracks VALUES(?,?)',[(t['id'],json.dumps(t)) for t in snapshot['tracks']])
            self.db.executemany('INSERT INTO collections VALUES(?,?)',[(c['id'],json.dumps(c)) for c in snapshot['collections']])
            for key, name in keys:
                if snapshot.get(name) is not None:self.db.execute('INSERT INTO settings VALUES(?,?)',(key,json.dumps(snapshot[name])))
            self.db.execute("INSERT INTO settings VALUES('active_library',?)", (json.dumps(library_id),))
            if snapshot.get('workspace') is not None:self.validate_workspace(snapshot['workspace'])

    def switch_library(self, libraryId):
        row = self.db.execute('SELECT 1 FROM library_profiles WHERE id=?', (libraryId,)).fetchone()
        if not row or libraryId in self._hidden_library_ids():
            raise ValueError('That saved database is not available.')
        with self.db:
            self._activate_library(libraryId)
        return self.load()

    def set_library_hidden(self, library_id, hidden):
        profiles = [row[0] for row in self.db.execute(
            'SELECT id FROM library_profiles ORDER BY imported_at DESC, id'
        )]
        if library_id not in profiles:
            raise ValueError('That saved database is not available.')
        hidden_ids = self._hidden_library_ids()
        active = self.db.execute("SELECT data FROM settings WHERE key='active_library'").fetchone()
        active_id = json.loads(active[0]) if active else None
        with self.db:
            if hidden:
                hidden_ids.add(library_id)
                if active_id == library_id:
                    self._activate_library(next((item for item in profiles if item not in hidden_ids), None))
            else:
                hidden_ids.discard(library_id)
                if active_id is None:
                    self._activate_library(library_id)
            self.db.execute("INSERT OR REPLACE INTO settings VALUES('hidden_libraries',?)", (json.dumps(sorted(hidden_ids)),))
        return self.load()

    def load(self):
        if self.db.execute('SELECT 1 FROM tracks LIMIT 1').fetchone() and not self.db.execute("SELECT 1 FROM settings WHERE key='active_library'").fetchone():
            with self.db:self._archive_active()
        hidden = self._hidden_library_ids()
        profiles=[{'id':r[0],'name':r[1],'format':r[2],'importedAt':r[3],'hidden':r[0] in hidden} for r in self.db.execute('SELECT id,name,format,imported_at FROM library_profiles ORDER BY imported_at DESC')]
        active=self.db.execute("SELECT data FROM settings WHERE key='active_library'").fetchone()
        row = self.db.execute("SELECT data FROM settings WHERE key='workspace'").fetchone()
        report = self.db.execute("SELECT data FROM settings WHERE key='import_report'").fetchone()
        return {'libraries':profiles,'activeLibraryId':json.loads(active[0]) if active else None,'tracks':[{k:v for k,v in json.loads(r[0]).items() if k!='energy'} for r in self.db.execute('SELECT data FROM tracks ORDER BY rowid')], 'collections':[json.loads(r[0]) for r in self.db.execute('SELECT data FROM collections ORDER BY rowid')], 'workspace':migrate_workspace(json.loads(row[0])) if row else None, 'report':json.loads(report[0]) if report else None, 'preferences':self.get_preferences(), 'engine':{'implemented':True,'version':'constrained-local-search-v2'}}

    def import_library(self, filePath, listsPath=None, pathMappings=None, sourceLabel=None, relativeMediaRoot=None):
        source_file = Path(filePath).resolve()
        file = source_file
        mappings = pathMappings or []
        if len(mappings)>20: raise ValueError('Too many path mappings.')
        is_csv = file.suffix.casefold() in ('.csv','.tsv')
        native = {'database v2': 'Serato', 'm.db': 'Engine DJ', 'location.sqlite': 'Serato 4'}.get(file.name.casefold())
        if file.suffix.casefold() == '.pdb':
            native = 'Rekordbox USB'
        if file.name.casefold()=='exportlibrary.db':raise ValueError('OneLibrary is encrypted. Choose the neighboring export.pdb or a Rekordbox XML export.')
        from shutil import rmtree
        from .library_source import copy_source, virtualdj_lists

        if sourceLabel is not None and (not isinstance(sourceLabel, str) or len(sourceLabel) > 100):
            raise ValueError('Library name must be 100 characters or fewer.')
        label = (sourceLabel or '').strip() or file.name
        relative_root = Path(relativeMediaRoot) if relativeMediaRoot else None
        if relative_root is not None and not relative_root.is_absolute():
            raise ValueError('The original media root must be an absolute path.')
        folder = None
        if file.suffix.casefold() == '.xml':
            folder = Path(listsPath).resolve() if listsPath else None
            if folder is None and file.name.casefold() == 'database.xml':
                folder = virtualdj_lists(file)
        imported_at = datetime.now(timezone.utc).isoformat()
        lid = identifier(f'library:{source_file}:{imported_at}')
        destination = self.path.parent / 'Library Sources' / lid
        file, copied_lists = copy_source(source_file, folder, native, destination)
        try:
            tracks, lists, notes, root_tag = self._read_import(
                file, copied_lists, mappings, is_csv, native, source_file, relative_root,
            )
            report={'source':label,'sourcePath':str(source_file),'snapshotPath':str(file),'relativeMediaRoot':relativeMediaRoot,'format':native or ('CSV' if is_csv else root_tag),'tracks':len(tracks),'lists':len(lists),'cues':sum(sum(c['type']=='cue' for c in t['cues']) for t in tracks),'unknownBpm':sum(t['bpm'] is None for t in tracks),'unknownKey':sum(not t['key'] for t in tracks),'notes':notes,'pathMappings':mappings,'mediaChecked':False}
            # Replace the application catalog atomically. Never write source files.
            with self.db:
                self._archive_active()
                self.db.execute('DELETE FROM tracks'); self.db.execute('DELETE FROM collections')
                self.db.executemany('INSERT INTO tracks VALUES(?,?)',[(t['id'],json.dumps(t)) for t in tracks])
                self.db.executemany('INSERT INTO collections VALUES(?,?)',[(c['id'],json.dumps(c)) for c in lists])
                self.db.execute("INSERT OR REPLACE INTO settings VALUES('import_report',?)",(json.dumps(report),))
                self.db.execute("DELETE FROM settings WHERE key IN ('workspace','media_paths')")
                snapshot=self._snapshot()
                self.db.execute('INSERT OR REPLACE INTO library_profiles VALUES(?,?,?,?,?)',(lid,label,report['format'],imported_at,json.dumps(snapshot)))
                self.db.execute("INSERT OR REPLACE INTO settings VALUES('active_library',?)",(json.dumps(lid),))
        except Exception:
            rmtree(destination)
            raise
        return self.load()

    @staticmethod
    def _read_import(file, listsPath, mappings, is_csv, native, source_file, relative_root):
        root = None if is_csv or native else read_xml(file)
        notes = []
        if native == 'Serato 4':
            from .serato_sqlite import parse_location
            tracks, lists, notes = parse_location(file, mappings, source_file, relative_root)
        elif native:
            from .native_import import parse_serato,parse_engine,parse_pdb
            tracks,lists,notes={'Serato':parse_serato,'Engine DJ':parse_engine,'Rekordbox USB':parse_pdb}[native](file,mappings,source_file,relative_root)
        elif is_csv:
            from .csv_import import parse_csv
            tracks, lists, notes = parse_csv(file, mappings)
        elif root.tag == 'VirtualDJ_Database':
            tracks = parse_virtualdj(root, mappings); lists = []
            if listsPath:
                folder = Path(listsPath).resolve()
                index = {t['path']:t['id'] for t in tracks}; unresolved = 0
                list_files = sorted(folder.rglob('*.vdjfolder'))
                if len(list_files)>5000: raise ValueError('Lists folder contains more than 5,000 lists.')
                for f in list_files:
                    if f.name.startswith('._'):continue
                    try: list_root = read_xml(f)
                    except Exception as e:
                        notes.append(f'{f.name}: could not parse ({type(e).__name__}).'); continue
                    ids=[]
                    songs = [node for node in list_root.iter() if node.tag.lower() == 'song']
                    if list_root.get('ordered', '').casefold() == 'yes':
                        indices = [node.get('idx', '') for node in songs]
                        if all(re.fullmatch(r'[0-9]{1,12}', index) for index in indices):
                            songs = [node for _, node in sorted(zip(map(int, indices), songs), key=lambda entry: entry[0])]
                    for n in songs:
                        key=mapped_path(n.get('path') or n.get('FilePath') or '',mappings)
                        if key in index: ids.append(index[key])
                        else: unresolved+=1
                    lists.append({'id':identifier('vdj:'+str(f)), 'name':f.stem,'group':' / '.join(part.removesuffix('.subfolders') for part in f.parent.relative_to(folder).parts if part!='.'),'trackIds':list(dict.fromkeys(ids)),'kind':'playlist'})
                directories=[]
                for directory in folder.rglob('*.subfolders'):
                    if directory.is_dir():directories.append(directory)
                    if len(directories)>5000:raise ValueError('Lists folder contains more than 5,000 list folders.')
                for directory in sorted(directories):
                    parts=directory.relative_to(folder).parts
                    lists.append({'id':identifier('vdj-folder:'+str(directory)),
                                  'name':parts[-1].removesuffix('.subfolders'),
                                  'group':' / '.join(part.removesuffix('.subfolders') for part in parts[:-1]),
                                  'trackIds':[],'kind':'folder'})
                if unresolved: notes.append(f'{unresolved} list references did not match database paths. Check the path mapping; no title-based matches were guessed.')
            else: notes.append('No companion lists folder selected. Database tracks and folder groups are available; VirtualDJ MyLists can be added by reimporting with the folder.')
        elif root.tag == 'DJ_PLAYLISTS': tracks,lists=parse_rekordbox(root,mappings)
        else: raise ValueError('Choose a supported VirtualDJ, Serato, Engine DJ or Rekordbox library.')
        tracks=list({t['id']:t for t in tracks}.values())
        if not tracks: raise ValueError('No tracks found. The existing library was kept.')
        return tracks, lists, notes, root.tag if root is not None else None

    def validate_workspace(self, workspace):
        workspace=migrate_workspace(workspace)
        if len(json.dumps(workspace))>4*1024*1024: raise ValueError('Project is too large.')
        if not isinstance(workspace.get('name'),str) or not workspace['name'].strip() or len(workspace['name'])>200:
            raise ValueError('Project needs a name of 1–200 characters.')
        brief=workspace.get('brief')
        if not isinstance(brief,dict):raise ValueError('Project is missing its set brief.')
        enums={'mode':['all'],'explicitPolicy':['Any / unknown allowed','Clean only','Clean + unknown']}
        for key,values in enums.items():
            if brief.get(key) not in values:raise ValueError('Invalid brief setting: '+key)
        for key,low,high in [('artistSpacing',0,1440)]:
            value=brief.get(key)
            if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not low<=value<=high:raise ValueError('Invalid brief number: '+key)
        validate_planning_preferences(brief)
        if not isinstance(brief.get('keyLock'),bool):raise ValueError('Invalid key-lock setting.')
        if not isinstance(brief.get('allowSemitoneShift'),bool):raise ValueError('Invalid half-step transition setting.')
        if workspace.get('plan') is not None:
            plan=workspace['plan']
            if not isinstance(plan,dict) or not isinstance(plan.get('algorithm'),str):raise ValueError('Invalid plan summary.')
            for key in ['score','seconds']:
                if type(plan.get(key)) not in [float,int] or not math.isfinite(plan[key]) or plan[key]<0:raise ValueError('Invalid plan totals.')
            if not isinstance(plan.get('notes'),list) or any(not isinstance(note,str) for note in plan['notes']):raise ValueError('Invalid plan notes.')
            stats=plan.get('stats')
            if not isinstance(stats,dict) or any(type(stats.get(key)) is not int or stats[key]<0 for key in ['states','edgesScored','backtracks']):raise ValueError('Invalid plan statistics.')
            cuts=plan.get('cutSuggestions',[])
            if not isinstance(cuts,list) or len(cuts)>2 or any(
                not isinstance(cut,dict) or not isinstance(cut.get('trackId'),str)
                or type(cut.get('improvement')) is not int or not 0<cut['improvement']<=100
                for cut in cuts
            ):raise ValueError('Invalid harmonic cut suggestions.')
        known={r[0] for r in self.db.execute('SELECT id FROM tracks')}
        draft=workspace.get('draft',[])
        if not isinstance(draft,list) or len(draft)>20000:raise ValueError('Invalid set entries.')
        for i,entry in enumerate(draft):
            if not isinstance(entry,dict) or not isinstance(entry.get('trackId'),str) or not isinstance(entry.get('locked'),bool) or not isinstance(entry.get('transitionLocked'),bool):raise ValueError('Invalid set entry.')
            if 'semitones' in entry and (type(entry['semitones']) is not int or entry['semitones'] not in [-1,0,1]):raise ValueError('Invalid planned key shift.')
            if 'performanceKey' in entry and (not isinstance(entry['performanceKey'],str) or len(entry['performanceKey'])>32):raise ValueError('Invalid planned key.')
            if 'transitionInfo' in entry:
                edge=entry['transitionInfo']
                if not isinstance(edge,dict) or edge.get('trackId')!=entry['trackId'] or not isinstance(edge.get('keyRelation'),str):raise ValueError('Invalid transition explanation.')
                for key in ['cost','tempoCost','keyCost','startSeconds']:
                    if type(edge.get(key)) not in [int,float] or not math.isfinite(edge[key]) or edge[key]<0:raise ValueError('Invalid transition numbers.')
                if 'actIndex' in edge and (type(edge['actIndex']) is not int or not 0<=edge['actIndex']<=99):raise ValueError('Invalid act index.')
                fit=edge.get('fitScore')
                if fit is not None and (type(fit) is not int or not 0<=fit<=100):raise ValueError('Invalid harmonic fit score.')
                value=edge.get('bpmChangePercent')
                if value is not None and (type(value) not in [int,float] or not math.isfinite(value) or value<0):raise ValueError('Invalid BPM gap.')
            if 'section' in entry and entry['section'] not in ('start','middle','end'):raise ValueError('Invalid section preference.')
            if 'breakAfter' in entry and not isinstance(entry['breakAfter'],bool):raise ValueError('Invalid act break.')
            if entry.get('breakAfter') and entry['transitionLocked']:raise ValueError('Unlock the transition pair before placing an act break after this track.')
            if 'transitionInfo' in entry:
                for key in ('sectionCost','shiftCost'):
                    value=entry['transitionInfo'].get(key,0)
                    if type(value) not in [int,float] or not math.isfinite(value) or value<0:raise ValueError('Invalid transition cost component.')
            anchor=entry.get('anchor')
            if anchor is not None:
                if not isinstance(anchor,dict) or anchor.get('kind') not in ['position','elapsed','progress'] or not isinstance(anchor.get('value'),str):raise ValueError('Invalid anchor.')
                kind,value=anchor['kind'],anchor['value']
                if kind=='position' and number(value)!=i+1:raise ValueError('Position anchor does not match its slot.')
                if kind=='progress' and (number(value) is None or not 0<=number(value)<=100):raise ValueError('Invalid progress anchor.')
                if kind=='elapsed' and not re.fullmatch(r'\d+:[0-5]\d',value):raise ValueError('Invalid elapsed anchor.')
                if 'toleranceSeconds' in anchor:
                    tolerance=anchor['toleranceSeconds']
                    if kind!='elapsed' or type(tolerance) not in [int,float] or not math.isfinite(tolerance) or not 0<=tolerance<=30:raise ValueError('Invalid elapsed anchor tolerance.')
        ids=[entry.get('trackId') for entry in draft]
        if len(set(ids))!=len(ids):raise ValueError('A set cannot contain duplicate tracks.')
        if any(tid not in known for tid in ids):raise ValueError('Project refers to tracks missing from this library. Import its original library first.')
        for key in ['selectedIds','mustPlay','banned']:
            if not isinstance(workspace.get(key,[]),list) or any(tid not in known for tid in workspace.get(key,[])):raise ValueError('Project has invalid track references.')
        return workspace

    def save_workspace(self, workspace):
        workspace=self.validate_workspace(workspace)
        with self.db:self.db.execute("INSERT OR REPLACE INTO settings VALUES('workspace',?)",(json.dumps(workspace),))
        return {'saved':True}

    def get_preferences(self):
        row=self.db.execute("SELECT data FROM settings WHERE key='preferences'").fetchone()
        result={**PREFERENCES,**(json.loads(row[0]) if row else {})}
        result['scoring']=migrate_scoring(result['scoring'])
        return result

    def save_preferences(self, preferences):
        if not isinstance(preferences,dict) or not isinstance(preferences.get('showArtwork'),bool) or preferences.get('previewStart') not in ['middle','beginning'] or preferences.get('defaultExport') not in ['txt','m3u8','vdjfolder','json']:
            raise ValueError('Invalid application settings.')
        preferences={**preferences,'scoring':migrate_scoring(preferences.get('scoring',SCORING_DEFAULTS))}
        for key,allowed in (('keyNotation',('standard','camelot')),
                            ('libraryView',('tiles','rows','double')),
                            ('sideLibraryView',('tiles','rows','double'))):
            if preferences.get(key,PREFERENCES[key]) not in allowed:
                raise ValueError('Invalid application setting: '+key)
        if not isinstance(preferences.get('sideLibraryOpen',False),bool):
            raise ValueError('Invalid side library visibility.')
        validate_planning_preferences(preferences)
        clean={key:preferences.get(key,value) for key,value in PREFERENCES.items()}
        with self.db:self.db.execute("INSERT OR REPLACE INTO settings VALUES('preferences',?)",(json.dumps(clean),))
        return clean

    def media_path(self, trackId):
        row = self.db.execute('SELECT data FROM tracks WHERE id=?', (trackId,)).fetchone()
        if not row:
            raise ValueError('Track is not in the imported library.')
        override = self.db.execute("SELECT data FROM settings WHERE key='media_paths'").fetchone()
        locations = json.loads(override[0]) if override else {}
        track = json.loads(row[0])
        report = self.db.execute("SELECT data FROM settings WHERE key='import_report'").fetchone()
        mappings = json.loads(report[0]).get('pathMappings', []) if report else []
        return {'path': locations.get(trackId, track['path']), 'originalPath': track['originalPath'], 'rootMappings': mappings if trackId not in locations else []}

    def locate_media(self, trackId, filePath):
        self.media_path(trackId)
        row = self.db.execute("SELECT data FROM settings WHERE key='media_paths'").fetchone()
        locations = json.loads(row[0]) if row else {}
        locations[trackId] = filePath
        with self.db:
            self.db.execute("INSERT OR REPLACE INTO settings VALUES('media_paths',?)", (json.dumps(locations),))
        return self.media_path(trackId)

    def export_content(self, workspace, format, collectionId=None, *, metadata=False):
        from .playlist_export import csv_playlist, serato_crate

        library = self.load()
        tracks = {t['id']: t for t in library['tracks']}
        if collectionId is not None:
            collection = next((item for item in library['collections'] if item['id'] == collectionId), None)
            if collection is None:
                raise ValueError('That list is no longer in the active library.')
            if format == 'json':
                raise ValueError('Crate Relay project exports require a set.')
            name = collection['name']
            entries = [{'trackId': tid} for tid in collection['trackIds'] if tid in tracks]
        else:
            workspace = self.validate_workspace(workspace)
            name = workspace['name']
            entries = workspace['draft']
        if not entries:
            raise ValueError('Choose a list with tracks or add tracks to your set before exporting.')

        override = self.db.execute("SELECT data FROM settings WHERE key='media_paths'").fetchone()
        locations = json.loads(override[0]) if override else {}
        rows = [(entry, {**tracks[entry['trackId']], 'path': locations.get(
            entry['trackId'], tracks[entry['trackId']]['path'],
        )}) for entry in entries]
        if format in ('m3u8', 'vdjfolder', 'rekordbox', 'crate'):
            for _, track in rows:
                media_path = track['path']
                if not (media_path.startswith(('/', '\\\\')) or re.match(r'^[A-Za-z]:[/\\]', media_path)):
                    raise ValueError(f"Locate the audio for {track['title']} before exporting its playlist path.")
                if format == 'm3u8' and any(char in media_path for char in '\r\n'):
                    raise ValueError(f"M3U8 cannot represent the line break in the path for {track['title']}.")

        def output(content):
            if not metadata:
                return content
            from base64 import b64encode

            # Protect remembered source volumes across library switches.
            paths = [track['path'] for track in tracks.values()] + list(locations.values())
            reports = [library['report'] or {}]
            reports.extend(json.loads(row[0]) for row in self.db.execute(
                "SELECT json_extract(snapshot, '$.report') FROM library_profiles "
                "WHERE json_type(snapshot, '$.report') = 'object'"
            ))
            for report in reports:
                paths.extend(filter(None, [report.get('sourcePath'), report.get('relativeMediaRoot')]))
                paths.extend(mapping['to'] for mapping in report.get('pathMappings', []) if mapping.get('to'))
            protected_roots = sorted({
                '/' + '/'.join(value.split('/')[1:3])
                for value in paths if value.startswith('/Volumes/') and value.split('/')[2]
            } | {
                value[:2].upper() + '\\'
                for value in paths if os.name == 'nt' and re.match(r'^[A-Za-z]:[/\\]', value)
                and value[:2].casefold() != Path.home().drive.casefold()
            })
            binary = isinstance(content, bytes)
            return {'name': name, 'content': b64encode(content).decode('ascii') if binary else content,
                    'encoding': 'base64' if binary else 'utf8', 'protectedRoots': protected_roots}

        if format=='txt':
            clean=lambda v:str(v).replace('\r',' ').replace('\n',' ')
            lines=[clean(name),'']
            act=1
            for i,(e,track) in enumerate(rows,1):
                if i>1 and entries[i-2].get('breakAfter'):
                    act+=1
                    lines.extend(['',f'Act {act}'])
                artist=(clean(track['artist'])+' — ') if track['artist'] else ''
                lines.append(f"{i}. {artist}{clean(track['title'])}")
                if e.get('breakAfter'):lines.append('[Act break · stop / echo out]')
            return output('\n'.join(lines)+'\n')
        if format=='m3u8':
            lines=['#EXTM3U']
            for e,t in rows:
                clean=lambda v:str(v).replace('\r',' ').replace('\n',' ')
                lines += [f"#EXTINF:{int(t['duration']) if t['duration'] is not None else -1},{clean(t['artist'])} - {clean(t['title'])}",t['path']]
                if e.get('breakAfter'):lines.append('# Act break: stop / echo out')
            return output('\n'.join(lines)+'\n')
        if format=='vdjfolder':
            import xml.etree.ElementTree as Writer
            root=Writer.Element('VirtualFolder',{'noDuplicates':'yes','ordered':'yes','singleDrive':'no'})
            for i,(_,t) in enumerate(rows):
                attrs={'path':t['path'],'artist':t['artist'],'title':t['title'],'idx':str(i)}
                if t['bpm']:attrs['bpm']=str(t['bpm'])
                if t['key']:attrs['key']=t['key']
                Writer.SubElement(root,'song',attrs)
            return output('<?xml version="1.0" encoding="UTF-8"?>\n'+Writer.tostring(root,encoding='unicode')+'\n')
        if format=='rekordbox':
            import xml.etree.ElementTree as Writer
            from urllib.parse import quote
            root=Writer.Element('DJ_PLAYLISTS',{'Version':'1.0.0'})
            Writer.SubElement(root,'PRODUCT',{'Name':'Crate Relay','Version':'0.9.1','Company':'Crate Relay contributors'})
            collection=Writer.SubElement(root,'COLLECTION',{'Entries':str(len(entries))})
            playlists=Writer.SubElement(root,'PLAYLISTS');folder=Writer.SubElement(playlists,'NODE',{'Type':'0','Name':'ROOT','Count':'1'})
            playlist=Writer.SubElement(folder,'NODE',{'Type':'1','Name':name,'KeyType':'0','Entries':str(len(entries))})
            for index,(entry,t) in enumerate(rows,1):
                path=t['path'].replace('\\','/')
                location='file://localhost'+('' if path.startswith('/') else '/')+quote(path,safe='/:')
                attrs={'TrackID':str(index),'Name':t['title'],'Artist':t['artist'],'Album':t['album'],'Genre':t['genre'],'Location':location}
                if t.get('bpm'):attrs['AverageBpm']=str(t['bpm'])
                if t.get('key'):attrs['Tonality']=t['key']
                if t.get('duration'):attrs['TotalTime']=str(int(t['duration']))
                if entry.get('breakAfter'):attrs['Comments']='Act break: stop / echo out'
                Writer.SubElement(collection,'TRACK',attrs);Writer.SubElement(playlist,'TRACK',{'Key':str(index)})
            return output('<?xml version="1.0" encoding="UTF-8"?>\n'+Writer.tostring(root,encoding='unicode')+'\n')
        if format == 'csv':
            return output(csv_playlist(rows))
        if format == 'crate':
            return output(serato_crate(rows))
        if format=='json':return output(json.dumps(workspace,indent=2)+'\n')
        raise ValueError('Unknown export format.')


def write_new_file(path, content):
    """Exclusive creation: never replace an existing vendor file or project."""
    with Path(path).open('x',encoding='utf-8',newline='\n') as f:f.write(content)
