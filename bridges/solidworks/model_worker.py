"""Restricted native modelling worker. Private JSONL pipes; all COM on this STA.
Uses the pinned MIT SolidWorks-MCP library; never exposes its arbitrary paths or
full method table. Only parts owned by the requesting project can be changed.
"""
import argparse
import contextlib
import csv
import datetime
import json
import hashlib
import math
from pathlib import Path
import re
import shutil
import subprocess
import sys
import threading
import queue
import uuid
import base64
from project_files import ProjectFiles
from reference_files import resolve_step
from geometry_inspection import inspect_geometry, InspectionError
from body_scope import choose_body
from cad_lease import native_serialized
from revision_guard import revision, guard_revision

sys.path.insert(0, str(Path(__file__).parent / 'vendor'))
import pythoncom
from win32com.client import VARIANT
from solidworks_mcp import binding
from solidworks_mcp.session import SolidWorksSession
from solidworks_mcp.constants import SW_TOGGLE_INPUT_DIM_VAL_ON_CREATE, SW_PREF_DEFAULT_TEMPLATE_PART, SW_TOGGLE_3D_INTERCONNECT
from native_view import NativeView

OPERATIONS = ['list_documents', 'get_model_state', 'get_selection', 'build_part', 'modify_part',
              'inspect_geometry', 'validate_model', 'save_native', 'export_step',
              'create_checkpoint', 'restore_checkpoint', 'list_project_parts', 'open_project_part',
              'import_part', 'import_reference_step', 'save_project_part', 'list_checkpoints', 'get_viewport', 'pick_face', 'inspect_reference', 'measure_references', 'sketch_face', 'get_assembly_structure']
ACTIONS = {'box', 'cylinder', 'disc', 'profile', 'revolve', 'loft', 'hole', 'pocket', 'fillet', 'chamfer', 'shell', 'dimension', 'linear_pattern'}

def now(): return datetime.datetime.now(datetime.timezone.utc).isoformat()

def processes():
    text = subprocess.check_output(['tasklist.exe', '/FI', 'IMAGENAME eq SLDWORKS.exe', '/FO', 'CSV', '/NH'],
                                   creationflags=subprocess.CREATE_NO_WINDOW, text=True, encoding='utf-8', errors='replace', timeout=5)
    return [int(row[1]) for row in csv.reader(text.splitlines()) if row and row[0].lower() == 'sldworks.exe']

class Fault(Exception):
    def __init__(self, code, message, data=None, checkpoint=None):
        super().__init__(message)
        self.code, self.data, self.checkpoint = code, data, checkpoint

def require(condition, code, message):
    if not condition: raise Fault(code, message)

def identity(model): return model._oleobj_.QueryInterface(pythoncom.IID_IUnknown)

