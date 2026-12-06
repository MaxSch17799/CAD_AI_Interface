"""Synthetic assembly fixture; tests component-instance transforms and read-only view."""
import json,sys,uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridges'/'solidworks'))
import pythoncom
from model_worker import Driver,binding
pythoncom.CoInitialize()
root=Path(__file__).resolve().parents[1]
report=json.loads((root/'artifacts/solidworks-viewport-live.json').read_text())
driver=Driver((root/'artifacts/solidworks-viewport').resolve())
project=report['projectId'];source=Path(report['built']['data']['path']).resolve();source.relative_to(root/'artifacts')
model=next(m for m in driver.session._open_documents() if m.GetPathName() and Path(m.GetPathName()).resolve()==source)
driver.refresh();document_id=next(k for k,m in driver.documents.items() if m.GetPathName() and Path(m.GetPathName()).resolve()==source)
def call(operation,args={},doc=document_id):return driver.execute(dict(operation=operation,arguments=args,binding=dict(sessionId=driver.id,documentId=doc),projectId=project,taskId=str(uuid.uuid4())))
assert call('save_project_part',dict(label='Assembly view fixture'))['ok']
template=Path('C:/ProgramData/SOLIDWORKS/SOLIDWORKS 2025/templates/MBD/assembly 0250mm and smaller.asmdot')
assert template.is_file()
session=driver.session
assembly=binding.wrap(session._sw.NewDocument(str(template),0,0,0),session._mod.IModelDoc2);assert assembly is not None
session._model=assembly
print('Inserting two native component instances',flush=True)
first=session.run_guarded(session.insert_component,str(source),0.,0.,0.,True)
second=session.run_guarded(session.insert_component,str(source),40.,10.,0.,False)
asm=binding.wrap(assembly,session._mod.IAssemblyDoc)
components=session._components(asm)
movable=next(c for c in components if c.Name2==second['component']['name'])
session._apply_transform(movable,40.,10.,0.,0.,0.,90.)
assembly.ForceRebuild3(False)
folder=root/'artifacts/assembly-view';folder.mkdir(exist_ok=True)
path=folder/('Native-view-'+uuid.uuid4().hex[:8]+'.sldasm')
session.save_assembly(str(path));assert path.is_file() and path.stat().st_size>0
driver.refresh();assembly_id=next(k for k,m in driver.documents.items() if m.GetPathName() and Path(m.GetPathName()).resolve()==path.resolve())
structure=call('get_assembly_structure',doc=assembly_id);assert structure['ok']
nodes=structure['data']['components'];assert len(nodes)==2 and len({n['id'] for n in nodes})==2
assert nodes[0]['path']==nodes[1]['path'] and sum(n['fixed'] for n in nodes)==1
placed=next(n for n in nodes if n['label']==second['component']['name'])
assert not placed['fixed'] and abs(placed['transform'][9]-.04)<1e-8
print('Reading component-aware native mesh',flush=True)
view=call('get_viewport',doc=assembly_id);assert view['ok'],view
scene=view['data'];assert len(scene['bodies'])==2 and all('component' in b for b in scene['bodies'])
assert all(face['id'].startswith('view:') for face in scene['faces'])
expected=session._joined_box([session._component_box(c) for c in components])
for key,native_key in [('min','min_mm'),('max','max_mm')]:assert all(abs(a-b)<.05 for a,b in zip(scene['bounds'][key],expected[native_key])),(scene['bounds'],expected)
(root/'artifacts/solidworks-assembly-view-live.json').write_text(json.dumps(dict(passed=True,realSolidworks=True,path=str(path),sourcePath=str(source),structure=structure,viewport=view,nativeBounds=expected),indent=2))
print('PASS: two distinct instances of one native part, fixed/free states, rotated/translated mesh versus native bounds, view-only assembly topology and saved SLDASM fixture.',flush=True)
