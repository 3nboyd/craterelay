"""Translate saved UI settings into the plain inputs used by planner.py."""
import math
import re
from .planner import generate_plan

MAX_TRACKS = 100


def clock_seconds(value):
    hours, minutes = value.split(':')
    return int(hours) * 3600 + int(minutes) * 60


def artist_names(value):
    parts = re.split(r'[;,]|\s+(?:feat\.?|ft\.?)\s+', value.casefold())
    return sorted(set(part.strip() for part in parts if part.strip()))


def make_request(catalog, workspace, pool_ids):
    workspace = catalog.validate_workspace(workspace)
    all_tracks = {track['id']: track for track in catalog.load()['tracks']}
    if not isinstance(pool_ids, list) or any(not isinstance(t, str) or t not in all_tracks for t in pool_ids):
        raise ValueError('The candidate pool contains unknown tracks.')
    brief = workspace['brief']
    mode = brief['mode']
    target_count = int(brief['target'])
    play_fraction = brief.get('playFraction',1.0)
    if mode == 'tracks' and (target_count != brief['target'] or target_count > MAX_TRACKS):
        raise ValueError('Choose a whole-number track count from 1 to 100 for this version.')
    target_seconds = brief['target'] * 60
    tolerance = min(60.0, target_seconds * 0.05)
    required = set(workspace['mustPlay'])
    banned = set(workspace['banned'])
    fixed = {}
    time_anchors = {}
    closer = None
    progress_anchors = {}
    chains = []
    draft = workspace['draft']
    current_chain = []

    def fix(slot, track_id):
        if slot in fixed and fixed[slot] != track_id:
            raise ValueError('Two different tracks are fixed to the same slot.')
        if track_id in fixed.values() and fixed.get(slot) != track_id:
            raise ValueError('A track has conflicting fixed positions.')
        fixed[slot] = track_id

    for index, entry in enumerate(draft):
        track_id = entry['trackId']
        current_chain.append(track_id)
        if not entry['transitionLocked']:
            if len(current_chain) > 1:
                chains.append(current_chain)
                required.update(current_chain)
            current_chain = []
        elif index == len(draft) - 1:
            raise ValueError('The last track cannot lock a transition to a missing next track.')
        if entry.get('section'):
            required.add(track_id)
        if entry['locked']:
            fix(index, track_id)
            required.add(track_id)
        anchor = entry.get('anchor')
        if not anchor:
            continue
        required.add(track_id)
        kind, value = anchor['kind'], anchor['value']
        if kind == 'position':
            fix(int(float(value)) - 1, track_id)
        elif kind == 'elapsed':
            minutes, seconds = value.split(':')
            time_anchors[track_id] = (int(minutes) * 60 + int(seconds), 1.0)
        elif kind == 'clock':
            seconds = (clock_seconds(value) - clock_seconds(brief['startTime'])) % 86400
            time_anchors[track_id] = (seconds, 30.0)
        elif mode in ('tracks','all'):
            progress_anchors[track_id] = float(value)
        elif float(value) == 0:
            fix(0, track_id)
        elif float(value) == 100:
            if closer and closer != track_id:
                raise ValueError('Only one track can be the closer.')
            closer = track_id
        else:
            time_anchors[track_id] = (target_seconds * float(value) / 100, 30.0)
    if required.intersection(banned):
        raise ValueError('An excluded track is also required, pinned, or part of a locked pair. Resolve that conflict first.')
    pool = list(dict.fromkeys(pool_ids + sorted(required)))
    if not pool:
        raise ValueError('Select a pool or open a list with tracks before generating.')
    tracks = []
    skipped = {'excluded': 0, 'duration': 0, 'explicitness': 0}
    for track_id in pool:
        track = all_tracks[track_id]
        reason = None
        if track_id in banned:
            reason = 'excluded'
        elif not isinstance(track.get('duration'), (int, float)) or not math.isfinite(track['duration']) or track['duration'] <= 0:
            reason = 'duration'
        elif brief['explicitPolicy'] == 'Clean only' and track.get('explicitness') != 'clean':
            reason = 'explicitness'
        elif brief['explicitPolicy'] == 'Clean + unknown' and track.get('explicitness') == 'explicit':
            reason = 'explicitness'
        if reason:
            if track_id in required:
                raise ValueError(f"Required track '{track['title']}' cannot be used: {reason}.")
            skipped[reason] += 1
            continue
        artists = artist_names(track.get('artist', ''))
        bpm = track.get('bpm')
        if not isinstance(bpm, (float, int)) or not math.isfinite(bpm) or bpm <= 0:
            bpm = None
        tracks.append({'id': track_id, 'title': track['title'], 'artist': track['artist'],
                       'artists': artists, 'duration': float(track['duration']) * play_fraction,
                       'fullDuration': float(track['duration']),
                       'bpm': bpm, 'key': track.get('key', '')})
    available = {track['id'] for track in tracks}
    if mode == 'all':
        target_count = len(available)
        if target_count > MAX_TRACKS:
            raise ValueError('Arrange all supports up to 100 tracks. Select a smaller pool or use a track-count target.')
        if not target_count:
            raise ValueError('No eligible tracks remain in this pool.')
    for track_id, progress in progress_anchors.items():
        fix(round((target_count - 1) * progress / 100), track_id)
    if not required.issubset(available):
        raise ValueError('A required track is missing from the eligible pool.')
    if mode in ('tracks','all') and target_count > len(available):
        raise ValueError(f'The target needs {target_count} different tracks, but only {len(available)} are eligible.')
    if mode in ('tracks','all') and len(required) > target_count:
        raise ValueError('The target has fewer slots than the required tracks.')
    limit = MAX_TRACKS
    if mode in ('tracks','all'):
        limit = target_count
    if any(slot < 0 or slot >= limit for slot in fixed):
        raise ValueError('A fixed slot is beyond the target track count or the 100-track limit.')
    if mode == 'minutes' and sum(t['duration'] for t in tracks) < target_seconds - tolerance:
        raise ValueError('The eligible pool is too short for that duration. Add tracks or shorten the set.')
    if mode == 'minutes' and sum(t['duration'] for t in tracks if t['id'] in required) > target_seconds + tolerance:
        raise ValueError('The required tracks alone exceed the target duration.')
    if mode == 'minutes':
        longest = sorted((t['duration'] for t in tracks), reverse=True)[:MAX_TRACKS]
        if sum(longest) < target_seconds - tolerance:
            raise ValueError('This duration needs more than 100 tracks; shorten it for this version.')
    in_chain = {track_id for chain in chains for track_id in chain}
    blocks = list(chains)
    for track in tracks:
        if track['id'] not in in_chain:
            blocks.append([track['id']])
    return workspace, {'tracks': tracks, 'blocks': blocks, 'required': sorted(required),
                       'fixed': fixed, 'fixedByTrack': {track_id: slot for slot, track_id in fixed.items()},
                       'timeAnchors': time_anchors, 'closer': closer, 'mode': 'tracks' if mode == 'all' else mode,
                       'targetCount': target_count, 'targetSeconds': target_seconds,
                       'durationTolerance': tolerance, 'maxTracks': limit,
                       'artistSpacingSeconds': brief['artistSpacing'] * 60,
                       'allowSemitoneShift': brief['allowSemitoneShift'],
                       'transition': brief['transition'], 'scoring': brief.get('scoring',{}),
                       'playFraction': play_fraction,
                       'sections': {e['trackId']:e['section'] for e in draft if e.get('section')}}, skipped


