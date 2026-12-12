"""Versioned project documents. No planner implementation lives here."""
from copy import deepcopy

BRIEF_DEFAULTS = {'mode':'minutes','target':90,'startTime':'21:00','transition':'Blend','artistSpacing':20,'explicitPolicy':'Any / unknown allowed','keyLock':True,'allowSemitoneShift':False}
SCORING_DEFAULTS = {'tempoWeight':1.0,'keyWeight':1.0,'genreWeight':1.0}
PREFERENCES = {'showArtwork':True,'previewStart':'middle','defaultExport':'txt',
               'playFraction':0.75,'scoring':SCORING_DEFAULTS}

def migrate_workspace(workspace):
    if not isinstance(workspace,dict) or workspace.get('version') not in (1,2):
        raise ValueError('Unsupported project version.')
    result=deepcopy(workspace)
    if result['version']==1:
        result['version']=2
        result.pop('curve',None)
        old=result.get('brief')
        if not isinstance(old,dict):raise ValueError('Project is missing its set brief.')
        result['brief']={key:deepcopy(old.get(key,value)) for key,value in BRIEF_DEFAULTS.items()}
        for key in ('playFraction','scoring'):
            if key in old:result['brief'][key]=deepcopy(old[key])
    brief=result.get('brief')
    if isinstance(brief,dict):
        # Saved projects from before mixing-pace controls used full lengths.
        # Preserve that timing regardless of the current application defaults.
        brief.setdefault('playFraction',1.0)
        brief.setdefault('scoring',deepcopy(SCORING_DEFAULTS))
    return result
