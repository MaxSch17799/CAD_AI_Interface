"""Bounded native display meshes and revision-scoped topology references.
No files, exports, active-document lookup, or arbitrary dispatch are exposed.
"""
import datetime
import math
import json
import uuid
import pythoncom
from win32com.client import VARIANT
from solidworks_mcp import binding
from plane_measurement import measure_planes
from native_read_budget import native_read_budget
from ray_pick import nearest_face

def dot(a,b):return sum(x*y for x,y in zip(a,b))
def cross(a,b):return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
def unit(v):
    length=math.hypot(*v)
    if length<1e-12:raise ValueError('Degenerate native vector.')
    return [x/length for x in v]
def identity(model):return model._oleobj_.QueryInterface(pythoncom.IID_IUnknown)
def transform_values(values,frame,normals=False):
    rotation,shift,scale=frame
    output=[]
    for i in range(0,len(values),3):
        p=values[i:i+3]
        out=[dot(row,p)*(1/scale if normals else scale)+(0 if normals else shift[j]*1000) for j,row in enumerate(rotation)]
        output.extend(unit(out) if normals else out)
    return output

class NativeView:
    MAX_TRIANGLES=50000
    MAX_EDGES=5000
    MAX_FACES=2000
    def __init__(self,session,require):
        self.s,self.require=session,require
        self.cache={}
        self.refs={}

    def configuration(self,model):
        current=model.ConfigurationManager.ActiveConfiguration
        return current.Name if current else None

    def remember(self,model,stamp,entity,kind,metadata,snapshot,configuration):
        extension=binding.wrap(model.Extension,self.s._mod.IModelDocExtension)
        raw=bytes(extension.GetPersistReference3(entity))
        self.require(bool(raw),'REFERENCE_UNAVAILABLE','Native topology has no persistent reference.')
        key=kind+':'+uuid.uuid4().hex
        self.refs[key]=dict(model=model,stamp=stamp,configuration=configuration,raw=raw,kind=kind,metadata=metadata,snapshot=snapshot)
        return key

    def resolve(self,model,reference,kind=None):
        record=self.refs.get(reference)
        self.require(record and identity(record['model'])==identity(model),'STALE_SELECTION','This pick belongs to another document or a previous connection. Refresh the 3D view and select again.')
        self.require(int(model.GetUpdateStamp())==record['stamp'],'STALE_SELECTION','The native model changed after this pick. Refresh the 3D view and select again.')
        self.require(self.configuration(model)==record['configuration'],'STALE_SELECTION','The native configuration changed after this pick. Refresh the 3D view and select again.')
        self.require(kind is None or record['kind']==kind,'INVALID_REFERENCE','The selected topology has the wrong type.')
        extension=binding.wrap(model.Extension,self.s._mod.IModelDocExtension)
        result=extension.GetObjectByPersistReference3(VARIANT(pythoncom.VT_ARRAY|pythoncom.VT_UI1,list(record['raw'])))
        entity,code=result if isinstance(result,tuple) else (result,0)
        self.require(entity is not None and code==0,'STALE_SELECTION','Native topology is no longer available. Refresh and select again.')
        return entity,record

    def inspect(self,model,document_id,reference):
        entity,record=self.resolve(model,reference)
        return dict(documentId=document_id,reference=reference,updateStamp=record['stamp'],configuration=record['configuration'],snapshotId=record['snapshot'],topology=record['kind'],**record['metadata'])

    def pick_face(self,model,document_id,args,cancelled=lambda:False):
        check=native_read_budget(self.require,cancelled)
        check()
        previous=self.cache.get(document_id)
        self.require(previous and int(model.GetType())==1 and identity(previous['model'])==identity(model) and previous['data']['snapshotId']==args['snapshotId'], 'STALE_SELECTION','This preview is no longer current. Refresh the view before picking.')
        stamp,configuration=previous['stamp'],previous['configuration']
        self.require(int(model.GetUpdateStamp())==stamp and self.configuration(model)==configuration,'STALE_SELECTION','The model or configuration changed. Refresh the view before picking.')
        origin=args['origin'];direction=args['direction']
        self.require(len(origin)==len(direction)==3 and all(math.isfinite(v) and abs(v)<=1e7 for v in origin) and all(math.isfinite(v) for v in direction) and abs(math.hypot(*direction)-1)<.001,'INVALID_ARGUMENTS','Invalid camera ray.')
        direction=unit(direction)
        bodies=list(binding.wrap(model,self.s._mod.IPartDoc).GetBodies2(0,False) or ())
        self.require(0<len(bodies)<=100,'VIEW_TOO_LARGE','Native picking supports up to 100 solid bodies.')
        extension=binding.wrap(model.Extension,self.s._mod.IModelDocExtension)
        # Native geometry query only: no SelectByRay/ClearSelection/activation/view changes.
        count=int(extension.RayIntersections(VARIANT(pythoncom.VT_ARRAY|pythoncom.VT_DISPATCH,bodies),VARIANT(pythoncom.VT_ARRAY|pythoncom.VT_R8,[v/1000 for v in origin]),VARIANT(pythoncom.VT_ARRAY|pythoncom.VT_R8,direction),3,0.,0.0000001,True))
        self.require(0<=count<=10000,'VIEW_TOO_LARGE','Native ray returned too many intersections.')
        points=list(model.GetRayIntersectionsPoints() or ()) if count else []
        topology=list(model.GetRayIntersectionsTopology() or ()) if count else []
        check()
        self.require(len(topology)==count,'INVALID_MESH','Native ray topology is incomplete.')
        try:hit=nearest_face(points,topology,origin,direction,len(bodies))
        except ValueError as exc:self.require(False,'AMBIGUOUS_PICK',str(exc))
        self.require(int(model.GetUpdateStamp())==stamp and self.configuration(model)==configuration,'STALE_SELECTION','The model changed during picking. Refresh the view.')
        if hit is None:return dict(snapshotId=args['snapshotId'],face=None)
        _,_,bi,_,entity=hit
        face=binding.wrap(entity,self.s._mod.IFace2)
        positions=[round(float(v)*1000,6) for v in face.GetTessTriangles(True) or ()]
        self.require(0<len(positions)<=self.MAX_TRIANGLES*9 and len(positions)%9==0 and all(math.isfinite(v) and abs(v)<=1e7 for v in positions),'MESH_UNAVAILABLE','The picked face cannot be highlighted within the preview limits.')
        frame=self.frame(face,positions)
        feature=None
        try:feature=binding.wrap(face.GetFeature(),self.s._mod.IFeature).Name
        except Exception:pass
        metadata=dict(label='Picked face',bodyId='body:'+str(bi),kind='planar' if frame else 'curved',areaMm2=float(face.GetArea())*1e6,solidBodyCount=len(bodies))
        if frame:metadata['frame']=frame
        if feature:metadata['feature']=feature;metadata['label']=feature+' face'
        raw=bytes(extension.GetPersistReference3(entity))
        existing=next((key for key,record in self.refs.items() if record['snapshot']==args['snapshotId'] and record['kind']=='face' and record['raw']==raw),None)
        self.require(len(self.refs)<8000 or existing,'VIEW_TOO_LARGE','Too many captured picks. Refresh the view.')
        key=existing or self.remember(model,stamp,entity,'face',metadata,args['snapshotId'],configuration)
        check()
        self.resolve(model,key,'face')
        data=dict(snapshotId=args['snapshotId'],face=dict(id=key,positions=positions,**metadata))
        self.require(len(json.dumps(data))<=7000000,'VIEW_TOO_LARGE','Picked-face geometry exceeds the preview transport limit.')
        return data

    def measure(self,model,document_id,args):
        first,second=args['first'],args['second']
        self.require(first!=second,'DIFFERENT_FACES_REQUIRED','Select two different native planar faces.')
        planes=[]
        for reference in (first,second):
            entity,record=self.resolve(model,reference,'face')
            face=binding.wrap(entity,self.s._mod.IFace2)
            surface=binding.wrap(face.GetSurface(),self.s._mod.ISurface)
            self.require(surface.IsPlane(),'PLANAR_FACE_REQUIRED','Plane measurement requires two native planar faces.')
            planes.append((list(face.Normal),[float(v)*1000 for v in surface.PlaneParams[3:6]]))
        result=measure_planes(*planes[0],*planes[1])
        # Reject a configuration/rebuild that changed while either plane was read.
        self.resolve(model,first,'face');self.resolve(model,second,'face')
        return dict(documentId=document_id,firstReference=first,secondReference=second,updateStamp=record['stamp'],configuration=record['configuration'],readOnly=True,**result)

    def frame(self,face,positions):
        surface=binding.wrap(face.GetSurface(),self.s._mod.ISurface)
        if not surface.IsPlane():return None
        normal=unit(list(face.Normal))
        params=surface.PlaneParams
        root=[v*1000 for v in params[3:6]]
        box=face.GetBox()
        center=[(box[i]+box[i+3])*500 for i in range(3)]
        distance=dot([a-b for a,b in zip(center,root)],normal)
        origin=[a-distance*b for a,b in zip(center,normal)]
        preferred=[1.,0.,0.] if abs(normal[0])<0.9 else [0.,1.,0.]
        u=unit([a-dot(preferred,normal)*b for a,b in zip(preferred,normal)])
        return dict(origin=origin,normal=normal,u=u,v=unit(cross(normal,u)))

    def snapshot(self,model,document_id,cancelled=lambda:False,progress=lambda message:None,detail='auto'):
        check=native_read_budget(self.require,cancelled)
        previous=self.cache.get(document_id)
        previous_refs={key:row for key,row in self.refs.items() if identity(row['model'])==identity(model)}
        try:return self._snapshot(model,document_id,check,progress,detail)
        except Exception:
            self.refs={key:row for key,row in self.refs.items() if identity(row['model'])!=identity(model)}
            self.cache.pop(document_id,None)
            if detail=='detailed' and previous and previous['stamp']==int(model.GetUpdateStamp()) and previous['configuration']==self.configuration(model):
                self.cache[document_id]=previous
                self.refs.update(previous_refs)
            raise

    def _snapshot(self,model,document_id,check=lambda:None,progress=lambda message:None,detail='auto'):
        check()
        assembly=int(model.GetType())==2
        self.require(int(model.GetType()) in (1,2),'MODEL_VIEW_REQUIRED','Select a native part or assembly for the 3D view.')
        stamp=int(model.GetUpdateStamp())
        configuration=self.configuration(model)
        previous=self.cache.get(document_id)
        self.require(detail in ('auto','overview','detailed'),'INVALID_ARGUMENTS','Unknown preview detail.')
        if not assembly and previous and previous['stamp']==stamp and previous['configuration']==configuration and identity(previous['model'])==identity(model) and not (detail=='detailed' and previous['data'].get('detail')=='overview'):return previous['data']
        # A new snapshot replaces all picks for this document, never retargeting old tokens.
        self.refs={key:row for key,row in self.refs.items() if identity(row['model'])!=identity(model)}
        snapshot='mesh:'+uuid.uuid4().hex
        faces,edges,bodies,warnings=[],[],[],[]
        triangle_count=0
        edge_point_count=0
        if assembly:
            native=[]
            asm=binding.wrap(model,self.s._mod.IAssemblyDoc)
            for comp in self.s._nested_components(self.s._components(asm)):
                if comp.GetChildren():continue
                suppression=int(comp.GetSuppression2())
                if suppression!=2:
                    if suppression!=0:warnings.append('Unresolved/lightweight components are omitted. Resolve them in SOLIDWORKS to display their geometry; no files were loaded automatically.')
                    continue
                frame=self.s._frame(comp)
                self.require(abs(frame[2])>1e-12,'INVALID_TRANSFORM','A component has a degenerate native transform.')
                native.extend((body,comp.Name2,frame) for body in self.s._solid_bodies(comp))
        else:native=[(body,None,None) for body in binding.wrap(model,self.s._mod.IPartDoc).GetBodies2(0,False) or ()]
        self.require(len(native)<=100,'VIEW_TOO_LARGE','The model exceeds the preview body limit.')
        if not assembly and (detail=='overview' or (detail=='auto' and sum(int(binding.wrap(body,self.s._mod.IBody2).GetFaceCount()) for body,_,_ in native)>80)):
            progress('Reading lightweight whole-part display tessellation…')
            part=binding.wrap(model,self.s._mod.IPartDoc)
            count=int(part.GetTessTriangleCount())
            self.require(0<count<=self.MAX_TRIANGLES,'VIEW_TOO_LARGE','The native display mesh exceeds 50,000 triangles or is unavailable.')
            raw=list(part.GetTessTriangles(True) or ())
            check()
            self.require(len(raw)==count*9,'INVALID_MESH','Whole-part display triangles are incomplete.')
            positions=[round(float(v)*1000,6) for v in raw]
            self.require(all(math.isfinite(v) and abs(v)<=1e7 for v in positions),'INVALID_MESH','Native mesh contains invalid coordinates.')
            self.require(int(model.GetUpdateStamp())==stamp and self.configuration(model)==configuration,'STALE_SELECTION','The model changed during preview. Refresh the view.')
            face_id='view:'+uuid.uuid4().hex
            data=dict(snapshotId=snapshot,documentId=document_id,updateStamp=stamp,configuration=configuration,readAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),units='mm',detail='overview',bounds=dict(min=[min(positions[i::3]) for i in range(3)],max=[max(positions[i::3]) for i in range(3)]),faces=[dict(id=face_id,bodyId='body:overview',label='Whole-part preview',kind='overview',areaMm2=0,positions=positions)],edges=[],bodies=[dict(id='body:overview',label='Complete part preview',faceIds=[face_id],edgeIds=[])],triangleCount=count,source='SOLIDWORKS whole-part display tessellation',warnings=['Lightweight preview combines all solid bodies. Click a face for exact native selection. Edge selection and per-body visibility require Load detailed geometry. This display mesh is not a geometry measurement.'])
            self.require(len(json.dumps(data))<=7000000,'VIEW_TOO_LARGE','The native preview exceeds the 7 MB transport-safe limit.')
            if document_id not in self.cache and len(self.cache)>=3:
                retired=self.cache.pop(next(iter(self.cache)))['data']['snapshotId']
                self.refs={key:row for key,row in self.refs.items() if row['snapshot']!=retired}
            self.cache[document_id]=dict(stamp=stamp,configuration=configuration,model=model,data=data)
            return data
        for bi,(dispatch,component,transform) in enumerate(native):
            check()
            progress('Reading native preview body '+str(bi+1)+'/'+str(len(native))+'…')
            body=binding.wrap(dispatch,self.s._mod.IBody2)
            body_id='body:'+str(bi)
            row=dict(id=body_id,label=(component+' / ' if component else '')+(body.Name or 'Solid '+str(bi+1)),faceIds=[],edgeIds=[])
            if component:row['component']=component
            for fi,raw_face in enumerate(body.GetFaces() or ()):
                check()
                if fi%10==0:progress('Reading native preview faces: '+str(len(faces))+' complete…')
                self.require(len(faces)<self.MAX_FACES,'VIEW_TOO_LARGE','The model exceeds the preview face limit.')
                face=binding.wrap(raw_face,self.s._mod.IFace2)
                positions=list(face.GetTessTriangles(True) or ())
                self.require(positions and len(positions)%9==0,'MESH_UNAVAILABLE','Native display tessellation is missing for a face. Rebuild the model in SOLIDWORKS and refresh.')
                triangle_count+=len(positions)//9
                self.require(triangle_count<=self.MAX_TRIANGLES,'VIEW_TOO_LARGE','The complete native mesh exceeds 50,000 triangles; simplify the selected part before previewing it.')
                positions=[round(float(v)*1000,6) for v in positions]
                if transform:positions=[round(v,6) for v in transform_values(positions,transform)]
                self.require(all(math.isfinite(v) and abs(v)<=1e7 for v in positions),'INVALID_MESH','Native mesh contains invalid coordinates.')
                normals=list(face.GetTessNorms() or ())
                if transform and len(normals)==len(positions):normals=transform_values(normals,transform,True)
                frame=self.frame(face,positions)
                if transform and frame:
                    frame=dict(origin=transform_values(frame['origin'],transform),normal=transform_values(frame['normal'],transform,True),u=transform_values(frame['u'],transform,True),v=transform_values(frame['v'],transform,True))
                feature=None
                try:feature=binding.wrap(face.GetFeature(),self.s._mod.IFeature).Name
                except Exception:pass
                metadata=dict(label='Face '+str(fi+1),bodyId=body_id,kind='planar' if frame else 'curved',areaMm2=float(face.GetArea())*1e6)
                if transform:metadata['areaMm2']*=transform[2]**2
                if frame:metadata['frame']=frame
                if feature:metadata['feature']=feature
                key='view:'+uuid.uuid4().hex if assembly else self.remember(model,stamp,raw_face,'face',metadata,snapshot,configuration)
                mesh=dict(id=key,positions=positions,**metadata)
                if len(normals)==len(positions) and all(math.isfinite(float(v)) for v in normals):mesh['normals']=[round(float(v),6) for v in normals]
                faces.append(mesh);row['faceIds'].append(key)
            for ei,raw_edge in enumerate(body.GetEdges() or ()):
                check()
                if ei%10==0:progress('Reading native preview edges: '+str(len(edges))+' complete…')
                self.require(len(edges)<self.MAX_EDGES,'VIEW_TOO_LARGE','The model exceeds the preview edge limit.')
                edge=binding.wrap(raw_edge,self.s._mod.IEdge)
                curve=binding.wrap(edge.GetCurve(),self.s._mod.ICurve)
                params=edge.GetCurveParams2()
                try:
                    pts=curve.GetTessPts(0.00005,0.000001,VARIANT(pythoncom.VT_ARRAY|pythoncom.VT_R8,list(params[:3])),VARIANT(pythoncom.VT_ARRAY|pythoncom.VT_R8,list(params[3:6])))
                    points=[round(float(v)*1000,6) for v in pts or ()]
                    if transform:points=[round(v,6) for v in transform_values(points,transform)]
                    self.require(6<=len(points)<=30000 and len(points)%3==0 and all(math.isfinite(v) and abs(v)<=1e7 for v in points),'INVALID_MESH','Native edge tessellation is invalid.')
                except Exception:
                    warnings.append('Some native edge curves could not be displayed; face selection remains available.')
                    continue
                metadata=dict(label='Edge '+str(ei+1),bodyId=body_id,lengthMm=float(curve.GetLength3(params[6],params[7]))*1000)
                if transform:metadata['lengthMm']*=abs(transform[2])
                edge_point_count+=len(points)//3
                self.require(edge_point_count<=200000,'VIEW_TOO_LARGE','The complete native edge mesh exceeds the preview limit.')
                key='view:'+uuid.uuid4().hex if assembly else self.remember(model,stamp,raw_edge,'edge',metadata,snapshot,configuration)
                edges.append(dict(id=key,points=points,**metadata));row['edgeIds'].append(key)
            bodies.append(row)
        self.require(bool(faces),'NO_SOLID_GEOMETRY','The selected part has no solid geometry to display.')
        check()
        bounds=dict(min=[min(min(face['positions'][axis::3]) for face in faces) for axis in range(3)],max=[max(max(face['positions'][axis::3]) for face in faces) for axis in range(3)])
        self.require(int(model.GetUpdateStamp())==stamp,'STALE_SELECTION','The model changed during tessellation. Refresh the view.')
        self.require(self.configuration(model)==configuration,'STALE_SELECTION','The native configuration changed during tessellation. Refresh the view.')
        data=dict(snapshotId=snapshot,documentId=document_id,updateStamp=stamp,configuration=configuration,readAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),units='mm',detail='detailed',bounds=bounds,faces=faces,edges=edges,bodies=bodies,triangleCount=triangle_count,source='SOLIDWORKS native assembly display tessellation (view only)' if assembly else 'SOLIDWORKS native display tessellation',warnings=list(set(warnings)))
        self.require(len(json.dumps(data))<=7000000,'VIEW_TOO_LARGE','The complete native preview exceeds the 7 MB transport-safe limit.')
        self.cache[document_id]=dict(stamp=stamp,configuration=configuration,model=model,data=data)
        while len(self.cache)>3:
            retired=self.cache.pop(next(iter(self.cache)))['data']['snapshotId']
            self.refs={key:row for key,row in self.refs.items() if row['snapshot']!=retired}
        return data

    def sketch(self,model,args):
        entity,record=self.resolve(model,args['reference'],'face')
        face=binding.wrap(entity,self.s._mod.IFace2)
        surface=binding.wrap(face.GetSurface(),self.s._mod.ISurface)
        self.require(surface.IsPlane(),'PLANAR_FACE_REQUIRED','Sketching requires a native planar face, not a triangle on a curved surface.')
        frame=record['metadata']['frame']
        sk=binding.wrap(model.SketchManager,self.s._mod.ISketchManager)
        self.require(sk.ActiveSketch is None,'SKETCH_ALREADY_OPEN','Finish the current native sketch before starting another face feature.')
        def world(uv):return [o+u*uv[0]+v*uv[1] for o,u,v in zip(frame['origin'],frame['u'],frame['v'])]
        profile=args['profile']
        if profile['kind']=='circle':points=[world(profile['center'])]
        else:
            a,b=profile['corner1'],profile['corner2']
            points=[world(p) for p in ([a[0],a[1]],[b[0],a[1]],[b[0],b[1]],[a[0],b[1]])]
        model.ClearSelection2(True)
        self.require(binding.wrap(entity,self.s._mod.IEntity).Select4(False,None),'SELECTION_FAILED','Could not select the exact native face.')
        sketch=self.s._open_face_sketch(sk,'selected planar')
        try:
            coords=[self.s._model_to_sketch_uv(sketch,*(v/1000 for v in p),'selected') for p in points]
            if profile['kind']=='circle':
                circle=self.s._draw_circle(sk,*coords[0],profile['diameter']/2000)
                defined=self.s._define_sketch(sk,circles=[circle])
            else:defined=self.s._define_sketch(sk,self.s._draw_polyline(sk,coords))
            # The true native sketch transform determines outward/reverse, on every orientation.
            offset=[p+n for p,n in zip(points[0],frame['normal'])]
            local=self.s._sketch_coords(sketch,*(v/1000 for v in offset))
            reverse=local[2]<0
        finally:
            model.ClearSelection2(True);sk.InsertSketch(True)
        if args['mode']=='add':return self.s._extrude_sketch(args['depth'],args['name'],defined,reverse=reverse)
        mgr=binding.wrap(model.FeatureManager,self.s._mod.IFeatureManager)
        # Native face sketches normally cut into material; reverse when the actual sketch normal is inverted.
        cut=mgr.FeatureCut4(True,False,reverse,0,0,args['depth']/1000,0.,False,False,False,False,0.,0.,False,False,False,False,False,True,True,False,False,False,0,0.,False,False)
        self.require(cut is not None,'FEATURE_FAILED','The native cut could not intersect the part; inspect the sketch preview and depth.')
        return self.s._with_depth(self.s._finish_feature(cut,args['name'],**defined),args['depth'])
