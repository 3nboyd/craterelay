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

    def switch_library(self, libraryId):
        row=self.db.execute('SELECT snapshot FROM library_profiles WHERE id=?',(libraryId,)).fetchone()
        if not row:raise ValueError('That saved database is not available.')
        with self.db:
            self._archive_active()
            # Read after archiving: selecting the active profile must retain its newest set.
            snapshot=json.loads(self.db.execute('SELECT snapshot FROM library_profiles WHERE id=?',(libraryId,)).fetchone()[0])
            self.db.execute('DELETE FROM tracks');self.db.execute('DELETE FROM collections')
            self.db.executemany('INSERT INTO tracks VALUES(?,?)',[(t['id'],json.dumps(t)) for t in snapshot['tracks']])
            self.db.executemany('INSERT INTO collections VALUES(?,?)',[(c['id'],json.dumps(c)) for c in snapshot['collections']])
            for key,name in [('workspace','workspace'),('import_report','report'),('media_paths','media')]:
                self.db.execute('DELETE FROM settings WHERE key=?',(key,))
                if snapshot.get(name) is not None:self.db.execute('INSERT INTO settings VALUES(?,?)',(key,json.dumps(snapshot[name])))
            self.db.execute("INSERT OR REPLACE INTO settings VALUES('active_library',?)",(json.dumps(libraryId),))
            if snapshot.get('workspace') is not None:self.validate_workspace(snapshot['workspace'])
        return self.load()

    def load(self):
        if self.db.execute('SELECT 1 FROM tracks LIMIT 1').fetchone() and not self.db.execute("SELECT 1 FROM settings WHERE key='active_library'").fetchone():
            with self.db:self._archive_active()
        profiles=[{'id':r[0],'name':r[1],'format':r[2],'importedAt':r[3]} for r in self.db.execute('SELECT id,name,format,imported_at FROM library_profiles ORDER BY imported_at DESC')]
        active=self.db.execute("SELECT data FROM settings WHERE key='active_library'").fetchone()
        row = self.db.execute("SELECT data FROM settings WHERE key='workspace'").fetchone()
        report = self.db.execute("SELECT data FROM settings WHERE key='import_report'").fetchone()
        return {'libraries':profiles,'activeLibraryId':json.loads(active[0]) if active else None,'tracks':[{k:v for k,v in json.loads(r[0]).items() if k!='energy'} for r in self.db.execute('SELECT data FROM tracks ORDER BY rowid')], 'collections':[json.loads(r[0]) for r in self.db.execute('SELECT data FROM collections ORDER BY rowid')], 'workspace':migrate_workspace(json.loads(row[0])) if row else None, 'report':json.loads(report[0]) if report else None, 'preferences':self.get_preferences(), 'engine':{'implemented':True,'version':'constrained-local-search-v2'}}

    def import_library(self, filePath, listsPath=None, pathMappings=None):
        file = Path(filePath).resolve()
        mappings = pathMappings or []
        if len(mappings)>20: raise ValueError('Too many path mappings.')
        is_csv = file.suffix.casefold() in ('.csv','.tsv')
        native = 'Serato' if file.name.casefold()=='database v2' else 'Engine DJ' if file.name.casefold()=='m.db' else 'Rekordbox USB' if file.suffix.casefold()=='.pdb' else None
        if file.name.casefold()=='exportlibrary.db':raise ValueError('OneLibrary is encrypted. Choose the neighboring export.pdb or a Rekordbox XML export.')
        root = None if is_csv or native else read_xml(file)
        notes = []
        if native:
            from .native_import import parse_serato,parse_engine,parse_pdb
            tracks,lists,notes={'Serato':parse_serato,'Engine DJ':parse_engine,'Rekordbox USB':parse_pdb}[native](file,mappings)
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
                    for n in list_root.iter():
                        if n.tag.lower()!='song':continue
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
        report={'source':file.name,'format':native or ('CSV' if is_csv else root.tag),'tracks':len(tracks),'lists':len(lists),'cues':sum(sum(c['type']=='cue' for c in t['cues']) for t in tracks),'unknownBpm':sum(t['bpm'] is None for t in tracks),'unknownKey':sum(not t['key'] for t in tracks),'notes':notes,'pathMappings':mappings,'mediaChecked':False}
        # Replace the application catalog atomically. Never write source files.
        with self.db:
            self._archive_active()
            self.db.execute('DELETE FROM tracks'); self.db.execute('DELETE FROM collections')
            self.db.executemany('INSERT INTO tracks VALUES(?,?)',[(t['id'],json.dumps(t)) for t in tracks])
            self.db.executemany('INSERT INTO collections VALUES(?,?)',[(c['id'],json.dumps(c)) for c in lists])
            self.db.execute("INSERT OR REPLACE INTO settings VALUES('import_report',?)",(json.dumps(report),))
            self.db.execute("DELETE FROM settings WHERE key IN ('workspace','media_paths')")
            lid=identifier('library:'+str(file)+':'+report['format']+':'+datetime.now(timezone.utc).isoformat())
            snapshot=self._snapshot()
            self.db.execute('INSERT OR REPLACE INTO library_profiles VALUES(?,?,?,?,?)',(lid,file.name,report['format'],datetime.now(timezone.utc).isoformat(),json.dumps(snapshot)))
            self.db.execute("INSERT OR REPLACE INTO settings VALUES('active_library',?)",(json.dumps(lid),))
        return self.load()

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

    def export_content(self, workspace, format):
        workspace=self.validate_workspace(workspace)
        tracks={t['id']:t for t in self.load()['tracks']}
        entries=workspace.get('draft',[])
        if not entries:raise ValueError('Add tracks to your set before exporting.')
        if format=='txt':
            clean=lambda v:str(v).replace('\r',' ').replace('\n',' ')
            lines=[clean(workspace['name']),'']
            act=1
            for i,e in enumerate(entries,1):
                if i>1 and entries[i-2].get('breakAfter'):
                    act+=1
                    lines.extend(['',f'Act {act}'])
                track=tracks[e['trackId']]
                artist=(clean(track['artist'])+' — ') if track['artist'] else ''
                lines.append(f"{i}. {artist}{clean(track['title'])}")
                if e.get('breakAfter'):lines.append('[Act break · stop / echo out]')
            return '\n'.join(lines)+'\n'
        if format=='m3u8':
            lines=['#EXTM3U']
            for e in entries:
                t=tracks[e['trackId']]
                clean=lambda v:str(v).replace('\r',' ').replace('\n',' ')
                lines += [f"#EXTINF:{int(t['duration']) if t['duration'] is not None else -1},{clean(t['artist'])} - {clean(t['title'])}",clean(t['path'])]
                if e.get('breakAfter'):lines.append('# Act break: stop / echo out')
            return '\n'.join(lines)+'\n'
        if format=='vdjfolder':
            import xml.etree.ElementTree as Writer
            root=Writer.Element('VirtualFolder',{'noDuplicates':'yes'})
            for i,e in enumerate(entries):
                t=tracks[e['trackId']]
                attrs={'path':t['path'],'artist':t['artist'],'title':t['title'],'idx':str(i)}
                if t['bpm']:attrs['bpm']=str(t['bpm'])
                if t['key']:attrs['key']=t['key']
                Writer.SubElement(root,'song',attrs)
            return '<?xml version="1.0" encoding="UTF-8"?>\n'+Writer.tostring(root,encoding='unicode')+'\n'
        if format=='rekordbox':
            import xml.etree.ElementTree as Writer
            from urllib.parse import quote
            root=Writer.Element('DJ_PLAYLISTS',{'Version':'1.0.0'})
            Writer.SubElement(root,'PRODUCT',{'Name':'Crate Relay','Version':'0.8.0','Company':'Crate Relay contributors'})
            collection=Writer.SubElement(root,'COLLECTION',{'Entries':str(len(entries))})
            playlists=Writer.SubElement(root,'PLAYLISTS');folder=Writer.SubElement(playlists,'NODE',{'Type':'0','Name':'ROOT','Count':'1'})
            playlist=Writer.SubElement(folder,'NODE',{'Type':'1','Name':workspace['name'],'KeyType':'0','Entries':str(len(entries))})
            for index,entry in enumerate(entries,1):
                t=tracks[entry['trackId']];path=t['path'].replace('\\','/')
                location='file://localhost'+('' if path.startswith('/') else '/')+quote(path,safe='/:')
                attrs={'TrackID':str(index),'Name':t['title'],'Artist':t['artist'],'Album':t['album'],'Genre':t['genre'],'Location':location}
                if t.get('bpm'):attrs['AverageBpm']=str(t['bpm'])
                if t.get('key'):attrs['Tonality']=t['key']
                if t.get('duration'):attrs['TotalTime']=str(int(t['duration']))
                if entry.get('breakAfter'):attrs['Comments']='Act break: stop / echo out'
                Writer.SubElement(collection,'TRACK',attrs);Writer.SubElement(playlist,'TRACK',{'Key':str(index)})
            return '<?xml version="1.0" encoding="UTF-8"?>\n'+Writer.tostring(root,encoding='unicode')+'\n'
        if format=='json':return json.dumps(workspace,indent=2)+'\n'
        raise ValueError('Unknown export format.')


def write_new_file(path, content):
    """Exclusive creation: never replace an existing vendor file or project."""
    with Path(path).open('x',encoding='utf-8',newline='\n') as f:f.write(content)
