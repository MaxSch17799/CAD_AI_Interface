"""Native acceptance on this runner's own saved synthetic part only."""
import json
from pathlib import Path
import sys
import uuid
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridges'/'solidworks'))
import pythoncom
from model_worker import Driver,binding

pythoncom.CoInitialize()
root=Path(__file__).resolve().parents[1]
report=json.loads((root/'artifacts/solidworks-project-lifecycle-live.json').read_text())
workspace=(root/'artifacts/solidworks-project-lifecycle').resolve()
saved=report['saved']['data'];filename=Path(saved['path']).resolve()
filename.relative_to(workspace)
driver=Driver(workspace)
model=next(m for m in driver.session._open_documents() if m.GetPathName() and Path(m.GetPathName()).resolve()==filename)
assert not model.GetSaveFlag(),'Synthetic saved part was changed; refusing to close it.'
driver.session._sw.CloseDoc(model.GetTitle())
assert not any(m.GetPathName() and Path(m.GetPathName()).resolve()==filename for m in driver.session._open_documents())
base=dict(projectId=report['projectId'],taskId=str(uuid.uuid4()),binding=dict(sessionId=driver.id,documentId='__new__'))
opened=driver.execute(dict(**base,operation='open_project_part',arguments=dict(assetId=saved['assetId'])))
assert opened['ok'] and opened['data']['massProperties']['bounding_box_mm']['size_mm']==[20,20,30]
document_id=opened['data']['documentId'];base['binding']['documentId']=document_id
model=driver.documents[document_id]
body=binding.wrap(model,driver.session._mod.IPartDoc).GetBodies2(0,False)[0]
edge=binding.wrap(body,driver.session._mod.IBody2).GetEdges()[0]
model.ClearSelection2(True)
assert binding.wrap(edge,driver.session._mod.IEntity).Select4(False,None)
selected=driver.execute(dict(**base,operation='get_selection',arguments={}))
selector=selected['data']['edgeSelector'];assert selector and selected['data']['selection'][0]['persistentReference']
rounded=driver.execute(dict(**base,operation='modify_part',arguments=dict(steps=[dict(action='fillet',name='CapturedEdgeRadius',radius=1,edges=selector)]),expectedUpdateStamp=selected['data']['updateStamp']))
assert rounded['ok'] and rounded['data']['validation']['passed']
before=rounded['data']['massProperties']['volume_mm3']
try:
    driver.execute(dict(**base,operation='modify_part',arguments=dict(steps=[dict(action='fillet',name='StaleMustNotRun',radius=1,edges=selector)])))
    raise AssertionError('Stale selection was not rejected')
except Exception as exc:
    assert 'model changed' in str(exc).lower(),str(exc)
after=driver.execute(dict(**base,operation='get_model_state',arguments={}))
assert abs(after['data']['massProperties']['volume_mm3']-before)<1e-6
(root/'artifacts/solidworks-reopen-selection-live.json').write_text(json.dumps(dict(passed=True,realSolidworks=True,actualCloseReopen=True,opened=opened,selected=selected,rounded=rounded,staleSelectionRejected=True),indent=2))
print('PASS: actual native close/disk reopen, 30 mm saved dimensions, captured persistent edge selection/fillet and stale-selection rejection without geometry changes.')
