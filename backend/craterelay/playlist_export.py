"""Playlist file encoders using paths from the imported library."""

import csv
import io
import ntpath
import struct


def csv_playlist(rows):
    output = io.StringIO(newline='')
    writer = csv.writer(output)
    writer.writerow(('Position', 'Artist', 'Title', 'BPM', 'Key', 'Duration', 'File Path', 'Act Break After'))
    for position, (entry, track) in enumerate(rows, 1):
        writer.writerow((
            position, track['artist'], track['title'], track['bpm'], track['key'],
            track['duration'], track['path'], 'Yes' if entry.get('breakAfter') else '',
        ))
    return output.getvalue()


def serato_path_key(media_path):
    """Return the volume and path relative to the volume, as stored by Serato."""
    path = media_path.replace('\\', '/')
    if path.startswith('/Volumes/'):
        mount, _, relative = path.removeprefix('/Volumes/').partition('/')
        return '/Volumes/' + mount, relative
    drive, relative = ntpath.splitdrive(path)
    return drive.casefold() or '/', relative.lstrip('/')


def serato_crate(rows):
    """Encode a crate for the _Serato_/Subcrates folder on its media volume."""
    def record(tag, payload):
        return tag + struct.pack('>I', len(payload)) + payload

    def text_record(tag, value):
        return record(tag, value.encode('utf-16-be'))

    parts = [text_record(b'vrsn', '1.0/Serato ScratchLive Crate')]
    paths = [serato_path_key(track['path']) for _, track in rows]
    if len({drive for drive, _ in paths}) > 1:
        raise ValueError('Serato stores crates per drive. Export a list from one media drive or use M3U8.')
    for _, path in paths:
        parts.append(record(b'otrk', text_record(b'ptrk', path)))
    return b''.join(parts)
