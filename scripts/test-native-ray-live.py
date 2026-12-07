"""Synthetic-only exact ray picking. Never changes an existing user document."""
import sys,json,uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridges'/'solidworks'))
import pythoncom
from model_worker import Driver,binding
pythoncom.CoInitialize()
root=Path(__file__).resolve().parents[1]
workspace=(root/'artifacts'/'ray-pick-live').resolve();workspace.mkdir(parents=True,exist_ok=True)
driver=Driver(workspace);driver.probe()
def documents():return {m.GetTitle():dict(path=m.GetPathName(),stamp=int(m.GetUpdateStamp()),modified=bool(m.GetSaveFlag())) for m in driver.documents.values()}
before=documents()
active=binding.wrap(driver.session._sw.ActiveDoc,driver.session._mod.IModelDoc2)
active_name=active.GetTitle() if active else None
project=str(uuid.uuid4());target=dict(sessionId=driver.id,documentId='__new__');own=None;report={}
def call(op,args={}):
    result=driver.execute(dict(operation=op,arguments=args,binding=target,projectId=project,taskId=str(uuid.uuid4())))
    assert result['ok'],result
    return result['data']
try:
    print('Creating isolated native ray-pick part',flush=True)
    target['documentId']=call('build_part',dict(name='Ray pick qualification',steps=[dict(action='box',name='RayBlock',width=20,height=20,depth=10)]))['documentId']
    own=driver.documents[target['documentId']]
    overview=call('get_viewport',dict(detail='overview'))
    assert overview['detail']=='overview' and len(overview['faces'])==1
    stamp=int(own.GetUpdateStamp());modified=bool(own.GetSaveFlag());manager=binding.wrap(own.SelectionManager,driver.session._mod.ISelectionMgr)
    selection_count=manager.GetSelectedObjectCount2(-1)
    def ray(origin,direction):return call('pick_face',dict(snapshotId=overview['snapshotId'],origin=origin,direction=direction))['face']
    top=ray([10,10,50],[0,0,-1]);side=ray([50,10,5],[-1,0,0])
    assert top['id']!=side['id'] and top['frame']['normal'][2]>.99 and side['frame']['normal'][0]>.99
    assert ray([5,5,50],[0,0,-1])['id']==top['id'],'Same face must reuse a token'
    assert ray([50,50,50],[0,0,-1]) is None
    inside=ray([10,10,5],[0,0,1]);assert inside['id']==top['id']
    assert call('inspect_reference',dict(reference=top['id']))['areaMm2']==400
    assert int(own.GetUpdateStamp())==stamp and bool(own.GetSaveFlag())==modified and manager.GetSelectedObjectCount2(-1)==selection_count
    report.update(top=top['id'],side=side['id'],sameFaceStable=True,insideOrigin=True,miss=True,selectionUnchanged=True)
    print('Applying one approved synthetic cut and testing old snapshot rejection',flush=True)
    call('sketch_face',dict(reference=top['id'],name='RayHole',mode='cut',depth=2,profile=dict(kind='circle',center=[0,0],diameter=4)))
    try:ray([10,10,50],[0,0,-1]);raise AssertionError('Stale snapshot was accepted')
    except Exception as exc:assert 'changed' in str(exc).lower(),str(exc)
    call('save_project_part',{})
    report['staleRejected']=True
finally:
    if own is not None:
        path=Path(own.GetPathName()).resolve()
        assert path.is_relative_to(workspace) and path.suffix.lower()=='.sldprt'
        if not own.GetSaveFlag():driver.session._sw.CloseDoc(own.GetTitle())
    driver.refresh()
    assert documents()==before,'Existing user documents changed'
    if active_name:driver.session._sw.ActivateDoc3(active_name,False,2,0)
    report['userDocumentsUnchanged']=True
    (workspace/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    pythoncom.CoUninitialize()
print('PASS: overview native face picks, stable IDs, miss/inside/side, stale rejection and user documents preserved.',flush=True)
