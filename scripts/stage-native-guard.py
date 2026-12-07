"""Capture/restore the user's open native documents around an isolated stage fixture."""
import json, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridges'/'solidworks'))
import pythoncom
from model_worker import Driver, binding

mode, report_path = sys.argv[1:3]
report_path = Path(report_path).resolve()
root = Path(__file__).resolve().parents[1]
assert report_path.parent == root/'artifacts'
pythoncom.CoInitialize()
try:
    driver = Driver(root/'artifacts'/'staged-guard-readonly')
    driver.probe()
    def documents():
        return {m.GetTitle(): dict(path=m.GetPathName(), stamp=int(m.GetUpdateStamp()), modified=bool(m.GetSaveFlag())) for m in driver.documents.values()}
    if mode == 'capture':
        active = binding.wrap(driver.session._sw.ActiveDoc,driver.session._mod.IModelDoc2)
        report_path.write_text(json.dumps(dict(documents=documents(),active=active.GetTitle() if active else None),indent=2))
    elif mode == 'cleanup':
        saved = json.loads(report_path.read_text())
        for raw in saved.get('fixturePaths',[]):
            path = Path(raw).resolve()
            fixture_parent = path.parent.parent.parent.parent
            if fixture_parent.name == 'workspace': fixture_parent = fixture_parent.parent
            assert path.parent.name == 'exports' and fixture_parent.parent == root/'artifacts' and fixture_parent.name.startswith(('staged-native-','staged-ui-')),path
            assert path.name.startswith('Staged_Qualification-') and path.suffix.lower() == '.sldprt'
            matches = [m for m in driver.documents.values() if m.GetPathName() and Path(m.GetPathName()).resolve() == path]
            for model in matches:
                assert not model.GetSaveFlag(),'Synthetic fixture not clean; retained for inspection.'
                driver.session._sw.CloseDoc(model.GetTitle())
        driver.refresh()
        assert documents() == saved['documents'],'Existing native documents changed.'
        if saved['active']:driver.session._sw.ActivateDoc3(saved['active'],False,2,0)
        saved['userDocumentsUnchanged'] = True
        report_path.write_text(json.dumps(saved,indent=2))
        print('PASS: existing native documents unchanged; only saved synthetic fixtures closed.')
    else: raise ValueError('capture or cleanup')
finally: pythoncom.CoUninitialize()
