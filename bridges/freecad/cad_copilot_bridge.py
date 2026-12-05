"""Typed localhost bridge. All CAD API calls run on the FreeCAD GUI thread.

No arbitrary code endpoint is exposed. FreeCAD itself is trusted, not sandboxed.
Pure policy helpers can be imported without FreeCAD installed.
"""
from concurrent.futures import Future, TimeoutError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import hmac
import json
import math
import os
import queue
import re
import shutil
import threading
import uuid

OPERATIONS = ('list_documents', 'get_model_state', 'get_selection',
              'create_mounting_plate', 'set_plate_length', 'validate_plate',
              'export_step', 'create_checkpoint', 'restore_checkpoint')
DEFAULTS = dict(length=100., width=80., thickness=5., holeDiameter=5.5,
                holeOffset=10., cornerRadius=5.)
ALIASES = ('Length', 'Width', 'Thickness', 'HoleDiameter', 'HoleOffset', 'CornerRadius')
_runtime = None


class BridgeError(Exception):
    def __init__(self, code, message, details=None):
        super().__init__(message)
        self.code, self.details = code, details


def require(condition, code, message):
    if not condition:
        raise BridgeError(code, message)


def validate_dimensions(arguments, previous=None):
    require(isinstance(arguments, dict) and not set(arguments) - set(DEFAULTS),
            'INVALID_ARGUMENTS', 'Unknown dimension argument.')
    values = dict(DEFAULTS if previous is None else previous)
    for key, value in arguments.items():
        require(isinstance(value, (int, float)) and not isinstance(value, bool)
                and math.isfinite(value) and 0 < value <= 10000,
                'INVALID_ARGUMENTS', key + ' must be a positive finite number in mm, at most 10000.')
        values[key] = float(value)
    extent = min(values['length'], values['width'])
    radius, offset, diameter = (values[k] for k in ('cornerRadius', 'holeOffset', 'holeDiameter'))
    require(2 * radius < extent and radius <= offset and offset > diameter / 2
            and 2 * offset + diameter < extent, 'INVALID_ARGUMENTS',
            'The holes or fillets do not fit inside this plate.')
    # Check circular-hole clearance from the exact rounded outline near corners.
    if offset < radius:
        require(math.hypot(radius-offset, radius-offset) + diameter/2 < radius,
                'INVALID_ARGUMENTS', 'Hole intersects the corner fillet.')
    return values


def safe_export_path(workspace, filename):
    require(isinstance(filename, str) and re.fullmatch(
        r'[A-Za-z0-9][A-Za-z0-9_.-]{0,100}\.(?:step|stp)', filename, re.I),
        'INVALID_PATH', 'Use a simple STEP filename without directories.')
    require(filename.split('.')[0].upper() not in
            {'CON', 'PRN', 'AUX', 'NUL', *(f'COM{i}' for i in range(1, 10)),
             *(f'LPT{i}' for i in range(1, 10))}, 'INVALID_PATH', 'Reserved Windows filename.')
    root = Path(workspace).resolve(strict=True)
    target = root / filename
    require(not target.exists() and not target.is_symlink(), 'OUTPUT_EXISTS',
            'The output already exists. Choose a new filename.')
    return target


def auth_matches(header, token):
    return isinstance(header, str) and hmac.compare_digest(
        header.encode('utf8'), ('Bearer ' + token).encode('utf8'))


