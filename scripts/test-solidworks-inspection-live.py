"""Read-only qualification against an already-open part; starts no AI turn.
Run with the configured SOLIDWORKS Python runtime. Does not create/open/save
native documents, change selections, accept plans or alter user project data.
"""
import argparse
import json
import math
from pathlib import Path
import sys
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'bridges' / 'solidworks'))
import pythoncom
from model_worker import Driver, binding

parser = argparse.ArgumentParser()
parser.add_argument('--contains', default='')
parser.add_argument('--kinds', default='faces,edges,dimensions')
parser.add_argument('--limit', type=int, default=5)
options = parser.parse_args()
root = Path(__file__).resolve().parents[1]
pythoncom.CoInitialize()
try:
    driver = Driver(root / 'artifacts' / 'inspection-live-workspace')
    session = driver.probe()
    candidates = [d for d in session['documents'] if d['kind'] == 'part' and options.contains.lower() in d['name'].lower()]
    if not candidates:
        raise RuntimeError('Open a matching native part first; this runner will not open or create one.')
    document = candidates[0]
    model = driver.documents[document['id']]

    def fingerprint():
        part = binding.wrap(model, driver.session._mod.IPartDoc)
        bodies = [binding.wrap(b, driver.session._mod.IBody2) for b in part.GetBodies2(0, False) or ()]
        active = binding.wrap(driver.session._sw.ActiveDoc, driver.session._mod.IModelDoc2)
        return (model.GetTitle(), model.GetPathName(), int(model.GetUpdateStamp()), bool(model.GetSaveFlag()),
                model.ConfigurationManager.ActiveConfiguration.Name, tuple(float(b.GetMassProperties(1.0)[3]) for b in bodies),
                active.GetTitle() if active is not None else None)

    before = fingerprint()
    project_id = str(uuid.uuid4())
    results = []

    def read(args):
        start = time.monotonic()
        result = driver.execute(dict(operation='inspect_geometry', arguments=args, binding=dict(sessionId=session['id'], documentId=document['id']), taskId=str(uuid.uuid4()), projectId=project_id))
        assert result['ok'], result
        data = result['data']
        assert data['readOnly'] and data['updateStamp'] == before[2]
        results.append(dict(kind=args['kind'], count=data.get('count'), hasMore=data.get('hasMore'), durationMs=round((time.monotonic()-start)*1000)))
        return data

    for kind in options.kinds.split(','):
        first = read(dict(kind=kind, limit=options.limit))
        assert len(first[kind]) <= options.limit
        if first['hasMore']:
            second = read(dict(kind=kind, limit=options.limit, offset=first['nextOffset'], updateStamp=first['updateStamp'], configuration=first['configuration']))
            key = 'name' if kind == 'dimensions' else 'index'
            assert not ({v[key] for v in first[kind]} & {v[key] for v in second[kind]})
    after = fingerprint()
    volumes_match = len(before[5]) == len(after[5]) and all(math.isclose(a, b, rel_tol=1e-12, abs_tol=1e-15) for a, b in zip(before[5], after[5]))
    if after[:5] != before[:5] or after[6:] != before[6:] or not volumes_match:
        fields = ['title', 'path', 'updateStamp', 'saveFlag', 'configuration', 'bodyVolumes', 'activeDocument']
        changed = {field: dict(before=before[i], after=after[i]) for i, field in enumerate(fields) if before[i] != after[i] and field not in ('title', 'path', 'activeDocument')}
        print(json.dumps(dict(changedFields=[field for i, field in enumerate(fields) if before[i] != after[i]], changes=changed, reads=results)))
        raise AssertionError('Native state changed during read-only qualification.')
    report = dict(passed=True, realSolidworks=True, modelUnchanged=True, activeDocumentUnchanged=True, aiTurnsStarted=0, reads=results)
    (root / 'artifacts' / 'inspection-live.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report))
finally:
    pythoncom.CoUninitialize()
