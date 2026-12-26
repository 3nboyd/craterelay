"""Translate saved UI settings into the plain inputs used by planner.py."""
import math
import re
import time
from .parsing import parse_key
from .planner import generate_plan
from .scoring import harmonic_fit

MAX_TRACKS = 100


def artist_names(value):
    parts = re.split(r'[;,]|\s+(?:feat\.?|ft\.?)\s+', value.casefold())
    return sorted(set(part.strip() for part in parts if part.strip()))


def make_request(catalog, workspace, pool_ids):
    workspace = catalog.validate_workspace(workspace)
    all_tracks = {track['id']: track for track in catalog.load()['tracks']}
    if not isinstance(pool_ids, list) or any(not isinstance(t, str) or t not in all_tracks for t in pool_ids):
        raise ValueError('The candidate pool contains unknown tracks.')
    brief = workspace['brief']
    play_fraction = brief.get('playFraction',1.0)
    required = set(workspace['mustPlay'])
    banned = set(workspace['banned'])
    fixed = {}
    time_anchors = {}
    progress_anchors = {}
    chains = []
    draft = workspace['draft']
    has_breaks = any(entry.get('breakAfter') for entry in draft)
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
            time_anchors[track_id] = (int(minutes) * 60 + int(seconds), anchor.get('toleranceSeconds',1.0))
        else:
            progress_anchors[track_id] = float(value)
    cut_protected = required | {entry['trackId'] for entry in draft if entry.get('breakAfter')}
    if has_breaks:
        required.update(entry['trackId'] for entry in draft)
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
    target_count = len(available)
    if target_count > MAX_TRACKS:
        raise ValueError('Arrange all supports up to 100 tracks. Select a smaller pool.')
    if not target_count:
        raise ValueError('No eligible tracks remain in this pool.')
    exact_slots = {track_id: slot for slot, track_id in fixed.items()}
    for track_id, progress in progress_anchors.items():
        fix(round((target_count - 1) * progress / 100), track_id)
    if not required.issubset(available):
        raise ValueError('A required track is missing from the eligible pool.')
    if any(slot < 0 or slot >= target_count for slot in fixed):
        raise ValueError('A fixed slot is beyond the eligible pool size. Add tracks or unpin that position.')
    in_chain = {track_id for chain in chains for track_id in chain}
    blocks = list(chains)
    for track in tracks:
        if track['id'] not in in_chain:
            blocks.append([track['id']])
    acts = []
    if has_breaks:
        current = []
        for entry in draft:
            current.append(entry['trackId'])
            if entry.get('breakAfter'):
                acts.append({'trackIds': current, 'closer': entry['trackId']})
                current = []
        draft_ids = {entry['trackId'] for entry in draft}
        new_ids = [track['id'] for track in tracks if track['id'] not in draft_ids]
        if current or new_ids:
            acts.append({'trackIds': current + new_ids, 'closer': None})
    return workspace, {'tracks': tracks, 'blocks': blocks, 'required': sorted(required),
                       'fixed': fixed, 'fixedByTrack': {track_id: slot for slot, track_id in fixed.items()},
                       'exactSlots': exact_slots, 'progressAnchors': progress_anchors,
                       'cutProtected': cut_protected,
                       'timeAnchors': time_anchors, 'closer': None, 'mode': 'tracks',
                       'targetCount': target_count, 'targetSeconds': 0,
                       'durationTolerance': 0, 'maxTracks': target_count,
                       'artistSpacingSeconds': brief['artistSpacing'] * 60,
                       'allowSemitoneShift': brief['allowSemitoneShift'],
                       'scoring': brief.get('scoring',{}),
                       'playFraction': play_fraction, 'acts': acts,
                       'sections': {e['trackId']:e['section'] for e in draft if e.get('section')}}, skipped