def validate_request(value, session_id):
    require(isinstance(value, dict) and set(value) == {'operation', 'arguments', 'binding', 'taskId'},
            'INVALID_REQUEST', 'Expected operation, arguments, binding and taskId.')
    require(value['operation'] in OPERATIONS, 'NOT_SUPPORTED', 'Unknown operation.')
    require(isinstance(value['arguments'], dict), 'INVALID_REQUEST', 'Arguments must be an object.')
    binding = value['binding']
    require(isinstance(binding, dict) and set(binding) == {'sessionId', 'documentId'}
            and binding['sessionId'] == session_id and isinstance(binding['documentId'], str)
            and 0 < len(binding['documentId']) <= 2048,
            'INVALID_BINDING', 'The request belongs to a different or unavailable CAD session.')
    require(isinstance(value['taskId'], str) and 0 < len(value['taskId']) <= 200,
            'INVALID_REQUEST', 'A task identifier is required.')
    if value['operation'] == 'create_mounting_plate':
        require(binding['documentId'] == '__new__', 'INVALID_BINDING', 'Creation requires New document.')
    elif value['operation'] != 'list_documents':
        require(not binding['documentId'].startswith('__'), 'INVALID_BINDING', 'Select a native document.')
    return value


class GuiDispatcher:
    def __init__(self, qt, callback, parent):
        self.pending = queue.Queue(maxsize=32)
        self.callback, self.busy, self.closed = callback, False, False
        self.timer = qt.QTimer(parent)
        self.timer.timeout.connect(self.tick)
        self.timer.start(15)

    def call(self, operation, request=None):
        require(not self.closed, 'STOPPED', 'Bridge is stopped.')
        future = Future()
        try:
            self.pending.put_nowait((future, operation, request))
        except queue.Full:
            raise BridgeError('BUSY', 'GUI operation queue is full.')
        try:
            return future.result(timeout=150)
        except TimeoutError:
            if future.cancel():
                raise BridgeError('QUEUE_TIMEOUT', 'Queued operation cancelled before execution.')
            raise BridgeError('OUTCOME_UNKNOWN', 'Native operation still running; inspect FreeCAD before retrying.')

    def tick(self):
        if self.busy or self.closed:
            return
        try:
            future, operation, request = self.pending.get_nowait()
        except queue.Empty:
            return
        if not future.set_running_or_notify_cancel():
            return
        self.busy = True
        try:
            future.set_result(self.callback(operation, request))
        except BaseException as exc:
            future.set_exception(exc)
        finally:
            self.busy = False

    def close(self):
        self.closed = True
        self.timer.stop()
        while not self.pending.empty():
            future, _, _ = self.pending.get_nowait()
            future.cancel()


