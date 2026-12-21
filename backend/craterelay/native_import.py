"""Read-only DJ adapters. Never open vendor databases with write permissions."""
import math
import os
from pathlib import Path
import sqlite3
import struct
import time

MAX_BYTES = 64*1024*1024
MAX_TRACKS = 100000
ENGINE_KEYS = ['C','Am','G','Em','D','Bm','A','F#m','E','C#m','B','G#m','F#','Ebm','Db','Bbm','Ab','Fm','Eb','Cm','Bb','Gm','F','Dm']


def value_number(value):
    try:
        value=float(value)
        return value if math.isfinite(value) else None
    except (ValueError,TypeError):return None


def track(original, source, mappings, **fields):
    from .catalog import identifier, mapped_path
    path=mapped_path(str(original),mappings)
    bpm=value_number(fields.get('bpm')); duration=value_number(fields.get('duration'))
    return {'id':identifier(path),'path':path,'originalPath':str(original),'title':str(fields.get('title') or Path(path).stem),
            'artist':str(fields.get('artist') or ''),'album':str(fields.get('album') or ''),'genre':str(fields.get('genre') or ''),
            'bpm':bpm if bpm and 0<bpm<1000 else None,'key':str(fields.get('key') or ''),
            'duration':duration if duration and duration>0 else None,'rating':value_number(fields.get('rating')),'playCount':None,
            'explicitness':'unknown','cues':[],'folder':path.rsplit('/',1)[0],'source':source,'raw':{},'warnings':[]}


def read_bytes(file):
    if file.stat().st_size>MAX_BYTES:raise ValueError('Binary library exceeds the 64 MB limit.')
    return file.read_bytes()


def records(data):
    offset=0
    while offset<len(data):
        if len(data)-offset<8:raise ValueError('Truncated Serato record header.')
        kind=data[offset:offset+4]; size=struct.unpack_from('>I',data,offset+4)[0];offset+=8
        if size>len(data)-offset:raise ValueError('Truncated Serato record payload.')
        yield kind,data[offset:offset+size];offset+=size


def text(data):
    return data.decode('utf-16-be').rstrip('\x00')


def serato_root(file):
    for parent in file.parents:
        if parent.parent==Path('/Volumes'):return parent
    if file.parent.parent == Path.home() / 'Music':return Path(file.anchor)
    return file.parent.parent


def serato_path(raw, root):
    raw=raw.replace('\\','/')
    if raw.startswith('/') or (len(raw)>2 and raw[1]==':'):return raw
    return os.path.normpath(str(root/raw))


def parse_serato(file,mappings,source_file=None,relative_root=None):
    from .catalog import identifier, mapped_path
    root=relative_root or serato_root(source_file or file); tracks=[]
    for kind,payload in records(read_bytes(file)):
        if kind!=b'otrk':continue
        row={k.decode('ascii'):text(v) for k,v in records(payload) if k in [b'pfil',b'tsng',b'tart',b'talb',b'tgen',b'tbpm',b'tkey',b'tlen']}
        if not row.get('pfil'):continue
        length=row.get('tlen','')
        if ':' in length:
            try:length=sum(float(part)*60**index for index,part in enumerate(reversed(length.split(':'))))
            except ValueError:length=None
        tracks.append(track(serato_path(row['pfil'],root),'Serato',mappings,title=row.get('tsng'),artist=row.get('tart'),album=row.get('talb'),genre=row.get('tgen'),bpm=row.get('tbpm'),key=row.get('tkey'),duration=length))
        if len(tracks)>MAX_TRACKS:raise ValueError('Library exceeds 100,000 tracks.')
    index={t['path']:t['id'] for t in tracks};lists=[];missing=0
    crates=sorted((file.parent/'Subcrates').glob('*.crate'))
    if len(crates)>5000:raise ValueError('Serato library exceeds 5,000 crates.')
    for crate in crates:
        if crate.name.startswith('._'):continue
        ids=[]
        for kind,payload in records(read_bytes(crate)):
            if kind!=b'otrk':continue
            for key,body in records(payload):
                if key==b'ptrk':
                    path=mapped_path(serato_path(text(body),root),mappings)
                    if path in index:ids.append(index[path])
                    else:missing+=1
        names=crate.stem.split('%%');lists.append({'id':identifier('serato:'+str(crate)),'name':names[-1],'group':' / '.join(names[:-1]),'trackIds':list(dict.fromkeys(ids)),'kind':'playlist'})
    return tracks,lists,([f'{missing} crate references were not in database V2.'] if missing else [])


