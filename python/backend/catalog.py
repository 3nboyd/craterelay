"""Read-only vendor import, application-owned storage, and new-file exports."""
import hashlib
import json
import math
import os
import sqlite3
import re
from pathlib import Path
from urllib.parse import unquote, urlparse
from defusedxml import ElementTree as ET
from .projects import migrate_workspace, PREFERENCES

SCHEMA_VERSION = 1
MAX_IMPORT_BYTES = 64 * 1024 * 1024


def number(value):
    try:
        v = float(value)
        return v if math.isfinite(v) else None
    except (ValueError, TypeError):
        return None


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
    # the xml contains metadata and file paths, not the audio itself.
    # turn each song element into the same dictionary format the app uses.
    tracks = []
    for song_element in root.findall('Song'):
        original = song_element.get('FilePath', '')
        if not original:
            continue
        path = mapped_path(original, mappings)  # handle an explicitly moved drive

        tags_element = song_element.find('Tags')
        info_element = song_element.find('Infos')
        scan_element = song_element.find('Scan')
        tags = {}
        info = {}
        scan = {}
        if tags_element is not None:
            tags = tags_element.attrib
        if info_element is not None:
            info = info_element.attrib
        if scan_element is not None:
            scan = scan_element.attrib

        # virtualdj's scan bpm field stores seconds per beat, so convert it.
        # use the bpm tag as a fallback, and leave missing values unknown.
        period = number(scan.get('Bpm'))
        bpm = number(tags.get('Bpm'))
        if period and period > 0:
            bpm = 60 / period
        normalized_bpm = None
        if bpm and 0 < bpm < 1000:
            normalized_bpm = round(bpm, 3)

        cues = []
        for point in song_element.findall('Poi'):
            cues.append({
                'type': point.get('Type'),
                'position': number(point.get('Pos')),
                'number': point.get('Num'),
                'name': point.get('Name', ''),
                'color': point.get('Color'),
                'raw': dict(point.attrib),
            })

        warnings = []
        if not bpm:
            warnings.append('Tempo unavailable')
        tracks.append({
            'id': identifier(path),  # stable id based on the source path
            'path': path,
            'originalPath': original,
            'title': tags.get('Title') or Path(path).stem,
            'artist': tags.get('Author', ''),
            'album': tags.get('Album', ''),
            'genre': tags.get('Genre', ''),
            'bpm': normalized_bpm,
            'key': scan.get('Key') or tags.get('Key', ''),
            'duration': number(info.get('SongLength')),
            'rating': number(tags.get('Stars')),
            'playCount': number(info.get('PlayCount')),
            'explicitness': 'unknown',
            'cues': cues,
            'folder': path.rsplit('/', 1)[0],
            'source': 'VirtualDJ',
            'raw': {
                'song': dict(song_element.attrib),
                'tags': tags,
                'infos': info,
                'scan': scan,
            },
            'warnings': warnings,
        })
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
        # this sqlite file belongs to our app. importing never edits the
        # original virtualdj xml or the music files it points to.
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.path)
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.execute('PRAGMA journal_mode=WAL')
        version = self.db.execute('PRAGMA user_version').fetchone()[0]
        if version > SCHEMA_VERSION:
            raise ValueError('This catalog was created by a newer app.')
        # each row has a lookup key plus json holding its metadata.
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS tracks(id TEXT PRIMARY KEY, data TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS collections(id TEXT PRIMARY KEY, data TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, data TEXT NOT NULL);
            PRAGMA user_version=1;
        """)
        self.db.commit()

    def load(self):
        # load saved metadata for the ui and planner; this does not scan audio.
        workspace_row = self.db.execute("SELECT data FROM settings WHERE key='workspace'").fetchone()
        report_row = self.db.execute("SELECT data FROM settings WHERE key='import_report'").fetchone()
        tracks = []
        for row in self.db.execute('SELECT data FROM tracks ORDER BY rowid'):
            track = json.loads(row[0])
            track.pop('energy', None)  # ignore a retired field in older catalogs
            tracks.append(track)
        collections = []
        for row in self.db.execute('SELECT data FROM collections ORDER BY rowid'):
            collections.append(json.loads(row[0]))

        workspace = None
        if workspace_row is not None:
            workspace = migrate_workspace(json.loads(workspace_row[0]))
        report = None
        if report_row is not None:
            report = json.loads(report_row[0])
        return {
            'tracks': tracks,
            'collections': collections,
            'workspace': workspace,
            'report': report,
            'preferences': self.get_preferences(),
            'engine': {'implemented': True, 'version': 'greedy-scan-v1'},
        }

    def import_library(self, filePath, listsPath=None, pathMappings=None):
        file = Path(filePath).resolve()
        mappings = pathMappings or []
        if len(mappings)>20: raise ValueError('Too many path mappings.')
        root = read_xml(file)
        notes = []
        if root.tag == 'VirtualDJ_Database':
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
                    lists.append({'id':identifier('vdj:'+str(f)), 'name':f.stem,'group':str(f.parent.relative_to(folder)).replace('.subfolders',''),'trackIds':list(dict.fromkeys(ids)),'kind':'playlist'})
                if unresolved: notes.append(f'{unresolved} list references did not match database paths. Check the path mapping; no title-based matches were guessed.')
            else: notes.append('No companion lists folder selected. Database tracks and folder groups are available; VirtualDJ MyLists can be added by reimporting with the folder.')
        elif root.tag == 'DJ_PLAYLISTS': tracks,lists=parse_rekordbox(root,mappings)
        else: raise ValueError('Choose a VirtualDJ database.xml or Rekordbox XML export. Serato, Engine and Pioneer binary databases are not supported yet.')
        if not tracks: raise ValueError('No tracks found. The existing library was kept.')
        report={'source':file.name,'format':root.tag,'tracks':len(tracks),'lists':len(lists),'cues':sum(sum(c['type']=='cue' for c in t['cues']) for t in tracks),'unknownBpm':sum(t['bpm'] is None for t in tracks),'unknownKey':sum(not t['key'] for t in tracks),'notes':notes,'pathMappings':mappings,'mediaChecked':False}
        # Replace the application catalog atomically. Never write source files.
        with self.db:
            self.db.execute('DELETE FROM tracks'); self.db.execute('DELETE FROM collections')
            self.db.executemany('INSERT INTO tracks VALUES(?,?)',[(t['id'],json.dumps(t)) for t in tracks])
            self.db.executemany('INSERT INTO collections VALUES(?,?)',[(c['id'],json.dumps(c)) for c in lists])
            self.db.execute("INSERT OR REPLACE INTO settings VALUES('import_report',?)",(json.dumps(report),))
            self.db.execute("DELETE FROM settings WHERE key='workspace'")
        return self.load()

    def validate_workspace(self, workspace):
        workspace=migrate_workspace(workspace)
        if len(json.dumps(workspace))>4*1024*1024: raise ValueError('Project is too large.')
        if not isinstance(workspace.get('name'),str) or not workspace['name'].strip() or len(workspace['name'])>200:
            raise ValueError('Project needs a name of 1–200 characters.')
        brief=workspace.get('brief')
        if not isinstance(brief,dict):raise ValueError('Project is missing its set brief.')
        enums={'mode':['minutes','tracks'],'transition':['Blend','Short blend','Cut','Echo out','Unconstrained'],'explicitPolicy':['Any / unknown allowed','Clean only','Clean + unknown']}
        for key,values in enums.items():
            if brief.get(key) not in values:raise ValueError('Invalid brief setting: '+key)
        for key,low,high in [('target',1,20000),('artistSpacing',0,1440)]:
            value=brief.get(key)
            if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not low<=value<=high:raise ValueError('Invalid brief number: '+key)
        if not isinstance(brief.get('keyLock'),bool):raise ValueError('Invalid key-lock setting.')
        if not isinstance(brief.get('allowSemitoneShift'),bool):raise ValueError('Invalid half-step transition setting.')
        if not isinstance(brief.get('startTime'),str) or not re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d',brief['startTime']):raise ValueError('Invalid set start time.')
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
                for key in ['cost','tempoCost','keyCost','genreCost','startSeconds']:
                    if type(edge.get(key)) not in [int,float] or not math.isfinite(edge[key]) or edge[key]<0:raise ValueError('Invalid transition numbers.')
                value=edge.get('bpmChangePercent')
                if value is not None and (type(value) not in [int,float] or not math.isfinite(value) or value<0):raise ValueError('Invalid BPM gap.')
            anchor=entry.get('anchor')
            if anchor is not None:
                if not isinstance(anchor,dict) or anchor.get('kind') not in ['position','elapsed','clock','progress'] or not isinstance(anchor.get('value'),str):raise ValueError('Invalid anchor.')
                kind,value=anchor['kind'],anchor['value']
                if kind=='position' and number(value)!=i+1:raise ValueError('Position anchor does not match its slot.')
                if kind=='progress' and (number(value) is None or not 0<=number(value)<=100):raise ValueError('Invalid progress anchor.')
                if kind=='elapsed' and not re.fullmatch(r'\d+:[0-5]\d',value):raise ValueError('Invalid elapsed anchor.')
                if kind=='clock' and not re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d',value):raise ValueError('Invalid clock anchor.')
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
        return {**PREFERENCES,**(json.loads(row[0]) if row else {})}

    def save_preferences(self, preferences):
        if not isinstance(preferences,dict) or not isinstance(preferences.get('showArtwork'),bool) or preferences.get('previewStart') not in ['middle','beginning'] or preferences.get('defaultExport') not in ['txt','m3u8','vdjfolder','json']:
            raise ValueError('Invalid application settings.')
        clean={key:preferences[key] for key in PREFERENCES}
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
            for i,e in enumerate(entries,1):
                track=tracks[e['trackId']]
                artist=(clean(track['artist'])+' — ') if track['artist'] else ''
                lines.append(f"{i}. {artist}{clean(track['title'])}")
            return '\n'.join(lines)+'\n'
        if format=='m3u8':
            lines=['#EXTM3U']
            for e in entries:
                t=tracks[e['trackId']]
                clean=lambda v:str(v).replace('\r',' ').replace('\n',' ')
                lines += [f"#EXTINF:{int(t['duration']) if t['duration'] is not None else -1},{clean(t['artist'])} - {clean(t['title'])}",clean(t['path'])]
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
        if format=='json':return json.dumps(workspace,indent=2)+'\n'
        raise ValueError('Unknown export format.')


def write_new_file(path, content):
    """Exclusive creation: never replace an existing vendor file or project."""
    with Path(path).open('x',encoding='utf-8',newline='\n') as f:f.write(content)