class Backend:
    def __init__(self, app, gui, part, sketcher, workspace):
        self.app, self.gui, self.part, self.sketcher = app, gui, part, sketcher
        self.workspace = Path(workspace).resolve(strict=True)
        self.session_id = 'freecad:' + str(os.getpid()) + ':' + uuid.uuid4().hex[:12]
        self.checkpoint_dir = self.workspace / '.cad-copilot' / 'checkpoints'
        self.checkpoint_dir.mkdir(parents=True, exist_ok=True)
        self.checkpoints = {}

    def documents(self):
        return [dict(id=d.Name, name=d.Label, path=d.FileName)
                for d in self.app.listDocuments().values()]

    @staticmethod
    def keys(args, allowed):
        require(not set(args) - set(allowed), 'INVALID_ARGUMENTS', 'Unknown argument.')

    def dispatch(self, operation, request):
        if operation == 'health':
            return dict(protocolVersion='1.0', id=self.session_id, program='freecad', label='FreeCAD', installed=True,
                        running=True, connected=True, ready=True, capabilities=list(OPERATIONS),
                        version='.'.join(self.app.Version()[:3]), documents=self.documents(),
                        detail='Authenticated GUI-thread bridge ready. Native geometry requires validation.')
        validate_request(request, self.session_id)
        args, binding = request['arguments'], request['binding']
        if operation == 'list_documents':
            self.keys(args, ())
            return dict(documents=self.documents())
        if operation == 'create_mounting_plate':
            return self.create_plate(args)
        doc = self.app.getDocument(binding['documentId'])
        require(doc is not None, 'DOCUMENT_CLOSED', 'The bound document is closed.')
        if operation == 'get_model_state':
            self.keys(args, ())
            return dict(documentId=doc.Name, name=doc.Label,
                        features=[dict(id=o.Name, name=o.Label, type=o.TypeId,
                                       state=[str(s) for s in o.State]) for o in doc.Objects],
                        parameters=self.parameters(doc) if doc.getObject('Parameters') and getattr(doc.getObject('MountingPlate'), 'CADCopilotModel', '') == 'mounting-plate-v1' else None)
        if operation == 'get_selection':
            self.keys(args, ())
            return dict(documentId=doc.Name, selections=[
                dict(objectId=s.Object.Name, subElements=list(s.SubElementNames),
                     pointsMm=[[p.x, p.y, p.z] for p in s.PickedPoints])
                for s in self.gui.Selection.getSelectionEx() if s.Object.Document.Name == doc.Name],
                referenceLifetime='Document topology may change after edits. Re-import selection before reuse.')
        if operation == 'create_checkpoint':
            self.keys(args, ())
            return dict(documentId=doc.Name, checkpointId=self.checkpoint(doc))
        if operation == 'restore_checkpoint':
            self.keys(args, ('checkpointId',))
            return self.restore(doc, args.get('checkpointId'))
        if operation == 'export_step':
            self.keys(args, ('filename',))
            self.plate(doc)
            path = safe_export_path(self.workspace, args.get('filename'))
            descriptor = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            os.close(descriptor)
            try:
                report = self.validate_plate(doc)
                require(report['passed'], 'INVALID_GEOMETRY', 'Validate the plate before exporting.')
                self.part.export([doc.getObject('MountingPlate')], str(path))
                require(path.stat().st_size > 0, 'EXPORT_FAILED', 'STEP output is empty.')
                # Re-import independently to verify the exported solid, dimensions and volume.
                shape = self.part.Shape()
                shape.read(str(path))
                source = doc.getObject('OuterFillet').Shape
                require(shape.isValid() and len(shape.Solids) == 1 and
                        abs(shape.Volume-source.Volume) <= max(1e-4, source.Volume*1e-7),
                        'EXPORT_FAILED', 'STEP round-trip geometry validation failed.')
            except Exception:
                path.unlink(missing_ok=True)
                raise
            return dict(documentId=doc.Name, path=str(path), bytes=path.stat().st_size,
                        verification='STEP re-import: valid single solid and volume comparison')
        self.plate(doc)
        if operation == 'validate_plate':
            self.keys(args, ())
            return self.validate_plate(doc)
        if operation == 'set_plate_length':
            self.keys(args, ('length',))
            require('length' in args, 'INVALID_ARGUMENTS', 'Length is required.')
            values = validate_dimensions(args, self.parameters(doc))
            checkpoint_id = self.checkpoint(doc)
            try:
                doc.getObject('Parameters').set('B1', str(values['length']) + ' mm')
                doc.recompute()
                pocket, fillet = doc.getObject('HolePocket'), doc.getObject('OuterFillet')
                fillet.Base = (pocket, self.vertical_edges(pocket.Shape, values))
                doc.recompute()
                report = self.validate_plate(doc)
                require(report['passed'], 'VALIDATION_FAILED', 'Edited plate failed independent validation.')
                return dict(documentId=doc.Name, checkpointId=checkpoint_id,
                            parameters=values, validation=report)
            except Exception as exc:
                raise BridgeError('MUTATION_FAILED', str(exc),
                                  dict(checkpointId=checkpoint_id, documentId=doc.Name))
        raise BridgeError('NOT_SUPPORTED', 'Operation unavailable.')

    def plate(self, doc):
        marker = doc.getObject('MountingPlate')
        require(marker is not None and getattr(marker, 'CADCopilotModel', '') == 'mounting-plate-v1',
                'UNSUPPORTED_MODEL', 'This operation requires a CAD Copilot mounting plate.')
        for name in ('Parameters', 'MountingPlate', 'BaseSketch', 'PlatePad', 'HoleSketch', 'HolePocket', 'OuterFillet'):
            require(doc.getObject(name) is not None, 'MODEL_CHANGED', 'Required feature is missing: ' + name)

    def checkpoint(self, doc):
        require(callable(getattr(doc, 'saveCopy', None)), 'NOT_SUPPORTED', 'Document.saveCopy unavailable.')
        checkpoint_id = 'checkpoint:' + uuid.uuid4().hex
        destination = self.checkpoint_dir / (uuid.uuid4().hex + '.FCStd')
        result = doc.saveCopy(str(destination))
        require(result is not False and destination.is_file(), 'CHECKPOINT_FAILED', 'No native snapshot was saved; mutation blocked.')
        self.checkpoints[checkpoint_id] = (doc.Name, str(destination), doc.Label)
        return checkpoint_id

    def restore(self, doc, checkpoint_id):
        require(isinstance(checkpoint_id, str) and checkpoint_id in self.checkpoints,
                'CHECKPOINT_NOT_FOUND', 'Checkpoint is unavailable in this bridge session.')
        original_id, snapshot, label = self.checkpoints[checkpoint_id]
        require(original_id == doc.Name, 'INVALID_BINDING', 'Checkpoint belongs to another document.')
        restored_path = self.checkpoint_dir / ('restored-' + uuid.uuid4().hex + '.FCStd')
        with open(snapshot, 'rb') as source, open(restored_path, 'xb') as target:
            shutil.copyfileobj(source, target)
        restored = self.app.openDocument(str(restored_path))
        require(restored is not None and restored.Name != doc.Name, 'RESTORE_FAILED', 'No distinct restored document opened.')
        restored.Label = label + ' (restored)'
        restored.recompute()
        return dict(documentId=restored.Name, previousDocumentId=doc.Name,
                    originalDocumentStillOpen=True, checkpointId=checkpoint_id)

    def parameters(self, doc):
        sheet = doc.getObject('Parameters')
        return {key:float(self.app.Units.Quantity(sheet.get('B'+str(i))).getValueAs('mm').Value)
                for i, key in enumerate(DEFAULTS, 1)}

    @staticmethod
    def dimension(sketch, name, constraint, expression):
        index = sketch.addConstraint(constraint)
        sketch.renameConstraint(index, name)
        sketch.setExpression('Constraints.' + name, expression)

    def create_plate(self, args):
        values = validate_dimensions(args)
        doc = self.app.newDocument('CADCopilotPlate_' + uuid.uuid4().hex[:8])
        doc.Label = 'CAD Copilot mounting plate'
        try:
            checkpoint_id = self.checkpoint(doc)
        except Exception:
            self.app.closeDocument(doc.Name)
            raise
        try:
            sheet = doc.addObject('Spreadsheet::Sheet', 'Parameters')
            for row, (key, alias) in enumerate(zip(DEFAULTS, ALIASES), 1):
                sheet.set('A'+str(row), alias)
                sheet.set('B'+str(row), str(values[key])+' mm')
                sheet.setAlias('B'+str(row), alias)
            body = doc.addObject('PartDesign::Body', 'MountingPlate')
            body.addProperty('App::PropertyString', 'CADCopilotModel')
            body.CADCopilotModel = 'mounting-plate-v1'
            base = body.newObject('Sketcher::SketchObject', 'BaseSketch')
            length, width, thickness, offset = (values[k] for k in ('length', 'width', 'thickness', 'holeOffset'))
            points = [(0,0), (length,0), (length,width), (0,width)]
            for i in range(4):
                a, b = points[i], points[(i+1)%4]
                base.addGeometry(self.part.LineSegment(self.app.Vector(*a,0), self.app.Vector(*b,0)), False)
            for i in range(4):
                base.addConstraint(self.sketcher.Constraint('Coincident',i,2,(i+1)%4,1))
            for i in (0,2):
                base.addConstraint(self.sketcher.Constraint('Horizontal',i))
            for i in (1,3):
                base.addConstraint(self.sketcher.Constraint('Vertical',i))
            base.addConstraint(self.sketcher.Constraint('Coincident',0,1,-1,1))
            self.dimension(base,'PlateLength',self.sketcher.Constraint('Distance',0,length),'Parameters.Length')
            self.dimension(base,'PlateWidth',self.sketcher.Constraint('Distance',1,width),'Parameters.Width')
            doc.recompute()
            pad = body.newObject('PartDesign::Pad','PlatePad')
            pad.Profile = base
            pad.Length = thickness
            pad.setExpression('Length','Parameters.Thickness')
            doc.recompute()
            holes = body.newObject('Sketcher::SketchObject','HoleSketch')
            holes.Placement.Base = self.app.Vector(0,0,thickness)
            holes.setExpression('Placement.Base.z','Parameters.Thickness')
            centers=[(offset,offset),(length-offset,offset),(length-offset,width-offset),(offset,width-offset)]
            expressions=[('Parameters.HoleOffset','Parameters.HoleOffset'),('Parameters.Length - Parameters.HoleOffset','Parameters.HoleOffset'),('Parameters.Length - Parameters.HoleOffset','Parameters.Width - Parameters.HoleOffset'),('Parameters.HoleOffset','Parameters.Width - Parameters.HoleOffset')]
            for i, ((x,y),(xe,ye)) in enumerate(zip(centers,expressions)):
                holes.addGeometry(self.part.Circle(self.app.Vector(x,y,0),self.app.Vector(0,0,1),values['holeDiameter']/2),False)
                self.dimension(holes,f'Hole{i+1}X',self.sketcher.Constraint('DistanceX',i,3,x),xe)
                self.dimension(holes,f'Hole{i+1}Y',self.sketcher.Constraint('DistanceY',i,3,y),ye)
                self.dimension(holes,f'Hole{i+1}Diameter',self.sketcher.Constraint('Diameter',i,values['holeDiameter']),'Parameters.HoleDiameter')
            doc.recompute()
            pocket = body.newObject('PartDesign::Pocket','HolePocket')
            pocket.Profile = holes
            pocket.Type = 1  # Native Through all enumeration.
            doc.recompute()
            fillet = body.newObject('PartDesign::Fillet','OuterFillet')
            fillet.Base = (pocket,self.vertical_edges(pocket.Shape,values))
            fillet.Radius = values['cornerRadius']
            fillet.setExpression('Radius','Parameters.CornerRadius')
            doc.recompute()
            body.Tip = fillet
            for obj in (base,pad,holes,pocket):
                obj.Visibility = False
            fillet.Visibility = True
            report = self.validate_plate(doc)
            require(report['passed'],'VALIDATION_FAILED','Native plate failed independent validation.')
            return dict(documentId=doc.Name,checkpointId=checkpoint_id,parameters=values,validation=report)
        except Exception as exc:
            raise BridgeError('MUTATION_FAILED',str(exc),dict(documentId=doc.Name,checkpointId=checkpoint_id))

    @staticmethod
    def vertical_edges(shape, values):
        names=[]
        for i,edge in enumerate(shape.Edges,1):
            if len(edge.Vertexes)!=2:
                continue
            a,b=[v.Point for v in edge.Vertexes]
            if abs(a.x-b.x)<1e-5 and abs(a.y-b.y)<1e-5 and abs(abs(a.z-b.z)-values['thickness'])<1e-5 and min(abs(a.x),abs(a.x-values['length']))<1e-5 and min(abs(a.y),abs(a.y-values['width']))<1e-5:
                names.append('Edge'+str(i))
        require(len(names)==4,'GEOMETRY_CHANGED','Could not identify exactly four outer vertical fillet edges.')
        return names

    def validate_plate(self, doc):
        self.plate(doc)
        doc.recompute()
        p=self.parameters(doc)
        shape=doc.getObject('OuterFillet').Shape
        require(not shape.isNull(),'INVALID_SHAPE','The final feature has no shape.')
        length,width,thickness,radius,hr,offset=(p['length'],p['width'],p['thickness'],p['cornerRadius'],p['holeDiameter']/2,p['holeOffset'])
        checks=[]
        def check(name,passed,measured,expected,method,tolerance=None):
            checks.append(dict(requirement=name,status='passed' if passed else 'failed',measured=measured,expected=expected,method=method,tolerance=tolerance))
        check('Single valid closed solid',shape.isValid() and shape.isClosed() and len(shape.Solids)==1,dict(valid=shape.isValid(),closed=shape.isClosed(),solids=len(shape.Solids)),dict(valid=True,closed=True,solids=1),'OpenCascade final BRep')
        bb=shape.BoundBox
        for name,actual,expected in [('Length',bb.XLength,length),('Width',bb.YLength,width),('Thickness',bb.ZLength,thickness)]:
            check(name,abs(actual-expected)<=1e-5,actual,expected,'Final BRep bounding box in mm',1e-5)
        expected_volume=(length*width-(4-math.pi)*radius**2-4*math.pi*hr**2)*thickness
        check('Volume',abs(shape.Volume-expected_volume)<=max(1e-4,expected_volume*1e-7),shape.Volume,expected_volume,'Final BRep versus analytic rounded plate minus four holes, mm³')
        cylinders=[]
        for face in shape.Faces:
            surface=face.Surface
            if isinstance(surface,self.part.Cylinder) and abs(abs(surface.Axis.z)-1)<=1e-7:
                cylinders.append(dict(x=surface.Center.x,y=surface.Center.y,radius=surface.Radius,area=face.Area))
        holes=[(offset,offset),(length-offset,offset),(length-offset,width-offset),(offset,width-offset)]
        corners=[(radius,radius),(length-radius,radius),(length-radius,width-radius),(radius,width-radius)]
        matched=set()
        for kind,centers,er,area in [('Hole',holes,hr,2*math.pi*hr*thickness),('Corner',corners,radius,math.pi*radius*thickness/2)]:
            for n,(x,y) in enumerate(centers,1):
                candidates=[(i,c) for i,c in enumerate(cylinders) if abs(c['x']-x)<=1e-5 and abs(c['y']-y)<=1e-5 and abs(c['radius']-er)<=1e-5 and abs(c['area']-area)<=max(1e-4,area*1e-7)]
                check(f'{kind} {n}: radius, position and through depth',len(candidates)==1,[c for _,c in candidates],dict(x=x,y=y,radius=er,area=area),'Measured final cylindrical surface center, radius and area',1e-5)
                matched.update(i for i,_ in candidates)
        check('Four holes and four corner surfaces',len(cylinders)==8 and len(matched)==8,len(cylinders),8,'Final BRep vertical cylindrical surface count')
        for name in ('BaseSketch','HoleSketch'):
            sketch=doc.getObject(name)
            fully=bool(sketch.FullyConstrained)
            check(name+' fully constrained',fully,fully,True,'Native Sketcher FullyConstrained')
        errors=[dict(id=o.Name,state=[str(s) for s in o.State]) for o in doc.Objects if any(str(s).lower() in ('invalid','error','touched') for s in o.State)]
        check('No rebuild errors',not errors,errors,[],'Native object states after recompute')
        checks.append(dict(requirement='Structural strength',status='not_evaluated',method='No load cases, material or structural solver configured.'))
        return dict(documentId=doc.Name,passed=all(c['status']!='failed' for c in checks),checks=checks,parameters=p,cylinders=cylinders)


