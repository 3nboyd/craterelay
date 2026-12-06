"""Versioned project documents. No planner implementation lives here."""
from copy import deepcopy

BRIEF_DEFAULTS = {'mode':'minutes','target':90,'startTime':'21:00','transition':'Blend','artistSpacing':20,'explicitPolicy':'Any / unknown allowed','keyLock':True,'allowSemitoneShift':False}
PREFERENCES = {'showArtwork':True,'previewStart':'middle','defaultExport':'txt'}

def migrate_workspace(workspace):
    if not isinstance(workspace,dict) or workspace.get('version') not in (1,2):
        raise ValueError('Unsupported project version.')
    result=deepcopy(workspace)
    if result['version']==1:
        result['version']=2
        result.pop('curve',None)
        old=result.get('brief')
        if not isinstance(old,dict):raise ValueError('Project is missing its set brief.')
        result['brief']={key:old.get(key,value) for key,value in BRIEF_DEFAULTS.items()}
    return result
