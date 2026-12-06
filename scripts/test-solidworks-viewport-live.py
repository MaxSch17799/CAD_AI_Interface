"""Real native mesh -> exact face -> constrained feature -> refreshed mesh."""
import json,math,sys,uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridges'/'solidworks'))
import pythoncom
from model_worker import Driver
pythoncom.CoInitialize()
root=Path(__file__).resolve().parents[1];workspace=root/'artifacts'/'solidworks-viewport';workspace.mkdir(parents=True,exist_ok=True)
driver=Driver(workspace.resolve());project=str(uuid.uuid4());binding=dict(sessionId=driver.id,documentId='__new__');report={}
def call(op,args={}):
    result=driver.execute(dict(operation=op,arguments=args,binding=binding,projectId=project,taskId=str(uuid.uuid4())))
    assert result['ok'],result
    return result
print('Creating synthetic face-edit fixture',flush=True)
built=call('build_part',dict(name='Viewport face test',steps=[dict(action='box',name='Body',width=20,height=20,depth=10)]));binding['documentId']=built['data']['documentId'];report['built']=built
view=call('get_viewport')['data'];report['initialMesh']=view
assert view['bounds']==dict(min=[0,0,0],max=[20,20,10]),view['bounds']
assert len(view['faces'])==6 and len(view['edges'])==12 and view['triangleCount']==12,(len(view['faces']),len(view['edges']),view['triangleCount'])
assert call('get_viewport')['data']['snapshotId']==view['snapshotId']
left=next(f for f in view['faces'] if f.get('frame',{}).get('normal',[0,0,0])[0]<-.99)
right=next(f for f in view['faces'] if f.get('frame',{}).get('normal',[0,0,0])[0]>.99)
top_plane=next(f for f in view['faces'] if f.get('frame',{}).get('normal',[0,0,0])[2]>.99)
parallel=call('measure_references',dict(first=left['id'],second=right['id']));report['parallelPlaneMeasurement']=parallel
assert parallel['data']['parallel'] and abs(parallel['data']['separationMm']-20)<1e-8
perpendicular=call('measure_references',dict(first=left['id'],second=top_plane['id']));report['perpendicularMeasurement']=perpendicular
assert abs(perpendicular['data']['angleDegrees']-90)<1e-8 and 'separationMm' not in perpendicular['data']
top=next(f for f in view['faces'] if f.get('frame',{}).get('normal',[0,0,0])[2]>.99)
assert abs(top['areaMm2']-400)<1e-5
assert call('inspect_reference',dict(reference=top['id']))['data']['reference']==top['id']
print('Cutting on exact top face picked from mesh',flush=True)
cut=call('sketch_face',dict(reference=top['id'],name='PickedFaceHole',mode='cut',depth=2,profile=dict(kind='circle',center=[0,0],diameter=4)));report['cut']=cut
assert abs(cut['data']['massProperties']['volume_mm3']-(4000-8*math.pi))<.001,cut
try:call('inspect_reference',dict(reference=top['id']));raise AssertionError('Stale face accepted')
except Exception as exc:assert 'changed' in str(exc).lower(),str(exc)
view2=call('get_viewport')['data'];report['cutMesh']=view2
underside=next(f for f in view2['faces'] if f.get('frame',{}).get('normal',[0,0,0])[2]<-.99)
print('Cutting inward on the underside face',flush=True)
bottom_cut=call('sketch_face',dict(reference=underside['id'],name='PickedUndersidePocket',mode='cut',depth=1,profile=dict(kind='circle',center=[0,0],diameter=4)));report['undersideCut']=bottom_cut
assert abs(bottom_cut['data']['massProperties']['volume_mm3']-(4000-12*math.pi))<.001,bottom_cut
view2=call('get_viewport')['data']
side=next(f for f in view2['faces'] if f.get('frame',{}).get('normal',[0,0,0])[0]<-.99)
print('Adding material on exact opposite-oriented side face',flush=True)
boss=call('sketch_face',dict(reference=side['id'],name='PickedSideBoss',mode='add',depth=3,profile=dict(kind='rectangle',corner1=[-2,-2],corner2=[2,2])));report['boss']=boss
assert abs(boss['data']['massProperties']['volume_mm3']-(4000-12*math.pi+48))<.001,boss
assert boss['data']['massProperties']['bounding_box_mm']['min_mm'][0]==-3,boss
mesh=call('get_viewport')['data'];report['bossMesh']=mesh
edge=next(e for e in mesh['edges'] if abs(e['lengthMm']-20)<.001)
rounded=call('modify_part',dict(steps=[dict(action='fillet',name='ViewportEdgeRadius',radius=.3,edges=edge['id'])]));report['edgeEdit']=rounded
assert rounded['data']['validation']['passed']
report.update(passed=True,realSolidworks=True,projectId=project,documentId=binding['documentId'],staleFaceRejected=True)
(root/'artifacts'/'solidworks-viewport-live.json').write_text(json.dumps(report,indent=2))
print('PASS: native per-face mesh, units/bounds, exact face cut and opposite-side boss, stale face rejection, exact viewport-edge fillet.',flush=True)