def make_handler(dispatcher, token, session_id):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*_):
            pass
        def send_json(self,status,value):
            encoded=json.dumps(value,allow_nan=False).encode('utf8')
            self.send_response(status)
            for key,val in [('Content-Type','application/json'),('Content-Length',str(len(encoded))),('Cache-Control','no-store'),('Connection','close')]:
                self.send_header(key,val)
            self.end_headers()
            try:
                self.wfile.write(encoded)
            except (BrokenPipeError,ConnectionResetError):
                pass
            self.close_connection=True
        def authorized(self):
            if not auth_matches(self.headers.get('Authorization'),token):
                self.send_json(401,dict(ok=False,error=dict(code='UNAUTHORIZED',message='Valid bridge token required.')))
                return False
            if self.headers.get('Origin'):
                self.send_json(403,dict(ok=False,error=dict(code='ORIGIN_REJECTED',message='Browser origins are denied.')))
                return False
            return True
        def do_GET(self):
            if not self.authorized():
                return
            if self.path!='/health':
                self.send_json(404,dict(ok=False))
                return
            try:
                self.send_json(200,dict(ok=True,data=dispatcher.call('health')))
            except Exception as exc:
                self.failure(exc)
        def do_POST(self):
            if not self.authorized():
                return
            if self.path!='/execute':
                self.send_json(404,dict(ok=False))
                return
            request=None
            try:
                size=self.headers.get('Content-Length','')
                require(not self.headers.get('Transfer-Encoding') and size.isdigit() and 0<int(size)<=1048576,'INVALID_REQUEST','JSON body must be at most 1 MiB.')
                require(self.headers.get_content_type()=='application/json','INVALID_REQUEST','Content-Type must be application/json.')
                self.connection.settimeout(15)
                body=self.rfile.read(int(size))
                require(len(body)==int(size),'INVALID_REQUEST','Incomplete request body.')
                request=validate_request(json.loads(body.decode('utf8')),session_id)
                data=dispatcher.call(request['operation'],request)
                response=dict(ok=True,data=data)
                if isinstance(data,dict) and data.get('checkpointId'):
                    response['checkpointId']=data['checkpointId']
                self.send_json(200,response)
            except Exception as exc:
                self.failure(exc,request)
        def failure(self,exc,request=None):
            error=dict(code=exc.code if isinstance(exc,BridgeError) else 'CAD_FAILED',message=str(exc)[:1500])
            response=dict(ok=False,error=error)
            if isinstance(exc,BridgeError) and exc.details:
                response['data']=exc.details
                response['checkpointId']=exc.details.get('checkpointId')
            self.send_json(200 if isinstance(request,dict) else 400,response)
    return Handler


