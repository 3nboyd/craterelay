"""make a separate recording profile without changing the normal saved set."""

import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from craterelay.catalog import Catalog
from craterelay.planning_service import generate_for_workspace
from craterelay.projects import BRIEF_DEFAULTS

root = Path(__file__).resolve().parents[1]
profile = root / 'work' / 'oral-exam-profile'
profile.mkdir(parents=True, exist_ok=True)
source_path = Path.home() / 'Library' / 'Application Support' / 'Crate Relay' / 'catalog.sqlite'
if not source_path.exists():
    raise SystemExit('Import the library in the normal Mac app before preparing the recording profile.')

# sqlite backup includes a consistent snapshot, even if the app uses a wal file.
with sqlite3.connect(source_path.as_uri() + '?mode=ro', uri=True) as source:
    with sqlite3.connect(profile / 'catalog.sqlite') as destination:
        source.backup(destination)

catalog = Catalog(profile / 'catalog.sqlite')
try:
    library = catalog.load()
    collection = None
    for candidate in library['collections']:
        if candidate['name'] == 'Smart Crate 1':
            collection = candidate
            break
    if collection is None:
        raise ValueError('The recording setup expects Smart Crate 1 in the imported library.')
    pool = collection['trackIds']
    if len(pool) < 6:
        raise ValueError('The recording pool needs at least six songs.')

    brief = BRIEF_DEFAULTS.copy()
    brief.update(mode='tracks', target=6, artistSpacing=0, allowSemitoneShift=False)
    workspace = {
        'version': 2,
        'name': 'Data Structures Final',
        'draft': [{'trackId': pool[0], 'locked': False, 'transitionLocked': False,
                   'anchor': {'kind': 'position', 'value': '1'}}],
        'selectedIds': pool,
        'mustPlay': [],
        'banned': [],
        'brief': brief,
    }
    # verify the exact request first, but save the one-opener state for filming.
    result = generate_for_workspace(catalog, workspace, pool)
    if result['status'] != 'ok':
        raise ValueError(result['message'])
    catalog.save_workspace(workspace)
    print(json.dumps({'profile': str(profile), 'tracks': len(library['tracks']),
                      'pool': len(pool), 'target': 6, 'initialDraft': 1,
                      'verifiedGeneratedCount': len(result['order'])}, indent=2))
finally:
    catalog.db.close()
