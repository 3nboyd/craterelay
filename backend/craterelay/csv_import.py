"""Read a browser-exported CSV without guessing media paths or modifying tags."""
import csv
import io
import re
from pathlib import PureWindowsPath


def _header(value):
    return re.sub(r'[^a-z0-9]', '', value.lower())


def _seconds(value):
    from .catalog import number
    parts = value.strip().split(':')
    if len(parts) == 1:
        result = number(value)
    elif len(parts) in (2, 3):
        parsed = [number(p) for p in parts]
        if any(p is None or p < 0 for p in parsed) or any(p >= 60 for p in parsed[1:]):
            return None
        result = sum(p * 60 ** i for i, p in enumerate(reversed(parsed)))
    else:
        return None
    return result if result is not None and result > 0 else None


def parse_csv(file, mappings):
    from .catalog import MAX_IMPORT_BYTES, identifier, mapped_path, number
    if file.stat().st_size > MAX_IMPORT_BYTES:
        raise ValueError('CSV exceeds the 64 MB import limit.')
    raw = file.read_bytes()
    try:
        text = raw.decode('utf-16' if raw.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig')
    except UnicodeError as error:
        raise ValueError('Save this CSV as UTF-8 or UTF-16 and try again.') from error
    try:
        dialect = csv.Sniffer().sniff(text[:16384], delimiters=',;\t')
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text, newline=''), dialect=dialect)
    if not reader.fieldnames:
        raise ValueError('CSV is empty or missing a header row.')
    headers = {_header(h): h for h in reader.fieldnames}
    aliases = {
        'path': ('filepath', 'path', 'filename', 'location'),
        'title': ('title', 'tracktitle', 'name'), 'artist': ('artist', 'author'),
        'album': ('album',), 'genre': ('genre',), 'bpm': ('bpm', 'tempo'),
        'key': ('key', 'musicalkey', 'tonality'), 'duration': ('length', 'duration', 'songlength', 'totaltime'),
        'remix': ('remix', 'version'),
    }
    columns = {key: next((headers[a] for a in choices if a in headers), None) for key, choices in aliases.items()}
    if not columns['path']:
        raise ValueError('CSV needs a File Path column. In VirtualDJ, show File Path, Length, BPM and Key, then Export browser view → CSV.')
    tracks, seen = [], set()
    skipped = duplicates = 0
    for row in reader:
        if None in row:
            raise ValueError('CSV has extra columns in a row. Check its delimiter and quoted fields.')
        def value(key):
            return (row.get(columns[key]) or '').strip() if columns[key] else ''
        original = value('path')
        if not original:
            skipped += 1
            continue
        path = mapped_path(original, mappings)
        if path in seen:
            duplicates += 1
            continue
        seen.add(path)
        bpm = number(value('bpm').replace(',', '.'))
        bpm = bpm if bpm is not None and 0 < bpm < 1000 else None
        length = _seconds(value('duration'))
        key = value('key')
        title = value('title') or PureWindowsPath(path).stem
        remix = value('remix')
        if remix:
            title += ' (' + remix + ')'
        warnings = []
        if bpm is None: warnings.append('Tempo unavailable')
        if not key: warnings.append('Key unavailable')
        if length is None: warnings.append('Duration unavailable')
        tracks.append({'id': identifier(path), 'path': path, 'originalPath': original,
            'title': title, 'artist': value('artist'), 'album': value('album'), 'genre': value('genre'),
            'bpm': bpm, 'key': key, 'duration': length, 'rating': None, 'playCount': None,
            'explicitness': 'unknown', 'cues': [], 'folder': path.rsplit('/', 1)[0],
            'source': 'CSV', 'raw': {'csv': dict(row)}, 'warnings': warnings})
    notes = ['CSV metadata only; cue points and explicitness are not inferred.']
    if skipped: notes.append(f'{skipped} rows without a file path were skipped.')
    if duplicates: notes.append(f'{duplicates} duplicate file paths were kept only once.')
    return tracks, [{'id': identifier('csv:' + str(file)), 'name': file.stem, 'group': '',
                     'trackIds': [t['id'] for t in tracks], 'kind': 'playlist'}], notes