def numeric(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and abs(value) <= 10000

def validate_steps(steps):
    require(isinstance(steps, list) and 1 <= len(steps) <= 100, 'INVALID_PLAN', 'Use between 1 and 100 feature steps.')
    # Main-process Zod schemas enforce exact per-action fields. Repeat critical boundaries here.
    allowed = {
      'box': {'action','name','width','height','depth'}, 'cylinder': {'action','name','diameter','height'},
      'disc': {'action','name','diameter','thickness'}, 'profile': {'action','name','points','depth','cornerRadius'},
      'hole': {'action','name','diameter','face','center','depth','bodyName'}, 'pocket': {'action','name','points','face','depth','cornerRadius','bodyName'},
      'fillet': {'action','name','radius','edges','bodyName'}, 'chamfer': {'action','name','distance','edges','bodyName'},
      'shell': {'action','thickness','openFace','bodyName'}, 'dimension': {'action','dimension','value'},
      'linear_pattern': {'action','count','spacing','direction','feature'},
      'revolve': {'action','name','points','angle'}, 'loft': {'action','name','profiles','heights'},
    }
    names = set()
    for step in steps:
        require(isinstance(step, dict) and step.get('action') in ACTIONS, 'INVALID_PLAN', 'Unknown feature action.')
        require(set(step) <= allowed[step['action']], 'INVALID_PLAN', 'Unknown feature parameter.')
        if step['action'] == 'revolve':
            pts=step.get('points')
            require(numeric(step.get('angle')) and 0 < step['angle'] <= 360, 'INVALID_PLAN', 'Revolve angle must be in (0, 360].')
            require(isinstance(pts,list) and 3 <= len(pts) <= 128 and all(isinstance(p,list) and len(p)==2 and all(numeric(v) for v in p) and p[0]>=0 for p in pts), 'INVALID_PLAN', 'Revolve needs a closed radial profile with nonnegative radii.')
        if step['action'] == 'loft':
            profiles,heights=step.get('profiles'),step.get('heights')
            require(isinstance(profiles,list) and isinstance(heights,list) and 2 <= len(profiles) <= 12 and len(profiles)==len(heights), 'INVALID_PLAN', 'Use matching loft profiles and heights.')
            require(all(numeric(h) and h>=0 for h in heights) and heights[0]==0 and all(a<b for a,b in zip(heights,heights[1:])), 'INVALID_PLAN', 'Loft heights must start at zero and strictly increase.')
            polygon=isinstance(profiles[0],list)
            for profile in profiles:
                if polygon:
                    require(isinstance(profile,list) and 3 <= len(profile) <= 128 and len(profile)==len(profiles[0]) and all(isinstance(p,list) and len(p)==2 and all(numeric(v) for v in p) for p in profile), 'INVALID_PLAN', 'Use polygons with matching vertex counts.')
                else:
                    require(isinstance(profile,dict) and set(profile)=={'center','diameter'} and isinstance(profile['center'],list) and len(profile['center'])==2 and all(numeric(v) for v in profile['center']) and numeric(profile['diameter']) and profile['diameter']>0, 'INVALID_PLAN', 'Use circles with a finite center and positive diameter.')
        for key, value in step.items():
            if key in ('profiles','heights'):continue # bounded and validated above
            if key == 'name':
                require(isinstance(value, str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9 _-]{0,79}',value), 'INVALID_PLAN', 'Use a simple native feature name.')
                require(value not in names, 'INVALID_PLAN', 'Native feature names must be unique.')
                names.add(value)
            elif isinstance(value, (int, float)):
                require(numeric(value) and value > 0, 'INVALID_PLAN', 'Feature dimensions must be finite and positive.')
            elif key in ('points', 'center'):
                rows = [value] if key == 'center' else value
                require(isinstance(rows, list) and len(rows) <= 256, 'INVALID_PLAN', 'Invalid point list.')
                require(all(isinstance(row, list) and len(row) in (2,3) and all(numeric(v) for v in row) for row in rows), 'INVALID_PLAN', 'Invalid point coordinates.')
            else: require(isinstance(value, str) and len(value) <= 512, 'INVALID_PLAN', 'Invalid feature parameter.')

class BoundSession(SolidWorksSession):
    def _body_inventory(self):
        return [binding.wrap(body,self._mod.IBody2) for body in self._require_part().GetBodies2(0,False) or ()]
    def _scoped_body(self,name):
        resolved=getattr(self,'_plan_body_aliases',{}).get(name,name)
        return choose_body(self._body_inventory(),resolved,require)
    def _solid_body(self):
        if getattr(self,'_enforce_body_scope',False):return self._scoped_body(getattr(self,'_feature_body_name',None))
        return super()._solid_body()
    @contextlib.contextmanager
    def body_scope(self,name,enforce):
        scoped=self._scoped_body(name) if enforce else None
        before=self._body_inventory() if enforce else []
        require(len(before)<=100,'BODY_SCOPE_LIMIT','A modelling stage supports at most 100 solid bodies.')
        original_name=str(scoped.Name) if scoped is not None else None
        others={str(body.Name):tuple(float(v) for v in body.GetMassProperties(1.0)[:4]) for body in before if str(body.Name)!=original_name}
        self._enforce_body_scope,self._feature_body_name=enforce,name
        scope={}
        try:
            yield scope
            if scoped is not None:
                after=self._body_inventory()
                for other_name,old in others.items():
                    matches=[body for body in after if str(body.Name)==other_name]
                    require(len(matches)==1,'BODY_SCOPE_CHANGED','A feature changed another solid body. This stage is rejected and its new feature will be removed.')
                    current=matches[0].GetMassProperties(1.0)
                    require(all(math.isclose(a,float(b),rel_tol=1e-10,abs_tol=1e-15) for a,b in zip(old,current[:4])),'BODY_SCOPE_CHANGED','A feature affected another solid body. This stage is rejected and its new feature will be removed.')
                affected=[body for body in after if str(body.Name) not in others]
                require(len(affected)==1,'BODY_SCOPE_CHANGED','This scoped feature split or removed its target body. Inspect and revise the stage.')
                if name is not None:
                    current_name=str(affected[0].Name)
                    aliases=getattr(self,'_plan_body_aliases',{})
                    for alias,target in list(aliases.items()):
                        if target==original_name:aliases[alias]=current_name
                    aliases[name]=current_name
                    self._plan_body_aliases=aliases
                    scope.update(requestedBodyName=name,currentBodyName=current_name,otherBodiesUnchanged=True)
        finally:
            self._enforce_body_scope,self._feature_body_name=False,None
            self._selected_support_face=None
    def _select_face_through(self,body,normal,side,point_mm,label):
        face=super()._select_face_through(body,normal,side,point_mm,label)
        require(self._off_face_mm(face,point_mm)<=self._ON_FACE_TOLERANCE_MM,'POINT_OUTSIDE_BODY_FACE','The feature point lies outside the selected body face. Inspect its actual face and coordinates before revising this stage.')
        self._selected_support_face=face
        return face
    def _model_to_sketch_uv(self,sketch,x_m,y_m,z_m,face):
        selected=getattr(self,'_selected_support_face',None)
        if selected is not None:
            require(self._off_face_mm(selected,[x_m*1000,y_m*1000,z_m*1000])<=self._ON_FACE_TOLERANCE_MM,'POINT_OUTSIDE_BODY_FACE','A profile point lies outside the selected body face.')
        return super()._model_to_sketch_uv(sketch,x_m,y_m,z_m,face)
    def _configure_for_automation(self): pass  # preferences are changed only temporarily around an approved plan
    def _reattach_if_gone(self):
        if self._sw is not None: self._sw.GetProcessID()  # never silently reconnect a running task
    def new_part(self):
        sw=self._ensure()
        template=sw.GetUserPreferenceStringValue(SW_PREF_DEFAULT_TEMPLATE_PART)
        require(template and Path(template).is_file(), 'TEMPLATE_REQUIRED','Configure a default SOLIDWORKS part template, then retry.')
        model=binding.wrap(sw.NewDocument(template,0,0,0),self._mod.IModelDoc2)
        require(model is not None,'CREATE_FAILED','The configured template could not create a native part.')
        self._model=model
        return dict(ok=True,title=model.GetTitle())
    def _select_edges(self,body,selector='all'):
        if str(selector).startswith(('selection:','edge:')):
            return self.selection_resolver(self._model,str(selector))
        return super()._select_edges(body,selector)

class Driver:
    require_native=staticmethod(require)
    def __init__(self, workspace):
        pids = processes()
        require(len(pids) == 1, 'NOT_READY', 'Start exactly one licensed SOLIDWORKS instance, then check connections.')
        self.session = BoundSession()
        self.session.connect()
        self.session.selection_resolver=self.select_references
        self.pid = int(self.session._sw.GetProcessID())
        require(self.pid == pids[0], 'AMBIGUOUS_SESSION', 'COM object belongs to a different process.')
        self.id = 'solidworks:' + str(self.pid) + ':' + uuid.uuid4().hex
        self.documents = {}  # random lifetime handles -> retained COM references; never filenames
        self.owned = set()
        self.owners = {}
        self.models = {}
        self.checkpoints = {}
        self.references = {}
        self.dimension_cache = {}
        self.view = NativeView(self.session,require)
        self.workspace = Path(workspace).resolve()
        self.workspace.mkdir(parents=True, exist_ok=True)

    def refresh(self):
        require(processes() == [self.pid] and int(self.session._sw.GetProcessID()) == self.pid,
                'SESSION_CHANGED', 'SOLIDWORKS process changed or multiple instances are running. Check connections.')
        current = self.session._open_documents()
        output, present = [], set()
        for model in current:
            match = next((key for key, known in self.documents.items() if identity(known) == identity(model)), None)
            if match is None:
                match = 'swdoc:' + uuid.uuid4().hex
                self.documents[match] = model
            present.add(match)
            path=model.GetPathName()
            owner=self.owners.get(match) or self.saved_owner(path)
            asset=None
            if owner and path:
                try: require(Path(path).resolve().parent==self.folder(owner), 'EXTERNAL_PATH','Document was saved outside its project.')
                except (Fault,ValueError): owner=None;self.owners.pop(match,None);self.owned.discard(match)
            if owner:
                self.owners[match]=owner
                self.owned.add(match)
                asset=self.repository(owner).find_path(Path(path).resolve()) if path else None
                if asset:self.models[match]=asset['modelId']
            output.append(dict(id=match, name=model.GetTitle(), path=path, modified=bool(model.GetSaveFlag()), writable=bool(owner), projectId=owner, modelId=self.models.get(match),assetId=asset['id'] if asset else None,kind={1:'part',2:'assembly',3:'drawing'}.get(int(model.GetType()),'part')))
        self.documents = {key: model for key, model in self.documents.items() if key in present}
        self.owned.intersection_update(present)
        self.owners={key:owner for key,owner in self.owners.items() if key in present}
        self.models={key:value for key,value in self.models.items() if key in present}
        return output

    def saved_owner(self, filename):
        if not filename: return None
        try:
            path=Path(filename).resolve()
            relative=path.relative_to(self.workspace)
            if len(relative.parts)!=3 or relative.parts[1]!='exports': return None
            manifest=self.workspace / relative.parts[0] / 'native-models.json'
            entries=json.loads(manifest.read_text(encoding='utf-8'))
            entry=entries.get(str(path).casefold()) if isinstance(entries,dict) else None
            return relative.parts[0] if isinstance(entry,dict) and entry.get('kind')=='cad-copilot-native-part-v1' else None
        except (ValueError,OSError,json.JSONDecodeError): return None

    def repository(self,project_id): return ProjectFiles(self.workspace,project_id)

    def select_references(self,model,selector):
        if selector.startswith('edge:'):
            entity,_=self.view.resolve(model,selector,'edge')
            model.ClearSelection2(True)
            require(binding.wrap(entity,self.session._mod.IEntity).Select4(False,None),'SELECTION_FAILED','Could not select the captured native edge.')
            return 1
        record=self.references.get(selector)
        require(record and identity(record['model'])==identity(model),'STALE_SELECTION','This selection belongs to a different document/connection. Select the edges again.')
        require(int(model.GetUpdateStamp())==record['stamp'],'STALE_SELECTION','The model changed after this selection was captured. Select the edges again.')
        extension=binding.wrap(model.Extension,self.session._mod.IModelDocExtension)
        model.ClearSelection2(True)
        for raw in record['references']:
            result=extension.GetObjectByPersistReference3(VARIANT(pythoncom.VT_ARRAY | pythoncom.VT_UI1,list(raw)))
            obj,code=result if isinstance(result,tuple) else (result,0)
            require(obj is not None and code==0,'STALE_SELECTION','A selected native edge is no longer available.')
            require(binding.wrap(obj,self.session._mod.IEntity).Select4(True,None),'SELECTION_FAILED','Could not select the captured native edge.')
        return len(record['references'])

    def open_working(self,path,project_id,model_id=None):
        found=next((m for m in self.session._open_documents() if m.GetPathName() and Path(m.GetPathName()).resolve()==path.resolve()),None)
        if found is None:
            result=self.session._sw.OpenDoc6(str(path),1,1,'',0,0)
            found=binding.wrap(result[0] if isinstance(result,tuple) else result,self.session._mod.IModelDoc2)
            require(found is not None,'OPEN_FAILED','SOLIDWORKS could not reopen the saved part.')
        require(int(found.GetType())==1 and Path(found.GetPathName()).resolve()==path.resolve(),'OPEN_FAILED','The opened document did not match the project part.')
        key=self.register(found,project_id,model_id)
        self.session._sw.ActivateDoc3(found.GetTitle(),False,2,0)
        found.ViewZoomtofit2()
        return key

    def remember_file(self, project_id, path, model_id=None, label=''):
        manifest=self.workspace / project_id / 'native-models.json'
        try: entries=json.loads(manifest.read_text(encoding='utf-8'))
        except FileNotFoundError: entries={}
        entries[str(Path(path).resolve()).casefold()]=dict(createdAt=now(),kind='cad-copilot-native-part-v1')
        temporary=manifest.with_suffix('.tmp')
        temporary.write_text(json.dumps(entries,indent=2),encoding='utf-8')
        temporary.replace(manifest)
        return self.repository(project_id).register(path,'working',model_id,label or Path(path).stem)

    @native_serialized
    def probe(self):
        return dict(id=self.id, program='solidworks', label='SOLIDWORKS', installed=True, running=True,
                    connected=True, ready=True, version=self.session._revision(), capabilities=OPERATIONS,
                    documents=self.refresh(), detail='Create native parts with reviewed feature plans. Existing external documents can be inspected; feature edits are limited to project-owned parts.')

    def register(self, model, project_id, model_id=None):
        self.refresh()
        key = next(key for key, native in self.documents.items() if identity(native) == identity(model))
        self.owned.add(key)
        self.owners[key]=project_id
        asset=self.repository(project_id).find_path(Path(model.GetPathName()).resolve()) if model.GetPathName() else None
        self.models[key]=model_id or (asset['modelId'] if asset else str(uuid.uuid4()))
        return key

    def folder(self, project_id):
        require(project_id == 'local' or re.fullmatch(r'[0-9a-fA-F-]{36}', project_id), 'INVALID_PROJECT', 'Invalid project identifier.')
        root = self.workspace / project_id / 'exports'
        root.mkdir(parents=True, exist_ok=True)
        require(root.resolve()==root, 'INVALID_PATH', 'Project output directories cannot redirect outside their configured location.')
        return root

    def path(self, folder, filename, extensions):
        require(isinstance(filename,str) and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,100}\.(?:' + extensions + ')', filename, re.I),
                'INVALID_PATH', 'Use a simple output filename without directories.')
        target = folder / filename
        require(not target.exists() and not target.is_symlink(), 'OUTPUT_EXISTS', 'Output exists; choose a new filename.')
        return target

    def native_copy(self, model, destination):
        original=model.GetPathName()
        modified=bool(model.GetSaveFlag())
        with destination.open('xb'):pass
        code=model.SaveAs3(str(destination),0,3)
        require(code==0 and destination.is_file() and destination.stat().st_size>0,'SAVE_FAILED','SOLIDWORKS could not write the native copy (code '+str(code)+').')
        require(model.GetPathName()==original,'SAVE_FAILED','Native copy unexpectedly changed the source document path.')
        if modified and not model.GetSaveFlag():model.SetSaveFlag()

    def working_asset(self,document_id,project_id):
        path=self.documents[document_id].GetPathName()
        require(self.owners.get(document_id)==project_id and path,'READ_ONLY_DOCUMENT','Select a saved working part owned by this project.')
        repo=self.repository(project_id)
        asset=repo.find_path(Path(path).resolve())
        if not asset:asset=self.remember_file(project_id,Path(path).resolve(),self.models.get(document_id))
        self.models[document_id]=asset['modelId']
        return asset

    def checkpoint(self, document_id, folder):
        model = self.documents[document_id]
        checkpoints = folder / '.checkpoints'
        checkpoints.mkdir(exist_ok=True)
        require(checkpoints.resolve()==checkpoints, 'INVALID_PATH', 'Checkpoint directory cannot redirect to another location.')
        destination = checkpoints / (uuid.uuid4().hex + '.sldprt')
        # swSaveAsOptions_Silent | swSaveAsOptions_Copy: keep native document identity/path.
        self.native_copy(model,destination)
        project_id=folder.parent.name
        model_id=self.models.setdefault(document_id,str(uuid.uuid4()))
        asset=self.repository(project_id).register(destination,'checkpoint',model_id,'Before native changes')
        key='checkpoint:'+asset['id']
        self.checkpoints[key]=dict(documentId=document_id,path=str(destination),createdAt=asset['createdAt'],modelId=model_id,projectId=project_id)
        return key

    def details(self, document_id):
        model = self.documents[document_id]
        before_revision = revision(model)
        self.session._model = model
        tree = self.session.list_features()
        features = [dict(id='feature:'+str(i), **row) for i,row in enumerate(tree['features'])]
        part = int(model.GetType()) == 1
        bodies, props = [], None
        if part:
            native = binding.wrap(model, self.session._mod.IPartDoc).GetBodies2(0, False) or ()
            for body in native:
                body = binding.wrap(body, self.session._mod.IBody2)
                mass = body.GetMassProperties(1.0)
                bodies.append(dict(name=body.Name, volumeMm3=mass[3]*1e9, checkCode=int(body.Check2())))
            if bodies:props=self.session.get_mass_properties()['mass_properties']
        errors = [f for f in features if f.get('error') and not f['error'].get('warning')]
        checks = [dict(requirement='Native solid bodies', status='passed' if bodies else 'not_evaluated', measured=len(bodies), method='IPartDoc.GetBodies2, including hidden solid bodies'),
                  dict(requirement='Solid body integrity', status=('passed' if all(b['checkCode']==0 for b in bodies) else 'failed') if bodies else 'not_evaluated', method='IBody2.Check2; zero means no body check errors'),
                  dict(requirement='Native feature errors', status='failed' if errors else 'passed', measured=len(errors), expected=0, method='IFeature.GetErrorCode2 (warnings retained separately)'),
                  dict(requirement='Fully defined sketches', status='warning' if tree['under_defined_sketches'] else 'passed', measured=len(tree['under_defined_sketches']), expected=0, method='Native sketch constraint status'),
                  dict(requirement='Design intent and functional suitability', status='not_evaluated', method='Geometry checks do not establish all requested features, dice balance, manufacturing suitability or strength.')]
        title, path, modified = model.GetTitle(), model.GetPathName(), bool(model.GetSaveFlag())
        require(revision(model) == before_revision, 'MODEL_CHANGED_DURING_READ', 'The model or configuration changed during inspection. Read the model again before preparing a plan.')
        return dict(documentId=document_id, documentName=title, name=title, path=path,
                    modified=modified, writable=document_id in self.owned, projectId=self.owners.get(document_id), features=features, solidBodies=bodies,
                    configuration=before_revision[1], units='mm / mm^3',
                    massProperties=props, readAt=now(), updateStamp=before_revision[0], modelId=self.models.get(document_id), underDefinedSketches=tree['under_defined_sketches'],
                    validation=dict(passed=bool(bodies) and not errors and all(b['checkCode']==0 for b in bodies), checks=checks))

    def step(self, step):
        with self.session.body_scope(step.get('bodyName'),step['action'] in ('hole','pocket','fillet','chamfer','shell')) as scope:
            result=self._step_scoped(step)
        if scope and isinstance(result,dict):result['bodyScope']=scope
        return result

    def _step_scoped(self,step):
        s, action = self.session, step['action']
        name = step.get('name')
        if action == 'box': return s.add_box(step['width'], step['height'], step['depth'], name)
        if action == 'cylinder': return s.add_cylinder(step['diameter'], step['height'], name)
        if action == 'disc': return s.add_disc(step['diameter'], step['thickness'], name)
        if action == 'profile': return s.add_extruded_profile(step['points'],step['depth'],name,step.get('cornerRadius'))
        if action == 'revolve': return s.add_revolved_profile(step['points'],step['angle'],name)
        if action == 'loft': return s.add_lofted_solid([p if isinstance(p,list) else {'center_mm':p['center'],'diameter_mm':p['diameter']} for p in step['profiles']],step['heights'],name)
        if action == 'hole': return s.add_hole_on_face(step['diameter'],step['face'],*step['center'],step.get('depth'),name)
        if action == 'pocket': return s.cut_profile_on_face(step['points'],step['face'],step.get('depth'),name,step.get('cornerRadius'))
        if action == 'fillet': return s.add_fillet(step['radius'],step['edges'],name)
        if action == 'chamfer': return s.add_chamfer(step['distance'],step['edges'],name)
        if action == 'shell': return s.add_shell(step['thickness'],step['openFace'])
        if action == 'dimension': return s.set_dimension(step['dimension'],step['value'])
        if action == 'linear_pattern': return s.add_linear_pattern(step['count'],step['spacing'],step['direction'],step['feature'])
        raise Fault('NOT_SUPPORTED','Feature action is not supported.')

    @native_serialized
    def execute(self, request, cancelled=None):
        # Body aliases live only inside one reviewed plan, never across revisions.
        self.session._plan_body_aliases={}
        require(not(cancelled and cancelled()),'CANCELLED','Stopped before native operation admission.')
        require(not (cancelled and cancelled()), 'CANCELLED', 'Cancelled before the native plan started.')
        operation, args, bound = request['operation'], request['arguments'], request['binding']
        require(operation in OPERATIONS, 'NOT_SUPPORTED', 'Operation is not supported.')
        require(bound['sessionId'] == self.id, 'SESSION_CHANGED', 'Connection changed. Select the CAD application again.')
        documents = self.refresh()
        document_id = bound['documentId']
        project_id=request.get('projectId','local')
        folder = self.folder(project_id)
        if operation == 'list_documents': return dict(ok=True,data=dict(documents=documents))
        repo=self.repository(project_id)
        if operation=='import_reference_step':
            require(document_id=='__new__','NEW_PART_REQUIRED','Choose Create a new part before importing STEP.')
            require(set(args)=={'assetId','name'} and isinstance(args['name'],str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9 _-]{0,79}',args['name']),'INVALID_ARGUMENTS','Invalid reference import arguments.')
            try: reference,source=resolve_step(self.workspace,project_id,args['assetId'])
            except (ValueError,OSError) as exc: raise Fault('REFERENCE_INVALID',str(exc)) from exc
            sw=self.session._sw
            before={d.GetTitle() for d in self.session._open_documents()}
            interconnect=sw.GetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT)
            try:
                sw.SetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT,False)
                require(not sw.GetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT),'IMPORT_PREFERENCE_FAILED','Could not disable linked 3D Interconnect import.')
                self.session.open_part(str(source))
                model=self.session._model
                require(not model.GetDependencies2(True,False,False),'DEPENDENCIES_UNSUPPORTED','The imported geometry retains external references.')
                part=binding.wrap(model,self.session._mod.IPartDoc)
                solids=part.GetBodies2(0,False) or ()
                surfaces=part.GetBodies2(1,False) or ()
                require(len(solids)==1 and not surfaces,'SINGLE_SOLID_REQUIRED','STEP must contain exactly one solid and no surface bodies.')
                body=binding.wrap(solids[0],self.session._mod.IBody2)
                require(int(body.Check2())==0 and math.isfinite(body.GetMassProperties(1.0)[3]) and body.GetMassProperties(1.0)[3]>0,'INVALID_SOLID','Imported solid failed native integrity or volume checks.')
                target=folder/('imported-'+uuid.uuid4().hex+'.sldprt')
                self.session.save_part(str(target))
                require(Path(model.GetPathName()).resolve()==target and target.is_file(),'SAVE_FAILED','Imported native file was not saved to the project.')
                key=self.register(model,project_id)
                details=self.details(key)
                require(details['validation']['passed'],'VALIDATION_FAILED','Imported native part failed model checks.')
                working=self.remember_file(project_id,target,label=args['name'])
                self.models[key]=working['modelId']
                checkpoint=self.checkpoint(key,folder)
                details=self.details(key)
                return dict(ok=True,checkpointId=checkpoint,data=dict(**details,assetId=working['id'],referenceId=reference['id'],sourceSha256=reference['sha256'],geometryOrigin='Imported STEP solid; original parametric history is not recovered. Native additions are supported.',sourcePreserved=True))
            except Exception:
                self.session._close_new_documents(before)
                raise
            finally:
                sw.SetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT,interconnect)
                require(bool(sw.GetUserPreferenceToggle(SW_TOGGLE_3D_INTERCONNECT))==bool(interconnect),'PREFERENCE_RESTORE_FAILED','Native import finished or stopped, but restoring the previous 3D Interconnect setting failed. Check native System Options before continuing.')
        if operation=='list_project_parts':
            # Migrate recognised v0.3 working files before listing them.
            for key,owner in list(self.owners.items()):
                if owner==project_id and self.documents[key].GetPathName():self.working_asset(key,project_id)
            return dict(ok=True,data=dict(files=repo.list(kinds=['working','revision'])))
        if operation=='open_project_part':
            asset,path=repo.resolve(args['assetId'])
            require(asset['kind']=='working','IMMUTABLE_REVISION','Use checkpoint restore to open a saved revision as a new working copy.')
            key=self.open_working(path,project_id,asset['modelId'])
            return dict(ok=True,data=dict(**self.details(key),assetId=asset['id']))
        if operation=='restore_checkpoint' and str(args.get('checkpointId','')).startswith(('checkpoint:','revision:')):
            asset,source=repo.resolve(args['checkpointId'].split(':',1)[1])
            require(asset['kind'] in ('checkpoint','revision'),'CHECKPOINT_NOT_FOUND','This asset is not a recovery snapshot.')
            target=folder/('restored-'+uuid.uuid4().hex+'.sldprt')
            with source.open('rb') as src,target.open('xb') as dest:shutil.copyfileobj(src,dest)
            require(repo.fingerprint(target)==(asset['sha256'],asset['bytes']),'INTEGRITY_FAILED','The recovery copy did not match the verified snapshot.')
            working=self.remember_file(project_id,target,asset['modelId'],'Restored '+asset['label'])
            restored=self.open_working(target,project_id,asset['modelId'])
            return dict(ok=True,data=dict(**self.details(restored),assetId=working['id'],previousDocumentId=document_id,originalDocumentStillOpen=document_id in self.documents))
        if operation=='list_checkpoints' and document_id=='__new__':
            return dict(ok=True,data=dict(checkpoints=repo.list(kinds=['checkpoint','revision'])))
        if operation == 'build_part':
            require(document_id == '__new__', 'NEW_PART_REQUIRED', 'Choose Create a new part before building.')
            require(set(args) == {'name','steps'} and re.fullmatch(r'[A-Za-z][A-Za-z0-9 _-]{0,79}',args['name']), 'INVALID_PLAN','Invalid part name or plan.')
            validate_steps(args['steps'])
            # Refuse the NewPart fallback that could show a template dialog.
            template = self.session._sw.GetUserPreferenceStringValue(SW_PREF_DEFAULT_TEMPLATE_PART)
            require(template and Path(template).is_file(), 'TEMPLATE_REQUIRED','Configure a default SOLIDWORKS part template, then retry.')
            self.session.new_part()
            self.session._model.SetTitle2(args['name'] + ' ' + uuid.uuid4().hex[:6])
            document_id = self.register(self.session._model,project_id)
        else:
            require(document_id in self.documents, 'DOCUMENT_CLOSED', 'The selected native document is no longer open.')
            self.session._model = self.documents[document_id]
        guard_revision(self.documents[document_id], request, require)
        require(int(self.documents[document_id].GetType())==1 or operation in ('get_model_state','get_selection','get_viewport','get_assembly_structure'),'PART_WORKFLOW_REQUIRED','Assemblies currently support viewing and native structure inspection. Part modelling, export and checkpoint tools do not apply to an assembly.')
        if operation=='get_viewport':
            def progress(message):
                sys.__stdout__.write(json.dumps(dict(progress=message))+'\n')
                sys.__stdout__.flush()
            return dict(ok=True,data=self.view.snapshot(self.documents[document_id],document_id,cancelled or (lambda:False),progress,args.get('detail','auto')))
        if operation=='pick_face':return dict(ok=True,data=self.view.pick_face(self.documents[document_id],document_id,args,cancelled or (lambda:False)))
        if operation=='inspect_reference':return dict(ok=True,data=self.view.inspect(self.documents[document_id],document_id,args['reference']))
        if operation=='measure_references':return dict(ok=True,data=self.view.measure(self.documents[document_id],document_id,args))
        if operation=='get_assembly_structure':
            model=self.documents[document_id]
            require(int(model.GetType())==2,'ASSEMBLY_REQUIRED','Select an open native assembly to read component instances and mates.')
            asm=binding.wrap(model,self.session._mod.IAssemblyDoc)
            nodes=[]
            def walk(components,parent=None,depth=0):
                for comp in components:
                    require(depth<30 and len(nodes)<2000,'ASSEMBLY_TOO_LARGE','Assembly structure exceeds the supported depth or component limit.')
                    key='component:'+uuid.uuid4().hex
                    suppression=int(comp.GetSuppression2())
                    transform=binding.wrap(comp.Transform2,self.session._mod.IMathTransform)
                    nodes.append(dict(id=key,parentId=parent,label=comp.Name2,path=comp.GetPathName(),configuration=comp.ReferencedConfiguration,suppression=suppression,resolved=suppression==2,suppressed=suppression==0,fixed=bool(comp.IsFixed()),transform=list(transform.ArrayData) if transform is not None else None))
                    walk([binding.wrap(c,self.session._mod.IComponent2) for c in comp.GetChildren() or ()],key,depth+1)
            walk(self.session._components(asm))
            return dict(ok=True,data=dict(documentId=document_id,updateStamp=int(model.GetUpdateStamp()),components=nodes,mates=[self.session._mate_entry(m) for m in self.session._mates()],transformConvention='SOLIDWORKS MathTransform: rotation column-major 0..8, translation metres 9..11, scale 12',readOnly=True))
        if operation=='sketch_face':
            model=self.documents[document_id]
            require(self.owners.get(document_id)==project_id and int(model.GetType())==1,'READ_ONLY_DOCUMENT','Make an independent project-owned part before editing faces.')
            require(len(binding.wrap(model,self.session._mod.IPartDoc).GetBodies2(0,False) or ())==1,'SINGLE_BODY_REQUIRED','Face features currently require a single solid body. Explicit multi-body feature scope is not implemented.')
            require(set(args)=={'reference','name','mode','depth','profile'} and isinstance(args['reference'],str) and re.fullmatch(r'face:[0-9a-f]{32}',args['reference']) and isinstance(args['name'],str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9 _-]{0,79}',args['name']) and args['mode'] in ('add','cut') and numeric(args['depth']) and args['depth']>0,'INVALID_ARGUMENTS','Invalid face feature parameters.')
            profile=args['profile'];kind=profile.get('kind') if isinstance(profile,dict) else None
            require(kind in ('circle','rectangle') and set(profile)==({'kind','center','diameter'} if kind=='circle' else {'kind','corner1','corner2'}),'INVALID_ARGUMENTS','Use a bounded circle or rectangle profile.')
            for point in ([profile['center']] if kind=='circle' else [profile['corner1'],profile['corner2']]):require(isinstance(point,list) and len(point)==2 and all(numeric(v) for v in point),'INVALID_ARGUMENTS','Invalid face sketch coordinates.')
            require((numeric(profile['diameter']) and profile['diameter']>0) if kind=='circle' else all(abs(a-b)>=0.001 for a,b in zip(profile['corner1'],profile['corner2'])),'INVALID_ARGUMENTS','Use a positive circle diameter or nonzero rectangle sides.')
            self.view.resolve(model,args['reference'],'face')
            checkpoint=self.checkpoint(document_id,folder)
            old=self.session._sw.GetUserPreferenceToggle(SW_TOGGLE_INPUT_DIM_VAL_ON_CREATE)
            try:
                self.session._sw.SetUserPreferenceToggle(SW_TOGGLE_INPUT_DIM_VAL_ON_CREATE,False)
                sys.__stdout__.write(json.dumps(dict(progress='Creating constrained sketch on the selected native face…'))+'\n');sys.__stdout__.flush()
                result=self.session.run_guarded(self.view.sketch,model,args)
                sys.__stdout__.write(json.dumps(dict(progress='Rebuilding and checking the native face feature…'))+'\n');sys.__stdout__.flush()
                self.session.run_guarded(self.session.rebuild)
                details=self.details(document_id)
                require(details['validation']['passed'],'VALIDATION_FAILED','Native face feature checks failed; inspect the retained checkpoint.')
                return dict(ok=True,checkpointId=checkpoint,data=dict(**details,featureResult=result))
            except Exception as exc:raise Fault('FACE_FEATURE_STOPPED',str(exc),dict(documentId=document_id),checkpoint) from exc
            finally:self.session._sw.SetUserPreferenceToggle(SW_TOGGLE_INPUT_DIM_VAL_ON_CREATE,old)
        if operation=='list_checkpoints':
            if self.owners.get(document_id)==project_id and self.documents[document_id].GetPathName():self.working_asset(document_id,project_id)
            model_id=self.models.get(document_id)
            return dict(ok=True,data=dict(checkpoints=repo.list(model_id,kinds=['checkpoint','revision']) if model_id else []))
        if operation=='import_part':
            source=self.documents[document_id]
            source_path=source.GetPathName()
            require(int(source.GetType())==1 and source_path and Path(source_path).suffix.lower()=='.sldprt','SAVED_PART_REQUIRED','Open and save a native SLDPRT before making an editable project copy.')
            require(not source.GetDependencies2(True,False,False),'DEPENDENCIES_UNSUPPORTED','This part has external file references. Independent copying/relinking of referenced parts is not implemented yet; the source was not changed.')
            before=ProjectFiles.fingerprint(Path(source_path))
            target=self.path(folder,re.sub(r'[^A-Za-z0-9_-]','-',args['name'])+'-'+uuid.uuid4().hex[:8]+'.sldprt','sldprt')
            self.native_copy(source,target)
            require(ProjectFiles.fingerprint(Path(source_path))==before,'SOURCE_CHANGED','The external source file changed during import; inspect it before continuing.')
            asset=self.remember_file(project_id,target,label=args['name'])
            key=self.open_working(target,project_id,asset['modelId'])
            return dict(ok=True,data=dict(**self.details(key),assetId=asset['id'],sourcePreserved=True,sourceSha256=before[0]))
        if operation=='save_project_part':
            asset=self.working_asset(document_id,project_id)
            _,working=repo.resolve(asset['id'])
            revision_path=folder/'.revisions'/(uuid.uuid4().hex+'.sldprt')
            self.native_copy(self.documents[document_id],revision_path)
            revision=repo.register(revision_path,'revision',asset['modelId'],args.get('label','Saved revision'),asset['id'])
            code=self.documents[document_id].SaveAs3(str(working),0,1)
            require(code==0 and not self.documents[document_id].GetSaveFlag(),'SAVE_FAILED','The immutable revision is retained, but saving the working part failed (code '+str(code)+').')
            repo.register(working,'working',asset['modelId'],asset['label'])
            return dict(ok=True,data=dict(**self.details(document_id),revision=revision,assetId=asset['id']))
        if operation in ('build_part','modify_part'):
            require(self.owners.get(document_id)==project_id, 'READ_ONLY_DOCUMENT','This project can modify native parts it created. Choose Create a new part, or work in the project that owns this model. External documents are available for inspection.')
            validate_steps(args['steps'])
            checkpoint = self.checkpoint(document_id, folder)
            completed = []
            expected_stamp=int(self.documents[document_id].GetUpdateStamp())
            configuration=self.view.configuration(self.documents[document_id])
            old = self.session._sw.GetUserPreferenceToggle(SW_TOGGLE_INPUT_DIM_VAL_ON_CREATE)
            try:
                self.session._sw.SetUserPreferenceToggle(SW_TOGGLE_INPUT_DIM_VAL_ON_CREATE, False)
                for index, step in enumerate(args['steps']):
                    require(not (cancelled and cancelled()), 'CANCELLED', 'Stopped between native features. The partial part and recovery checkpoint are retained.')
                    sys.__stdout__.write(json.dumps(dict(progress='Creating '+step.get('name',step['action'])+' ('+str(index+1)+'/'+str(len(args['steps']))+')'))+'\n')
                    sys.__stdout__.flush()
                    self.refresh()
                    require(document_id in self.documents, 'DOCUMENT_CLOSED', 'The part was closed during the plan.')
                    self.session._model = self.documents[document_id]
                    require(int(self.documents[document_id].GetUpdateStamp())==expected_stamp and self.view.configuration(self.documents[document_id])==configuration,'MODEL_CHANGED_DURING_PLAN','The bound model/configuration changed outside this plan. The next feature was not started; inspect the retained partial part and checkpoint.')
                    result = self.session.run_guarded(self.step, step)
                    require(result.get('ok') is True, 'FEATURE_FAILED','Native feature failed.')
                    completed.append(dict(index=index, action=step['action'], result=result))
                    expected_stamp=int(self.documents[document_id].GetUpdateStamp())
                self.session.run_guarded(self.session.rebuild)
                details = self.details(document_id)
                require(details['validation']['passed'], 'VALIDATION_FAILED','Native checks failed; inspect the partial part and checkpoint.')
                if operation == 'build_part':
                    filename = re.sub(r'[^A-Za-z0-9_-]','-',args['name']) + '-' + uuid.uuid4().hex[:8] + '.sldprt'
                    target = self.path(folder, filename, 'sldprt')
                    self.session.save_part(str(target))
                    require(Path(self.documents[document_id].GetPathName()).resolve()==target.resolve(), 'SAVE_FAILED','The native part did not adopt its saved path.')
                    self.remember_file(project_id,target,self.models.get(document_id))
                    details = self.details(document_id)
                self.session._sw.ActivateDoc3(self.documents[document_id].GetTitle(), False, 2, 0)
                self.documents[document_id].ViewZoomtofit2()
                return dict(ok=True, checkpointId=checkpoint, data=dict(**details, completedSteps=completed))
            except Exception as exc:
                raise Fault('CANCELLED' if isinstance(exc,Fault) and exc.code=='CANCELLED' else 'PLAN_STOPPED',str(exc),dict(documentId=document_id, documentName=self.documents[document_id].GetTitle() if document_id in self.documents else '', completedSteps=completed, failedStep=len(completed), originalPreserved=True),checkpoint) from exc
            finally:
                self.session._sw.SetUserPreferenceToggle(SW_TOGGLE_INPUT_DIM_VAL_ON_CREATE, old)
        if operation in ('get_model_state','validate_model'): return dict(ok=True,data=self.details(document_id))
        if operation == 'get_selection':
            model = self.documents[document_id]
            manager = binding.wrap(model.SelectionManager,self.session._mod.ISelectionMgr)
            selected=[];references=[]
            extension=binding.wrap(model.Extension,self.session._mod.IModelDocExtension)
            for i in range(1, manager.GetSelectedObjectCount2(-1)+1):
                kind=manager.GetSelectedObjectType3(i,-1)
                row=dict(index=i,type=kind,mark=manager.GetSelectedObjectMark(i))
                try:
                    raw=bytes(extension.GetPersistReference3(manager.GetSelectedObject6(i,-1)))
                    row['persistentReference']=base64.b64encode(raw).decode('ascii')
                    if kind==1:references.append(raw)
                except Exception:row['referenceUnavailable']=True
                selected.append(row)
            selector=None
            if references:
                selector='selection:'+uuid.uuid4().hex
                self.references[selector]=dict(model=model,stamp=int(model.GetUpdateStamp()),references=references)
                if len(self.references)>100:self.references.pop(next(iter(self.references)))
            return dict(ok=True,data=dict(documentId=document_id,selection=selected,edgeSelector=selector,updateStamp=int(model.GetUpdateStamp())))
        if operation == 'inspect_geometry':
            def progress(message):
                sys.__stdout__.write(json.dumps(dict(progress=message))+'\n')
                sys.__stdout__.flush()
            try: value=inspect_geometry(self.session,args,cancelled or (lambda:False),progress,self.dimension_cache,document_id)
            except InspectionError as exc: raise Fault(exc.code,str(exc)) from exc
            return dict(ok=True,data=dict(documentId=document_id,**value))
        if operation == 'create_checkpoint':
            require(int(self.documents[document_id].GetType()) == 1, 'NOT_SUPPORTED','Only part checkpoints are supported.')
            checkpoint=self.checkpoint(document_id,folder)
            return dict(ok=True,checkpointId=checkpoint,data=dict(documentId=document_id,checkpointId=checkpoint))
        if operation == 'restore_checkpoint':
            snapshot=self.checkpoints.get(args.get('checkpointId'))
            require(snapshot and snapshot['documentId']==document_id, 'CHECKPOINT_NOT_FOUND','This checkpoint does not belong to the selected document in this connection.')
            target=folder / ('restored-'+uuid.uuid4().hex+'.sldprt')
            with open(snapshot['path'],'rb') as source, target.open('xb') as destination: shutil.copyfileobj(source,destination)
            self.session.open_part(str(target))
            restored=self.register(self.session._model,project_id)
            self.remember_file(project_id,target)
            return dict(ok=True,data=dict(**self.details(restored),previousDocumentId=document_id,originalDocumentStillOpen=True))
        if operation in ('save_native','export_step'):
            require(int(self.documents[document_id].GetType()) == 1, 'NOT_SUPPORTED','Only part exports are supported.')
            target=self.path(folder,args['filename'],'sldprt' if operation=='save_native' else 'step|stp')
            # Exclusive reservation prevents racing an existing output. Native SaveAs writes the reserved file.
            with target.open('xb'): pass
            try:
                if operation=='save_native':
                    # The target is already reserved above.
                    code=self.documents[document_id].SaveAs3(str(target),0,3)
                    require(code==0,'SAVE_FAILED','Native copy failed with code '+str(code))
                else: self.session.export(str(target),'step')
                require(target.is_file() and target.stat().st_size>0,'EXPORT_FAILED','Native output was not written.')
                if operation=='save_native': self.remember_file(project_id,target)
            except Exception:
                if target.exists() and target.stat().st_size==0: target.unlink()
                raise
            return dict(ok=True,data=dict(documentId=document_id,documentName=self.documents[document_id].GetTitle(),path=str(target),bytes=target.stat().st_size,
                verification='Native copy created.' if operation=='save_native' else 'STEP file created; geometric round-trip has not been evaluated.'))
        raise Fault('NOT_SUPPORTED','Operation not supported.')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--workspace',required=True)
    options=parser.parse_args()
    pythoncom.CoInitialize()
    driver=None
    completed={}
    highest_execute_id=0
    incoming=queue.Queue(maxsize=32)
    cancellations=set()
    parent_closed=threading.Event()
    def reader():
        try:
            for line in sys.stdin:
                try:
                    message=json.loads(line) if len(line)<=1048576 else None
                    if isinstance(message,dict) and message.get('method')=='cancel':
                        if len(cancellations)<1000: cancellations.add(str(message.get('taskId','')))
                        continue
                except Exception: pass
                incoming.put(line)
        finally:
            parent_closed.set()
            incoming.put(None)
    threading.Thread(target=reader,name='stdio-input',daemon=True).start()
    while True:
        line=incoming.get()
        if line is None: break
        call_id=None
        try:
            require(len(line)<=1048576,'INVALID_REQUEST','Request exceeds 1 MB.')
            message=json.loads(line)
            call_id=message['id']
            with contextlib.redirect_stdout(sys.stderr):
                if message['method']=='probe':
                    try:
                        if driver is None: driver=Driver(options.workspace)
                        value=driver.probe()
                    except Exception as exc:
                        driver=None
                        value=dict(id='solidworks:unavailable',program='solidworks',label='SOLIDWORKS',installed=True,running=bool(processes()),connected=False,ready=False,capabilities=[],documents=[],detail=str(exc))
                elif message['method']=='execute':
                    require(driver is not None,'NOT_READY','Check connections first.')
                    require(isinstance(call_id,int) and not isinstance(call_id,bool),'INVALID_REQUEST','Request IDs must be integers.')
                    fingerprint=hashlib.sha256(json.dumps(message['request'],sort_keys=True).encode()).hexdigest()
                    if call_id in completed:
                        require(completed[call_id][0]==fingerprint,'INVALID_REQUEST','A request ID cannot be reused with different arguments.')
                        value=completed[call_id][1]
                        response=dict(id=call_id,result=value)
                        sys.__stdout__.write(json.dumps(response,allow_nan=False)+'\n')
                        sys.__stdout__.flush()
                        continue
                    require(call_id>highest_execute_id,'REQUEST_EXPIRED','This old request cannot be replayed. Inspect the current model.')
                    highest_execute_id=call_id
                    task_id=str(message['request'].get('taskId',''))
                    try: value=driver.execute(message['request'],lambda:task_id in cancellations or parent_closed.is_set())
                    except Fault as exc: value=dict(ok=False,error=dict(code=exc.code,message=str(exc)),data=exc.data,checkpointId=exc.checkpoint)
                    except Exception as exc: value=dict(ok=False,error=dict(code='NATIVE_FAILED',message=str(exc)))
                    finally: cancellations.discard(task_id)
                    completed[call_id]=(fingerprint,value)
                    if len(completed)>128: del completed[next(iter(completed))]
                else: raise Fault('INVALID_REQUEST','Unknown worker method.')
            response=dict(id=call_id,result=value)
        except Exception as exc: response=dict(id=call_id,error=str(exc))
        sys.stdout.write(json.dumps(response,allow_nan=False)+'\n')
        sys.stdout.flush()

if __name__=='__main__': main()