def start(workspace=None,token=None,port=9876):
    global _runtime
    require(_runtime is None,'ALREADY_RUNNING','Bridge already running.')
    config_path=Path(__file__).with_name('config.json')
    config=json.loads(config_path.read_text('utf-8-sig')) if config_path.is_file() else {}
    token=token or config.get('token') or os.environ.get('CAD_COPILOT_TOKEN')
    workspace=workspace or config.get('workspace') or os.environ.get('CAD_COPILOT_WORKSPACE')
    port=int(config.get('port',port))
    require(isinstance(token,str) and len(token)>=32,'CONFIGURATION','A secret token of at least 32 characters is required.')
    require(workspace and Path(workspace).is_absolute() and Path(workspace).is_dir(),'CONFIGURATION','An existing absolute workspace is required.')
    require(1024<=port<=65535,'CONFIGURATION','Invalid local port.')
    import FreeCAD as App
    import FreeCADGui as Gui
    import Part
    import Sketcher
    from PySide import QtCore
    main=Gui.getMainWindow()
    require(QtCore.QThread.currentThread()==main.thread(),'GUI_THREAD_REQUIRED','Start from a FreeCAD macro or GUI Python console.')
    backend=Backend(App,Gui,Part,Sketcher,workspace)
    dispatcher=GuiDispatcher(QtCore,backend.dispatch,main)
    try:
        server=ThreadingHTTPServer(('127.0.0.1',port),make_handler(dispatcher,token,backend.session_id))
    except Exception:
        dispatcher.close()
        raise
    server.daemon_threads=True
    thread=threading.Thread(target=server.serve_forever,name='CADCopilotHTTP',daemon=True)
    thread.start()
    _runtime=(server,dispatcher,thread)
    return _runtime


def stop():
    global _runtime
    if _runtime:
        server,dispatcher,_=_runtime
        dispatcher.close()
        server.shutdown()
        server.server_close()
        _runtime=None
