"""Qualified point-three shapes. Creates/closes only its own clean test parts."""
import json, math, sys, uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridges'/'solidworks'))
import pythoncom
from model_worker import Driver

pythoncom.CoInitialize()
root=Path(__file__).resolve().parents[1]
workspace=(root/'artifacts/solidworks-shapes').resolve();workspace.mkdir(parents=True,exist_ok=True)
project=str(uuid.uuid4());driver=Driver(workspace)
results=[]
fixtures=[
    ('Revolved cylinder',dict(action='revolve',name='TurnedBody',points=[[0,0],[10,0],[10,30],[0,30]],angle=360),3000*math.pi,[20,30,20]),
    ('Revolved ring',dict(action='revolve',name='TurnedRing',points=[[5,0],[10,0],[10,20],[5,20]],angle=360),1500*math.pi,[20,20,20]),
    ('Lofted frustum',dict(action='loft',name='BlendedBody',profiles=[dict(center=[0,0],diameter=20),dict(center=[0,0],diameter=10)],heights=[0,30]),1750*math.pi,[20,20,30]),
    ('Lofted square taper',dict(action='loft',name='TaperedBody',profiles=[[[-10,-10],[10,-10],[10,10],[-10,10]],[[-5,-5],[5,-5],[5,5],[-5,5]]],heights=[0,30]),7000,[20,20,30]),
]
def call(operation,args,binding):
    r=driver.execute(dict(operation=operation,arguments=args,binding=binding,projectId=project,taskId=str(uuid.uuid4())))
    assert r['ok'],r
    return r
for name,step,volume,bounds in fixtures:
    print('Creating '+name,flush=True)
    binding=dict(sessionId=driver.id,documentId='__new__')
    built=call('build_part',dict(name=name,steps=[step]),binding)
    data=built['data'];binding['documentId']=data['documentId']
    assert data['validation']['passed'],data
    # Native loft blends approximate analytic conics; qualify within 0.01%, not exactness.
    tolerance=1e-4 if step['action']=='loft' else 1e-6
    assert abs(data['massProperties']['volume_mm3']-volume)/volume<tolerance,data['massProperties']
    assert all(abs(a-b)<1e-4 for a,b in zip(data['massProperties']['bounding_box_mm']['size_mm'],bounds)),data['massProperties']
    saved=call('save_project_part',dict(label='Qualified shape'),binding)
    model=driver.documents[binding['documentId']]
    assert not model.GetSaveFlag(),'Refusing to close a dirty test document.'
    path=Path(saved['data']['path']).resolve();path.relative_to(workspace)
    driver.session._sw.CloseDoc(model.GetTitle())
    assert not any(m.GetPathName() and Path(m.GetPathName()).resolve()==path for m in driver.session._open_documents())
    reopened=call('open_project_part',dict(assetId=saved['data']['assetId']),dict(sessionId=driver.id,documentId='__new__'))
    assert reopened['data']['validation']['passed']
    assert abs(reopened['data']['massProperties']['volume_mm3']-volume)/volume<tolerance
    results.append(dict(name=name,expectedVolume=volume,relativeTolerance=tolerance,built=built,saved=saved,reopened=reopened))
    print('PASS: '+name+' native volume, bounds, integrity, save and disk reopen',flush=True)
(root/'artifacts/solidworks-shapes-live.json').write_text(json.dumps(dict(passed=True,realSolidworks=True,projectId=project,fixtures=results),indent=2))
