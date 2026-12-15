"""Versioned project documents. No planner implementation lives here."""
from copy import deepcopy
import math
import re

BRIEF_DEFAULTS = {'mode':'all','artistSpacing':20,'explicitPolicy':'Any / unknown allowed','keyLock':True,'allowSemitoneShift':False}
SCORING_DEFAULTS = {'tempoWeight':1.0,'keyWeight':1.0}
PREFERENCES = {'showArtwork':True,'previewStart':'middle','defaultExport':'txt',
               'playFraction':0.75,'scoring':SCORING_DEFAULTS,
               'keyNotation':'standard','libraryView':'double',
               'sideLibraryView':'rows','sideLibraryOpen':False}

def migrate_scoring(scoring):
    result=deepcopy(scoring)
    if isinstance(result,dict):result.pop('genreWeight',None)
    return result


def migrate_workspace(workspace):
    if not isinstance(workspace,dict) or workspace.get('version') not in (1,2):
        raise ValueError('Unsupported project version.')
    result=deepcopy(workspace)
    old_brief=result.get('brief')
    legacy_start=old_brief.get('startTime','21:00' if result['version']==1 else None) if isinstance(old_brief,dict) else None
    legacy_style=old_brief.get('transition') if isinstance(old_brief,dict) else None
    legacy_mode=old_brief.get('mode') if isinstance(old_brief,dict) else None
    legacy_target=old_brief.get('target') if isinstance(old_brief,dict) else None
    if result['version']==1:
        result['version']=2
        result.pop('curve',None)
        old=result.get('brief')
        if not isinstance(old,dict):raise ValueError('Project is missing its set brief.')
        result['brief']={key:deepcopy(old.get(key,value)) for key,value in BRIEF_DEFAULTS.items()}
        for key in ('playFraction','scoring'):
            if key in old:result['brief'][key]=deepcopy(old[key])
    brief=result.get('brief')
    legacy_genre=isinstance(brief,dict) and isinstance(brief.get('scoring'),dict) and 'genreWeight' in brief['scoring']
    if isinstance(brief,dict):
        # Saved projects from before mixing-pace controls used full lengths.
        # Preserve that timing regardless of the current application defaults.
        brief.setdefault('playFraction',1.0)
        brief.setdefault('scoring',deepcopy(SCORING_DEFAULTS))
        brief['scoring']=migrate_scoring(brief['scoring'])
        brief['mode']='all'
        for field in ('startTime','transition','target'):brief.pop(field,None)
    # Peaks were exact pinned moments. Retain their anchors and required
    # inclusion; do not invent a new flexible section for existing projects.
    stale=legacy_genre or legacy_style not in (None,'Blend')
    for entry in result.get('draft',[]) if isinstance(result.get('draft',[]),list) else []:
        if not isinstance(entry,dict):continue
        anchor=entry.get('anchor')
        if isinstance(anchor,dict):
            if anchor.get('kind')=='clock':
                pattern=r'([01]\d|2[0-3]):[0-5]\d'
                if not isinstance(legacy_start,str) or not re.fullmatch(pattern,legacy_start):
                    raise ValueError('A legacy clock anchor needs its saved set start time.')
                value=anchor.get('value')
                if not isinstance(value,str) or not re.fullmatch(pattern,value):
                    raise ValueError('Invalid legacy clock anchor.')
                def seconds(clock):
                    hours,minutes=map(int,clock.split(':'))
                    return hours*3600+minutes*60
                elapsed=(seconds(value)-seconds(legacy_start))%86400
                entry['anchor']={'kind':'elapsed','value':f'{elapsed//60:02}:{elapsed%60:02}','toleranceSeconds':30}
            elif anchor.get('kind')=='progress' and legacy_mode=='minutes':
                try:progress=float(anchor.get('value'))
                except (ValueError,TypeError):progress=None
                if progress is not None and math.isfinite(progress) and 0<progress<100:
                    if type(legacy_target) not in (int,float) or not math.isfinite(legacy_target) or legacy_target<=0:
                        raise ValueError('A legacy progress anchor needs its saved duration target.')
                    elapsed=round(legacy_target*60*progress/100)
                    entry['anchor']={'kind':'elapsed','value':f'{elapsed//60:02}:{elapsed%60:02}','toleranceSeconds':30}
        if entry.pop('peak',False):
            required=result.setdefault('mustPlay',[])
            if isinstance(required,list) and entry.get('trackId') not in required:
                required.append(entry.get('trackId'))
        info=entry.get('transitionInfo')
        if isinstance(info,dict) and 'genreCost' in info:stale=True
    if stale:
        result.pop('plan',None)
        for entry in result['draft']:
            for field in ('transitionInfo','semitones','performanceKey'):entry.pop(field,None)
    return result