def check_sqlite_journal(file):
    for suffix in ['-wal','-journal']:
        journal=Path(str(file)+suffix)
        if journal.exists() and journal.stat().st_size:
            raise ValueError('This database has pending journal data. Close the DJ software and use a fully saved library before importing.')


def readonly_sqlite(file):
    if file.stat().st_size>1024*1024*1024:raise ValueError('Database exceeds the 1 GB import limit.')
    check_sqlite_journal(file)
    with file.open('rb') as stream:header=stream.read(16)
    if not header.startswith(b'SQLite format 3'):
        raise ValueError('This database is encrypted or unsupported. For Rekordbox, choose export.pdb or an XML export instead.')
    conn=sqlite3.connect(file.as_uri()+'?mode=ro&immutable=1',uri=True)
    deadline=time.monotonic()+15
    conn.set_progress_handler(lambda: int(time.monotonic()>deadline),10000)
    conn.row_factory=sqlite3.Row
    conn.execute('PRAGMA query_only=ON')
    return conn


def linked_order(rows, id_key='id', next_key='nextEntityId'):
    byid={row[id_key]:row for row in rows}; pointed={r.get(next_key) for r in rows};result=[];seen=set()
    for head in [r[id_key] for r in rows if r[id_key] not in pointed]+list(byid):
        while head in byid and head not in seen:
            seen.add(head);row=byid[head];result.append(row);head=row.get(next_key)
    return result


