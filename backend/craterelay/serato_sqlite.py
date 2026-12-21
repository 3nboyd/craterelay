"""Read metadata and saved crate membership from a Serato 4 location library."""
import sqlite3

from .catalog import identifier
from .native_import import MAX_TRACKS, readonly_sqlite, serato_path, serato_root, track


def fetch_bounded(connection, query, limit, entity):
    rows = connection.execute(f'{query} LIMIT {limit + 1}').fetchall()
    if len(rows) > limit:
        raise ValueError(f'Serato library exceeds {limit:,} {entity}.')
    return rows


def crate_group(container, by_id):
    names = []
    seen = {container['id']}
    parent_id = container['parent_id']
    while parent_id in by_id and parent_id not in seen:
        parent = by_id[parent_id]
        if parent['parent_id'] is not None:
            names.append(parent['name'])
        seen.add(parent_id)
        parent_id = parent['parent_id']
    return ' / '.join(reversed(names))


def parse_location(file, mappings, source_file=None, relative_root=None):
    original = source_file or file
    root = relative_root or serato_root(original.parent.parent / 'database V2')
    connection = readonly_sqlite(file)
    try:
        rows = fetch_bounded(connection, '''
            SELECT id, file_name, portable_id, name, artist, album, genre, bpm, key,
                   length_sec, length_ms, rating, dj_play_count
            FROM asset ORDER BY id
        ''', MAX_TRACKS, 'tracks')
        tracks = []
        track_ids = {}
        for row in rows:
            path = row['portable_id']
            if not path:
                continue
            duration = row['length_ms'] / 1000 if row['length_ms'] else row['length_sec']
            entry = track(
                serato_path(path, root), 'Serato 4', mappings,
                title=row['name'] or row['file_name'], artist=row['artist'],
                album=row['album'], genre=row['genre'], bpm=row['bpm'],
                key=row['key'], duration=duration, rating=row['rating'],
            )
            entry['playCount'] = row['dj_play_count']
            track_ids[row['id']] = entry['id']
            tracks.append(entry)

        containers = fetch_bounded(connection, '''
            SELECT id, parent_id, name, type FROM container ORDER BY list_order, id
        ''', 5000, 'crate records')
        by_id = {row['id']: row for row in containers}
        members = fetch_bounded(connection, '''
            SELECT ca.container_id, sa.asset_id
            FROM container_asset ca LEFT JOIN space_asset sa ON sa.id = ca.space_asset_id
            ORDER BY ca.container_id, ca.list_order, ca.id
        ''', 1000000, 'crate memberships')
        refs = {}
        missing = 0
        for member in members:
            target = track_ids.get(member['asset_id'])
            if target:
                refs.setdefault(member['container_id'], []).append(target)
            else:
                missing += 1
        lists = [
            {
                'id': identifier(f'serato-location:{original}:{row["id"]}'),
                'name': row['name'],
                'group': crate_group(row, by_id),
                'trackIds': list(dict.fromkeys(refs.get(row['id'], []))),
                'kind': 'folder' if row['type'] == 0 else 'playlist',
            }
            for row in containers
            if row['parent_id'] is not None or row['type'] != 0
        ]
        notes = ['Saved Serato crate membership imported. Cues and smart crate rules are not imported.']
        if missing:
            notes.append(f'{missing} Serato crate references did not have an available path.')
        return tracks, lists, notes
    except sqlite3.OperationalError as error:
        raise ValueError('Unsupported or unreadable Serato location library.') from error
    finally:
        connection.close()
