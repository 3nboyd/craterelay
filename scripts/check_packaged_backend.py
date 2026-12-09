"""check the bundled service using a temporary three-song library."""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
executable = root / 'build/python/crate-relay-core' / (
    'crate-relay-core.exe' if sys.platform == 'win32' else 'crate-relay-core'
)


def run_service(database, requests):
    completed = subprocess.run(
        [str(executable), str(database)],
        input=''.join(json.dumps(request) + '\n' for request in requests),
        capture_output=True, text=True, timeout=60, check=True,
    )
    replies = [json.loads(line) for line in completed.stdout.splitlines()]
    if len(replies) != len(requests):
        raise RuntimeError(f'Unexpected service output: {completed.stdout}')
    for reply in replies:
        if 'error' in reply:
            raise RuntimeError(reply['error'])
    return [reply['result'] for reply in replies]


with tempfile.TemporaryDirectory() as temporary:
    folder = Path(temporary)
    library = folder / 'library.xml'
    library.write_text('''<VirtualDJ_Database Version="2026">
<Song FilePath="C:/Demo/one.mp3"><Tags Title="One" Author="A" Bpm="120"/><Infos SongLength="180"/><Scan Key="G"/></Song>
<Song FilePath="C:/Demo/two.mp3"><Tags Title="Two" Author="B" Bpm="122"/><Infos SongLength="180"/><Scan Key="G"/></Song>
<Song FilePath="C:/Demo/three.mp3"><Tags Title="Three" Author="C" Bpm="124"/><Infos SongLength="180"/><Scan Key="D"/></Song>
</VirtualDJ_Database>''', encoding='utf-8')
    database = folder / 'catalog.sqlite'
    imported, = run_service(database, [
        {'id': 1, 'method': 'import', 'args': {'filePath': str(library)}},
    ])
    ids = [track['id'] for track in imported['tracks']]
    if len(ids) != 3:
        raise RuntimeError('The packaged importer did not load three tracks.')
    workspace = {
        'version': 2, 'name': 'Package check', 'draft': [],
        'selectedIds': ids, 'mustPlay': [], 'banned': [],
        'brief': {'mode': 'minutes', 'target': 90, 'startTime': '21:00',
                  'transition': 'Blend', 'artistSpacing': 0,
                  'explicitPolicy': 'Any / unknown allowed',
                  'keyLock': True, 'allowSemitoneShift': False},
    }
    generated, = run_service(database, [
        {'id': 2, 'method': 'generate',
         'args': {'workspace': workspace, 'poolIds': ids, 'arrangeAll': True}},
    ])
    if generated['status'] != 'ok' or set(generated['order']) != set(ids):
        raise RuntimeError(f'The packaged planner failed: {generated}')
    print('Packaged backend: library import and three-song generation passed.')