def generate_for_workspace(catalog, workspace, pool_ids):
    workspace, request, skipped = make_request(catalog, workspace, pool_ids)
    result = generate_plan(request)
    result['notes'] = []
    result['notes'].append('Bounded constraint search with local improvement; not a proven global optimum.')
    result['notes'].append(f"Timing estimates {request['playFraction']:.0%} of each song; live mixes, cue points and overlap will vary.")
    if request['mode'] == 'minutes':
        result['notes'].append(f"Duration tolerance: ±{request['durationTolerance']:g} seconds.")
    if request['sections']:
        result['notes'].append('Start/middle/end are soft preferences for thirds of the set; exact anchors and locks take priority.')
    if request['timeAnchors']:
        result['notes'].append('Elapsed anchors: ±1 second. Clock/progress anchors: ±30 seconds.')
    if not workspace['brief']['keyLock']:
        result['notes'].append('Key scores use tagged keys; pitch changes caused by tempo adjustment without key lock are not modeled.')
    for reason, count in skipped.items():
        if count:
            result['notes'].append(f'{count} tracks skipped: {reason}.')
    if result['status'] != 'ok':
        return result
    if any(step['semitones'] for step in result['steps']):
        result['notes'].append('Apply suggested key shifts on your controller. Previews and ordinary playlist exports do not transpose audio.')
    by_id = {track['id']: track for track in request['tracks']}
    old = {entry['trackId']: entry for entry in workspace['draft']}
    entries = []
    for step in result['steps']:
        track_id = step['trackId']
        previous = old.get(track_id, {})
        entry = {'trackId': track_id, 'locked': previous.get('locked', False),
                 'transitionLocked': previous.get('transitionLocked', False),
                 **({'section': previous['section']} if 'section' in previous else {}),
                 'semitones': step['semitones'], 'performanceKey': step['performanceKey'],
                 'transitionInfo': step}
        if previous.get('anchor'):
            entry['anchor'] = previous['anchor']
        entries.append(entry)
    result['fullDurationSeconds'] = sum(by_id[track_id]['fullDuration'] for track_id in result['order'])
    result['entries'] = entries
    # Check our own output before it can replace anything in the app.
    checked = {**workspace, 'draft': entries}
    catalog.validate_workspace(checked)
    if len(result['order']) != len(set(result['order'])) or not set(request['required']).issubset(result['order']):
        raise ValueError('The planner returned an invalid track order.')
    positions = {track_id: i for i, track_id in enumerate(result['order'])}
    for slot, track_id in request['fixed'].items():
        if positions[track_id] != slot:
            raise ValueError('The planner moved a fixed track.')
    for block in request['blocks']:
        if len(block) > 1:
            places = [positions[track_id] for track_id in block]
            if places != list(range(places[0], places[0] + len(block))):
                raise ValueError('The planner separated a locked pair.')
    if any(track_id not in by_id for track_id in result['order']):
        raise ValueError('The planner returned a track outside the pool.')
    elapsed=0.0
    last_artists={}
    for index,step in enumerate(result['steps']):
        track_id=result['order'][index]
        track=by_id[track_id]
        if step['trackId']!=track_id or abs(step['startSeconds']-elapsed)>0.001:
            raise ValueError('The planner returned inconsistent timing.')
        if track_id in request['timeAnchors']:
            target,tolerance=request['timeAnchors'][track_id]
            if abs(elapsed-target)>tolerance:raise ValueError('The planner missed a timed anchor.')
        for artist in track['artists']:
            if artist in last_artists and elapsed-last_artists[artist]<request['artistSpacingSeconds']:
                raise ValueError('The planner violated artist spacing.')
            last_artists[artist]=elapsed
        if step['semitones'] not in [-1,0,1] or (step['semitones'] and not request['allowSemitoneShift']):
            raise ValueError('The planner used a disallowed key shift.')
        elapsed+=track['duration']
    if request['mode']=='tracks' and len(result['order'])!=request['targetCount']:
        raise ValueError('The planner returned the wrong number of tracks.')
    if request['mode']=='minutes' and abs(elapsed-request['targetSeconds'])>request['durationTolerance']:
        raise ValueError('The planner missed the duration target.')
    if request['closer'] and result['order'][-1]!=request['closer']:
        raise ValueError('The planner moved the closer.')
    return result
