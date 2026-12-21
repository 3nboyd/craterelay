"""Line-delimited JSON process bridge. stdout is reserved for responses."""
import json
import sys
from pathlib import Path
from craterelay.catalog import Catalog
from craterelay.planning_service import generate_for_workspace


def run():
    catalog=Catalog(Path(sys.argv[1]))
    for line in sys.stdin:
        request={}
        try:
            request=json.loads(line); method=request['method']; args=request.get('args',{})
            if method=='load':result=catalog.load()
            elif method=='context':
                active=catalog.db.execute("SELECT data FROM settings WHERE key='active_library'").fetchone()
                result={'activeLibraryId':json.loads(active[0]) if active else None}
            elif method=='import':result=catalog.import_library(**args)
            elif method=='switchLibrary':result=catalog.switch_library(args['libraryId'])
            elif method=='setLibraryHidden':result=catalog.set_library_hidden(args['libraryId'],args['hidden'])
            elif method=='discoverLibraries':
                from craterelay.native_import import discover
                result=discover(args['folder'])
            elif method=='save':result=catalog.save_workspace(args['workspace'])
            elif method=='export':result=catalog.export_content(args['workspace'],args['format'],args.get('collectionId'),metadata=True)
            elif method=='preferences':result=catalog.save_preferences(args['preferences'])
            elif method=='artwork':
                from craterelay.artwork import read_artwork
                result=read_artwork(args['filePath'])
            elif method=='media':result=catalog.media_path(args['trackId'])
            elif method=='locate':result=catalog.locate_media(args['trackId'],args['filePath'])
            elif method=='generate':result=generate_for_workspace(catalog,args['workspace'],args['poolIds'])
            elif method=='validate':result=catalog.validate_workspace(args['workspace'])
            else:raise ValueError('Unknown service method.')
            response={'id':request['id'],'result':result}
        except Exception as error:
            response={'id':request.get('id'),'error':{'type':type(error).__name__,'message':str(error)}}
        print(json.dumps(response,allow_nan=False),flush=True)

if __name__=='__main__':run()
