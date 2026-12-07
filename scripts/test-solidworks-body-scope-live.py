"""Synthetic two-body fixture only. Never edits the user's already-open model."""
import json, math, sys, uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridges'/'solidworks'))
import pythoncom
from model_worker import Driver, Fault, binding
root=Path(__file__).resolve().parents[1]
pythoncom.CoInitialize()
driver=None;created=None;original=None
try:
    driver=Driver(root/'artifacts'/'body-scope-projects')
    session=driver.probe();original=binding.wrap(driver.session._sw.ActiveDoc,driver.session._mod.IModelDoc2)
    original_stamp=int(original.GetUpdateStamp()) if original else None
    original_save=bool(original.GetSaveFlag()) if original else None
    project=str(uuid.uuid4())
    def call(op,args,doc='__new__'):
        return driver.execute(dict(operation=op,arguments=args,binding=dict(sessionId=session['id'],documentId=doc),taskId=str(uuid.uuid4()),projectId=project))
    built=call('build_part',dict(name='BodyScope_Qualification',steps=[dict(action='profile',name='FirstBlock',points=[[0,0],[10,0],[10,10],[0,10]],depth=10),dict(action='profile',name='SecondBlock',points=[[30,0],[40,0],[40,10],[30,10]],depth=10)]))
    assert built['ok'],built
    created=built['data']['documentId']
    before=call('inspect_geometry',dict(kind='bodies'),created)['data']['bodies']
    assert len(before)==2,before
    step=dict(action='hole',name='ScopedHole',diameter=2,face='+z',center=[35,5,10],depth=3)
    try:
        call('modify_part',dict(steps=[step]),created)
        raise AssertionError('Ambiguous feature was admitted.')
    except Fault as e:assert e.code=='PLAN_STOPPED' and isinstance(e.__cause__,Fault) and e.__cause__.code=='BODY_SCOPE_REQUIRED',e.code
    rejected=call('inspect_geometry',dict(kind='bodies'),created)['data']['bodies']
    assert all(math.isclose(a['volumeMm3'],b['volumeMm3'],abs_tol=1e-6) for a,b in zip(before,rejected))
    step['bodyName']=next(b['bodyName'] for b in before if b['centroidMm'][0]<20)
    try:
        call('modify_part',dict(steps=[step]),created)
        raise AssertionError('A point outside the named body face was admitted.')
    except Fault as e:assert e.code=='PLAN_STOPPED' and isinstance(e.__cause__,Fault) and e.__cause__.code=='POINT_OUTSIDE_BODY_FACE',e.code
    step['bodyName']=next(b['bodyName'] for b in before if b['centroidMm'][0]>20)
    try:
        call('modify_part',dict(steps=[dict(step,name='CrossBodyRejected',diameter=80)]),created)
        raise AssertionError('A scoped cut changed another body.')
    except Fault as e:assert e.code=='PLAN_STOPPED' and isinstance(e.__cause__,Fault) and e.__cause__.code=='BODY_SCOPE_CHANGED',e.code
    restored=call('inspect_geometry',dict(kind='bodies'),created)['data']['bodies']
    assert all(math.isclose(b['volumeMm3'],1000,abs_tol=1e-6) for b in restored),restored
    next_step=dict(step,name='ScopedHole2',diameter=1,center=[38,5,10],depth=1)
    changed=call('modify_part',dict(steps=[step,next_step]),created)
    assert changed['ok'],changed
    after=call('inspect_geometry',dict(kind='bodies'),created)['data']['bodies']
    first_before=next(b for b in before if b['centroidMm'][0]<20)
    first_after=next(b for b in after if b['centroidMm'][0]<20)
    second_before=next(b for b in before if b['centroidMm'][0]>20)
    second_after=next(b for b in after if b['centroidMm'][0]>20)
    assert math.isclose(first_before['volumeMm3'],first_after['volumeMm3'],abs_tol=1e-6),(before,after)
    removed=second_before['volumeMm3']-second_after['volumeMm3']
    assert math.isclose(removed,3.25*math.pi,rel_tol=1e-5),removed
    assert int(original.GetUpdateStamp())==original_stamp and bool(original.GetSaveFlag())==original_save if original else True
    report=dict(passed=True,realSolidworks=True,syntheticOnly=True,ambiguousBodyRejected=True,pointOutsideNamedBodyRejected=True,crossBodyCutRejectedAndRolledBack=True,firstBodyUnchanged=True,bodyNameRefreshed=True,secondBodyRemovedMm3=removed,userModelUnchanged=True)
    (root/'artifacts'/'body-scope-live.json').write_text(json.dumps(report,indent=2))
    print(json.dumps(report))
finally:
    if driver and created:
        model=driver.documents[created]
        owned_path=Path(model.GetPathName()).resolve()
        assert owned_path.parent==root/'artifacts'/'body-scope-projects'/project/'exports'
        assert owned_path.name.startswith('BodyScope_Qualification-') and owned_path.suffix.lower()=='.sldprt'
        if model.GetSaveFlag():
            assert model.SaveAs3(str(owned_path),0,1)==0,'Failed to save synthetic fixture for cleanup.'
        if not model.GetSaveFlag():driver.session._sw.CloseDoc(model.GetTitle())
    if driver and original:driver.session._sw.ActivateDoc3(original.GetTitle(),False,2,0)
    pythoncom.CoUninitialize()
