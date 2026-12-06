"""Resolve immutable project STEP references. No network, paths or executable input."""
import hashlib
import json
from pathlib import Path
import re
import uuid

def resolve_step(workspace, project_id, asset_id):
    if str(uuid.UUID(project_id))!=project_id or str(uuid.UUID(asset_id))!=asset_id:
        raise ValueError('Invalid reference identifier.')
    root=Path(workspace)/project_id/'references'
    if root.resolve(strict=True)!=root: raise ValueError('Reference directory was redirected.')
    manifest=root/'references.json'
    if manifest.resolve(strict=True)!=manifest or manifest.stat().st_size>1024*1024: raise ValueError('Invalid reference manifest.')
    assets=json.loads(manifest.read_text(encoding='utf-8'))
    if not isinstance(assets,list) or len(assets)>200: raise ValueError('Invalid reference manifest.')
    asset=next((a for a in assets if a.get('id')==asset_id),None)
    if not asset or asset.get('kind')!='step' or asset.get('filename')!=asset_id+'.step': raise ValueError('STEP reference not found in this project.')
    path=root/asset['filename']
    if path.resolve(strict=True)!=path or not path.is_file() or path.stat().st_nlink!=1: raise ValueError('Invalid reference path.')
    if not 0<path.stat().st_size<=30*1024*1024 or path.stat().st_size!=asset.get('bytes'): raise ValueError('STEP reference exceeds 30 MiB or changed size.')
    data=path.read_bytes()
    if hashlib.sha256(data).hexdigest()!=asset.get('sha256'): raise ValueError('Reference hash changed.')
    text=data.decode('utf-8',errors='replace')
    if not text.lstrip().startswith('ISO-10303-21;') or not text.rstrip().endswith('END-ISO-10303-21;'): raise ValueError('Invalid STEP envelope.')
    entities=re.sub(r"/\*.*?\*/|'(?:''|[^'])*'",'',text,flags=re.S)
    if re.search(r'\b(NEXT_ASSEMBLY_USAGE_OCCURRENCE|ASSEMBLY_COMPONENT_USAGE|CONTEXT_DEPENDENT_SHAPE_REPRESENTATION|MAPPED_ITEM)\s*\(',entities,re.I) or len(re.findall(r'\bPRODUCT\s*\(',entities,re.I))!=1:
        raise ValueError('Only a standalone single-product STEP is supported. Assembly structure cannot be flattened implicitly.')
    return asset,path
