"""Synthetic native STEP -> independent SLDPRT -> native addition -> source-free reopen."""
import hashlib,json,math,sys,uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridges'/'solidworks'))
import pythoncom
from model_worker import Driver
from solidworks_mcp.constants import SW_TOGGLE_3D_INTERCONNECT
pythoncom.CoInitialize()
root=Path(__file__).resolve().parents[1]
workspace=(root/'artifacts'/'solidworks-reference-live'/'projects').resolve();workspace.mkdir(parents=True,exist_ok=True)
driver=Driver(workspace);project=str(uuid.uuid4());bound=dict(sessionId=driver.id,documentId='__new__');report=dict(projectId=project)
def call(operation,args={}):
    result=driver.execute(dict(operation=operation,arguments=args,binding=bound,projectId=project,taskId=str(uuid.uuid4())))
    assert result['ok'],result
    return result
print('Building synthetic source part',flush=True)
source=call('build_part',dict(name='Reference source fixture',steps=[dict(action='box',name='Body',width=30,height=20,depth=10)]))
bound['documentId']=source['data']['documentId'];report['source']=source
export=call('export_step',dict(filename='source-fixture.step'));data=Path(export['data']['path']).read_bytes()
references=workspace/project/'references';references.mkdir(parents=True)
key=str(uuid.uuid4());step=references/(key+'.step');step.write_bytes(data)
asset=dict(id=key,name='Synthetic STEP fixture',kind='step',filename=step.name,bytes=len(data),sha256=hashlib.sha256(data).hexdigest(),createdAt='test')
(references/'references.json').write_text(json.dumps([asset]))
bound['documentId']='__new__';preference=driver.session._sw.GetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT)
print('Importing through restricted reference operation',flush=True)
imported=call('import_reference_step',dict(assetId=key,name='Independent STEP fixture'));report['imported']=imported
assert driver.session._sw.GetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT)==preference
assert imported['data']['validation']['passed']
assert all(abs(a-b)<1e-6 for a,b in zip(imported['data']['massProperties']['bounding_box_mm']['size_mm'],[30,20,10]))
assert abs(imported['data']['massProperties']['volume_mm3']-6000)<1e-4
bound['documentId']=imported['data']['documentId']
modified=call('modify_part',dict(steps=[dict(action='hole',name='Native added hole',diameter=4,face='+z',center=[15,10,10],depth=5)]));report['modified']=modified
assert abs(modified['data']['massProperties']['volume_mm3']-(6000-math.pi*2**2*5))<1e-3
saved=call('save_project_part',dict(label='Native hole on imported solid'));report['saved']=saved
model=driver.documents[bound['documentId']];driver.session._sw.CloseDoc(model.GetTitle())
hidden=step.with_suffix('.unavailable');step.rename(hidden)
try:
    bound['documentId']='__new__'
    reopened=call('open_project_part',dict(assetId=saved['data']['assetId']));report['reopenedWithoutStep']=reopened
    assert reopened['data']['validation']['passed']
    assert abs(reopened['data']['massProperties']['volume_mm3']-(6000-math.pi*2**2*5))<1e-3
    assert not driver.session._model.GetDependencies2(True,False,False)
finally:hidden.rename(step)
assert hashlib.sha256(step.read_bytes()).hexdigest()==asset['sha256']
print('Checking preference restoration after a rejected import and pre-admission cancellation',flush=True)
native_open=driver.session.open_part
original_preference=driver.session._sw.GetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT)
try:
    driver.session._sw.SetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT,True)
    assert driver.session._sw.GetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT)
    def rejected_import(_path):raise RuntimeError('Synthetic importer failure after preference change')
    driver.session.open_part=rejected_import
    bound['documentId']='__new__'
    try:call('import_reference_step',dict(assetId=key,name='Rejected import fixture'))
    except RuntimeError as exc:assert 'Synthetic importer failure' in str(exc)
    else:raise AssertionError('Expected native import rejection')
    assert driver.session._sw.GetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT)
    try:driver.execute(dict(operation='import_reference_step',arguments=dict(assetId=key,name='Cancelled import fixture'),binding=bound,projectId=project,taskId=str(uuid.uuid4())),cancelled=lambda:True)
    except Exception as exc:assert 'Cancelled before' in str(exc)
    else:raise AssertionError('Expected cancellation before import')
    assert driver.session._sw.GetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT)
    report['failedImportPreferenceRestored']=True;report['cancelledBeforeAdmission']=True
finally:
    driver.session.open_part=native_open
    driver.session._sw.SetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT,original_preference)
report['passed']=True
(root/'artifacts'/'solidworks-reference-live.json').write_text(json.dumps(report,indent=2))
print('PASS: independent STEP solid, dimensions, volume, native hole, checkpoint/save/reopen without source, preference restored',flush=True)