def generate_acts(request):
    """Plan fixed-membership acts separately while retaining global anchors."""
    if not request['acts']:
        return generate_plan(request)
    by_id = {track['id']: track for track in request['tracks']}
    combined = {'status':'ok', 'order':[], 'steps':[], 'seconds':0.0, 'score':0.0,
                'algorithm':'act-constrained-local-search-v1', 'optimal':False,
                'stats':{'states':0,'edgesScored':0,'backtracks':0}, 'acts':[]}
    deadline = time.monotonic() + request.get('maxSeconds',5)
    slot_offset = 0
    for index, act in enumerate(request['acts']):
        ids = set(act['trackIds'])
        seconds_offset = combined['seconds']
        fixed = {slot-slot_offset: track_id for slot,track_id in request['fixed'].items() if track_id in ids}
        if any(slot<0 or slot>=len(ids) for slot in fixed):
            raise ValueError('An exact anchor places a track outside its act. Move the break or edit the anchor.')
        remaining_seconds = deadline-time.monotonic()
        if remaining_seconds<=0:
            return {'status':'search_limit','message':'No valid set found within the act search time limit. The existing set was kept.','stats':combined['stats']}
        local = {**request, 'tracks':[by_id[track_id] for track_id in act['trackIds']],
                 'blocks':[block for block in request['blocks'] if block[0] in ids],
                 'required':list(act['trackIds']), 'fixed':fixed,
                 'fixedByTrack':{track_id:slot for slot,track_id in fixed.items()},
                 'timeAnchors':{track_id:(target-seconds_offset,tolerance)
                                for track_id,(target,tolerance) in request['timeAnchors'].items() if track_id in ids},
                 'closer':act['closer'], 'targetCount':len(ids), 'maxTracks':len(ids),
                 'sections':{track_id:section for track_id,section in request['sections'].items() if track_id in ids},
                 'maxSeconds':remaining_seconds/(len(request['acts'])-index)}
        result = generate_plan(local)
        for key,value in result['stats'].items():
            combined['stats'][key] = combined['stats'].get(key,0)+value
        if result['status']!='ok':
            return {**result,'message':f"Act {index+1}: {result.get('message','No valid order was found.')}",
                    'stats':combined['stats']}
        combined['order'].extend(result['order'])
        combined['steps'].extend({**step,'startSeconds':step['startSeconds']+seconds_offset,'actIndex':index} for step in result['steps'])
        combined['seconds'] += result['seconds']
        combined['score'] += result['score']
        combined['acts'].append({'order':result['order'],'startSeconds':seconds_offset,
                                 'seconds':result['seconds']})
        slot_offset += len(ids)
    combined['score'] = round(combined['score'],4)
    return combined


def preserves_cut_constraints(steps, cut, request, tracks):
    """Check that the remaining order itself still satisfies the hard rules."""
    elapsed = 0.0
    artists = {}
    last_act = None
    position = 0
    for index, step in enumerate(steps):
        if index == cut:
            continue
        act = step.get('actIndex', 0)
        if act != last_act:
            artists.clear()
            last_act = act
        track_id = step['trackId']
        exact = request['exactSlots'].get(track_id)
        if exact is not None and position != exact:
            return False
        if track_id in request['progressAnchors']:
            progress = request['progressAnchors'][track_id]
            if position != round((len(steps) - 2) * progress / 100):
                return False
        if track_id in request['timeAnchors']:
            target, tolerance = request['timeAnchors'][track_id]
            if abs(elapsed - target) > tolerance:
                return False
        track = tracks[track_id]
        for artist in track['artists']:
            if artist in artists and elapsed - artists[artist] < request['artistSpacingSeconds']:
                return False
            artists[artist] = elapsed
        elapsed += track['duration']
        position += 1
    return True


def annotate_harmonic_fit(steps, request, tracks):
    """Rate actual within-act transitions and look for up to two optional cuts."""
    acts = []
    for index, step in enumerate(steps):
        if index == 0 or step.get('actIndex') != steps[index - 1].get('actIndex'):
            acts.append([])
        acts[-1].append(step)
    candidates = []
    offset = 0
    for act in acts:
        keys = [parse_key(step['performanceKey']) for step in act]
        edges = [harmonic_fit(left, right) for left, right in zip(keys, keys[1:])]
        for index, step in enumerate(act):
            adjacent = edges[max(0, index - 1):index + 1]
            known = [score for score in adjacent if score is not None]
            step['fitScore'] = round(sum(known) / len(known)) if known else None
            track_id = step['trackId']
            if (len(act) < 3 or track_id in request['cutProtected'] or not known
                    or len(known) != len(adjacent) or min(known) > 40):
                continue
            if index == 0:
                # The next song would open the act at its tagged key.
                opener = parse_key(tracks[act[1]['trackId']].get('key'))
                bridge = harmonic_fit(opener, keys[2])
            elif index == len(act) - 1:
                # At an endpoint, require an existing strong pair to remain.
                bridge = edges[index - 2]
            else:
                bridge = harmonic_fit(keys[index - 1], keys[index + 1])
            if bridge is None or bridge < 80:
                continue
            improvement = bridge - step['fitScore']
            if improvement >= 30 and preserves_cut_constraints(steps, offset + index, request, tracks):
                candidates.append({'trackId': track_id, 'improvement': improvement})
        offset += len(act)
    candidates.sort(key=lambda suggestion: suggestion['improvement'], reverse=True)
    return candidates[:2]