def parse_engine(file,mappings,source_file=None,relative_root=None):
    from .catalog import identifier
    conn=readonly_sqlite(file)
    try:
        columns={row[1] for row in conn.execute('PRAGMA table_info(Track)')}
        if not {'id','path','title','bpm','key'}<=columns:raise ValueError('Unsupported Engine DJ Track schema.')
        wanted=[c for c in ['id','path','filename','title','artist','album','genre','bpm','bpmAnalyzed','key','length','rating','originDatabaseUuid','originTrackId'] if c in columns]
        rows=conn.execute('SELECT '+','.join('"'+c+'"' for c in wanted)+' FROM Track LIMIT 100001').fetchall()
        if len(rows)>MAX_TRACKS:raise ValueError('Library exceeds 100,000 tracks.')
        library_root=relative_root or (source_file or file).parent.parent; tracks=[];refs={};origin_refs={}
        for record in rows:
            row=dict(record);raw=str(row.get('path') or '')
            if not raw:continue
            if row.get('filename') and (raw.endswith('/') or not Path(raw).suffix):raw=str(Path(raw)/row['filename'])
            original=raw if Path(raw).is_absolute() or (len(raw)>1 and raw[1]==':') else os.path.normpath(str(library_root/raw))
            key=row.get('key'); key=ENGINE_KEYS[key] if isinstance(key,int) and 0<=key<len(ENGINE_KEYS) else key if isinstance(key,str) and not key.isdigit() else ''
            analyzed=value_number(row.get('bpmAnalyzed'))
            bpm=analyzed if analyzed and 0<analyzed<1000 else value_number(row.get('bpm'))
            t=track(original,'Engine DJ',mappings,title=row.get('title'),artist=row.get('artist'),album=row.get('album'),genre=row.get('genre'),bpm=bpm,key=key,duration=row.get('length'),rating=row.get('rating'))
            tracks.append(t);refs[row['id']]=t['id']
            if row.get('originDatabaseUuid') and row.get('originTrackId') is not None:
                origin = row['originDatabaseUuid'], row['originTrackId']
                if origin_refs.setdefault(origin, t['id']) != t['id']:
                    origin_refs[origin] = None
        tables={r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")};lists=[];missing=0
        if {'Playlist','PlaylistEntity'}<=tables:
            playlists={r['id']:dict(r) for r in conn.execute('SELECT id,title,parentListId FROM Playlist LIMIT 5001')}
            if len(playlists)>5000:raise ValueError('Engine library exceeds 5,000 playlists.')
            own_uuid = None
            if 'Information' in tables and any(r[1] == 'uuid' for r in conn.execute('PRAGMA table_info(Information)')):
                info = conn.execute('SELECT uuid FROM Information LIMIT 2').fetchall()
                if len(info) == 1:
                    own_uuid = info[0]['uuid']
            has_uuid = any(r[1] == 'databaseUuid' for r in conn.execute('PRAGMA table_info(PlaylistEntity)'))
            uuid_column = ',databaseUuid' if has_uuid else ''
            members={}
            for r in conn.execute(f'SELECT id,listId,trackId,nextEntityId{uuid_column} FROM PlaylistEntity LIMIT 1000001'):
                members.setdefault(r['listId'],[]).append(dict(r))
            if sum(map(len,members.values()))>1000000:raise ValueError('Too many Engine playlist entries.')
            parents={row['parentListId'] for row in playlists.values()}
            for pid,row in playlists.items():
                if not row['title'] and not members.get(pid) and (row['parentListId'] not in playlists or row['parentListId']==pid):continue
                names=[];parent=row['parentListId'];seen={pid}
                while parent in playlists and parent not in seen:
                    seen.add(parent);names.insert(0,playlists[parent]['title']);parent=playlists[parent]['parentListId']
                ordered=linked_order(members.get(pid,[]));ids=[]
                for member in ordered:
                    track_id = member['trackId']
                    database_uuid = member.get('databaseUuid')
                    if not database_uuid or database_uuid == own_uuid:
                        target_id = refs.get(track_id)
                    else:
                        target_id = origin_refs.get((database_uuid, track_id))
                    if target_id:
                        ids.append(target_id)
                    else:
                        missing += 1
                lists.append({'id':identifier('engine:'+str(file)+':'+str(pid)),'name':row['title'] or 'Untitled','group':' / '.join(n for n in names if n),'trackIds':list(dict.fromkeys(ids)),'kind':'folder' if pid in parents and not members.get(pid) else 'playlist'})
        notes=['Engine cues and waveforms are not imported; the vendor database is read-only.']
        if missing:notes.append(f'{missing} external or missing playlist references were skipped.')
        return tracks,lists,notes
    finally:conn.close()


def parse_pdb(file,mappings,source_file=None,relative_root=None):
    from .catalog import identifier
    from .vendor.rekordbox_pdb import Database
    db=Database.from_bytes(read_bytes(file));root=relative_root or (source_file or file).parent.parent.parent
    artists={r.id:r.name for r in db.artists};albums={r.id:r.name for r in db.albums};genres={r.id:r.name for r in db.genres};keys={r.id:r.name for r in db.keys}
    tracks=[];refs={}
    for r in db.tracks:
        raw=r.file_path
        if not raw:continue
        original=os.path.normpath(str(root/raw.lstrip('/')))
        t=track(original,'Rekordbox USB',mappings,title=r.title,artist=artists.get(r.artist_id),album=albums.get(r.album_id),genre=genres.get(r.genre_id),bpm=r.tempo/100,key=keys.get(r.key_id,''),duration=r.duration,rating=r.rating)
        tracks.append(t);refs[r.id]=t['id']
    if len(tracks)>MAX_TRACKS:raise ValueError('Library exceeds 100,000 tracks.')
    nodes={r.id:r for r in db.playlist_tree};members={};lists=[]
    for r in sorted(db.playlist_entries,key=lambda e:e.entry_index):
        if r.track_id in refs:members.setdefault(r.playlist_id,[]).append(refs[r.track_id])
    for node in sorted(nodes.values(),key=lambda n:n.sort_order):
        names=[];parent=node.parent_id;seen={node.id}
        while parent in nodes and parent not in seen:
            seen.add(parent);names.insert(0,nodes[parent].name);parent=nodes[parent].parent_id
        lists.append({'id':identifier('pdb:'+str(file)+':'+str(node.id)),'name':node.name,'group':' / '.join(names),'trackIds':list(dict.fromkeys(members.get(node.id,[]))),'kind':'folder' if node.is_folder else 'playlist'})
    return tracks,lists,['DeviceSQL metadata and playlists imported. CDJ cue/beatgrid analysis is not imported.']


def discover(folder):
    folder = Path(folder).resolve()
    patterns = {
        'Serato 4': ('_Serato_/Library/location.sqlite', 'Library/location.sqlite', 'location.sqlite'),
        'Serato': ('_Serato_/database V2', 'database V2'),
        'Engine DJ': ('Engine Library/Database2/m.db', 'Database2/m.db', 'm.db'),
        'Rekordbox USB': ('PIONEER/rekordbox/export.pdb', '.PIONEER/rekordbox/export.pdb', 'rekordbox/export.pdb', 'export.pdb'),
        'VirtualDJ': ('database.xml', 'VirtualDJ/database.xml'),
    }
    candidates = []
    for name, relatives in patterns.items():
        matches = [folder / relative for relative in relatives if (folder / relative).is_file()]
        for file in matches:
            label = name if len(matches) == 1 else f'{name} · {file.relative_to(folder)}'
            candidates.append({'name': label, 'path': str(file), 'format': name})
    return candidates
