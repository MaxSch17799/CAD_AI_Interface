"""Project-scoped native working files and immutable revisions. No COM dependencies."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import tempfile
import uuid

FOLDERS={'working':'exports','revision':'exports/.revisions','checkpoint':'exports/.checkpoints'}
def utc_now(): return datetime.now(timezone.utc).isoformat()
def valid_id(value):
    if value!='local' and (not isinstance(value,str) or str(uuid.UUID(value))!=value): raise ValueError('Invalid project/asset identifier.')
    return value

class ProjectFiles:
    def __init__(self,workspace,project_id):
        self.project_id=valid_id(project_id)
        self.workspace=Path(workspace).resolve(strict=True)
        self.root=self.workspace/project_id
        self.ensure(self.root)
        for folder in FOLDERS.values(): self.ensure(self.root/folder)
        self.manifest=self.root/'assets.json'
    @staticmethod
    def ensure(path):
        if path.resolve()!=path: raise ValueError('Directory redirects outside its configured location.')
        path.mkdir(parents=True,exist_ok=True)
        if not path.is_dir() or path.resolve(strict=True)!=path: raise ValueError('Invalid project directory.')
    def path(self,filename,kind,required=True):
        if kind not in FOLDERS or not isinstance(filename,str): raise ValueError('Invalid asset location.')
        relative=PurePosixPath(filename)
        if relative.as_posix()!=filename or relative.parent.as_posix()!=FOLDERS[kind] or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,180}\.sldprt',relative.name,re.I) or '\\' in filename or ':' in filename:
            raise ValueError('Invalid native asset filename.')
        path=self.root.joinpath(*relative.parts)
        if self.root.resolve(strict=True)!=self.root or path.resolve(strict=required)!=path: raise ValueError('Asset path was redirected.')
        if (required or path.exists()) and (not path.is_file() or path.stat().st_nlink!=1): raise ValueError('Asset is not an independent regular file.')
        return path
    @staticmethod
    def fingerprint(path):
        digest=hashlib.sha256()
        with Path(path).open('rb') as stream:
            before=os.fstat(stream.fileno())
            for block in iter(lambda:stream.read(1024*1024),b''):digest.update(block)
            after=os.fstat(stream.fileno())
        current=Path(path).stat()
        identify=lambda s:(s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns)
        if identify(before)!=identify(after) or identify(after)!=identify(current) or current.st_nlink!=1: raise ValueError('File changed while being verified.')
        if not current.st_size: raise ValueError('Native file is empty.')
        return digest.hexdigest(),current.st_size
    def read(self):
        if self.root.resolve(strict=True)!=self.root: raise ValueError('Project directory was redirected.')
        if not self.manifest.exists():return []
        if self.manifest.resolve(strict=True)!=self.manifest:raise ValueError('Manifest was redirected.')
        data=json.loads(self.manifest.read_text(encoding='utf-8'))
        if not isinstance(data,dict) or data.get('version')!=1 or data.get('projectId')!=self.project_id or not isinstance(data.get('files'),list): raise ValueError('Invalid project manifest.')
        files=data['files']
        for item in files:
            if not isinstance(item,dict):raise ValueError('Invalid asset record.')
            for key in ('id','modelId'):valid_id(item.get(key))
            self.path(item.get('filename'),item.get('kind'),False)
            if not isinstance(item.get('sha256'),str) or not re.fullmatch('[0-9a-f]{64}',item['sha256']) or type(item.get('bytes'))!=int or item['bytes']<=0:raise ValueError('Invalid asset fingerprint.')
            if not isinstance(item.get('label'),str) or len(item['label'])>200 or not isinstance(item.get('createdAt'),str):raise ValueError('Invalid asset metadata.')
        if len({x['id'] for x in files})!=len(files) or len({x['filename'].casefold() for x in files})!=len(files):raise ValueError('Duplicate native asset.')
        return files
    def write(self,files):
        descriptor,temporary=tempfile.mkstemp(prefix='.assets-',suffix='.tmp',dir=self.root)
        try:
            with os.fdopen(descriptor,'w',encoding='utf-8',newline='\n') as stream:
                json.dump(dict(version=1,projectId=self.project_id,files=files),stream,indent=2,allow_nan=False)
                stream.write('\n');stream.flush();os.fsync(stream.fileno())
            os.replace(temporary,self.manifest)
        finally:Path(temporary).unlink(missing_ok=True)
    def register(self,path,kind,model_id=None,label='',source_asset_id=None):
        files=self.read()
        filename=Path(path).relative_to(self.root).as_posix()
        path=self.path(filename,kind)
        previous=next((x for x in files if x['filename'].casefold()==filename.casefold()),None)
        if previous and kind!='working':raise ValueError('Immutable asset is already registered.')
        model_id=model_id or (previous['modelId'] if previous else str(uuid.uuid4()))
        valid_id(model_id)
        if previous and previous['modelId']!=model_id:raise ValueError('Working file belongs to another model.')
        digest,size=self.fingerprint(path)
        item=dict(id=previous['id'] if previous else str(uuid.uuid4()),modelId=model_id,filename=filename,kind=kind,label=str(label)[:200],createdAt=previous['createdAt'] if previous else utc_now(),sha256=digest,bytes=size)
        if source_asset_id:item['sourceAssetId']=valid_id(source_asset_id)
        self.write([x for x in files if x['id']!=item['id']]+[item])
        return item
    def find_path(self,path):
        try:filename=Path(path).relative_to(self.root).as_posix()
        except ValueError:return None
        return next((x for x in self.read() if x['filename'].casefold()==filename.casefold()),None)
    def resolve(self,asset_id,model_id=None):
        valid_id(asset_id)
        item=next((x for x in self.read() if x['id']==asset_id),None)
        if not item or (model_id and item['modelId']!=model_id):raise ValueError('Asset is outside this project/model.')
        path=self.path(item['filename'],item['kind'])
        if item['kind']!='working':
            digest,size=self.fingerprint(path)
            if (digest,size)!=(item['sha256'],item['bytes']):raise ValueError('Recovery file integrity check failed; the saved revision has changed.')
        return item,path
    def list(self,model_id=None,kinds=None):
        output=[]
        for item in self.read():
            if model_id and item['modelId']!=model_id or kinds and item['kind'] not in kinds:continue
            row=dict(item)
            try:self.resolve(item['id']);row['available']=True
            except (OSError,ValueError) as exc:row['available']=False;row['unavailableReason']=str(exc)
            output.append(row)
        return output