def generate_for_workspace(catalog, workspace, pool_ids):
    workspace, request, skipped = make_request(catalog, workspace, pool_ids)
    result = generate_acts(request)
    result['notes'] = []
    result['notes'].append('Bounded constraint search with local improvement; not a proven global optimum.')
    result['notes'].append(f"Timing estimates {request['playFraction']:.0%} of each song; live mixes, cue points and overlap will vary.")
    if request['acts']:
        result['notes'].append(f"{len(request['acts'])} acts planned independently; transitions, key shifts and artist spacing reset at each act. Breaks add no pause duration.")
    if request['sections']:
        scope='each act' if request['acts'] else 'the set'
        result['notes'].append(f'Start/middle/end are soft preferences for thirds of {scope}; exact anchors and locks take priority.')
    if request['timeAnchors']:
        result['notes'].append('Elapsed anchors default to ±1 second; migrated clock/duration-progress anchors retain ±30 seconds.')
    if not workspace['brief']['keyLock']:
        result['notes'].append('Key scores use tagged keys; pitch changes caused by tempo adjustment without key lock are not modeled.')
    for reason, count in skipped.items():
        if count:
            result['notes'].append(f'{count} tracks skipped: {reason}.')
    if result['status'] != 'ok':
        return result
    # Check the complete success envelope before rebuilding any draft entries.
    # In arrange-all mode, every eligible ID must have exactly one matching
    # explanation; otherwise a malformed success could erase part of a set.
    by_id = {track['id']: track for track in request['tracks']}
    order, steps = result.get('order'), result.get('steps')
    if (not isinstance(order,list) or any(not isinstance(track_id,str) for track_id in order)
            or len(order)!=len(by_id) or len(set(order))!=len(order) or set(order)!=set(by_id)):
        raise ValueError('The planner returned an incomplete or invalid eligible track order.')
    if not isinstance(steps,list) or len(steps)!=len(order):
        raise ValueError('The planner returned an incomplete step list.')
    for index,step in enumerate(steps):
        if not isinstance(step,dict) or step.get('trackId')!=order[index]:
            raise ValueError('The planner returned mismatched track explanations.')
        cost=step.get('cost')
        if type(cost) not in (int,float) or not math.isfinite(cost) or cost<0:
            raise ValueError('The planner returned an invalid step cost.')
    for field in ('seconds','score'):
        value=result.get(field)
        if type(value) not in (int,float) or not math.isfinite(value) or value<0:
            raise ValueError('The planner returned invalid totals.')
    if not math.isclose(result['seconds'],sum(by_id[track_id]['duration'] for track_id in order),rel_tol=0,abs_tol=.001):
        raise ValueError('The planner returned an inconsistent duration total.')
    if not math.isclose(result['score'],sum(step['cost'] for step in steps),rel_tol=0,abs_tol=.0001):
        raise ValueError('The planner returned an inconsistent score total.')
    result['cutSuggestions'] = annotate_harmonic_fit(steps, request, by_id)
    if any(step['semitones'] for step in result['steps']):
        result['notes'].append('Apply suggested key shifts on your controller. Previews and ordinary playlist exports do not transpose audio.')
    old = {entry['trackId']: entry for entry in workspace['draft']}
    entries = []
    for step in result['steps']:
        track_id = step['trackId']
        previous = old.get(track_id, {})
        entry = {'trackId': track_id, 'locked': previous.get('locked', False),
                 'transitionLocked': previous.get('transitionLocked', False),
                 **({'section': previous['section']} if 'section' in previous else {}),
                 **({'breakAfter': previous['breakAfter']} if 'breakAfter' in previous else {}),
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
    # Independently verify membership and boundaries using the original act
    # partition, rather than trusting the generated step explanations.
    act_starts = {0}
    offset = 0
    for act_index,act in enumerate(request['acts']):
        length = len(act['trackIds'])
        order = result['order'][offset:offset+length]
        if set(order)!=set(act['trackIds']) or len(order)!=length:
            raise ValueError('The planner moved a track across an act break.')
        if act['closer'] and order[-1]!=act['closer']:
            raise ValueError('The planner moved an act closing track.')
        if any(step.get('actIndex')!=act_index for step in result['steps'][offset:offset+length]):
            raise ValueError('The planner returned an inconsistent act index.')
        act_starts.add(offset)
        offset += length
    elapsed=0.0
    last_artists={}
    for index,step in enumerate(result['steps']):
        track_id=result['order'][index]
        track=by_id[track_id]
        if index in act_starts:
            last_artists={}
            if any(abs(step.get(key,0))>0.0001 for key in ('tempoCost','keyCost','shiftCost')) or step['semitones']!=0:
                raise ValueError('The planner scored a musical transition across an act break.')
            if abs(step['cost']-step.get('sectionCost',0))>0.0001:
                raise ValueError('The planner returned an inconsistent act opener cost.')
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
