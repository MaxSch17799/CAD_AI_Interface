"""Read-only qualification: separate helpers share the native process lease."""
import json, subprocess, sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'bridges'/'solidworks'))
import pythoncom
from model_worker import Driver, Fault
from cad_lease import cad_lease
pythoncom.CoInitialize()
try:
    driver=Driver(root/'artifacts'/'lease-projects')
    session=driver.probe()
    code="import sys;from pathlib import Path;sys.path.insert(0,str(Path.cwd()/'bridges'/'solidworks'));import pythoncom;pythoncom.CoInitialize();from model_worker import Driver,Fault\ntry: Driver(Path.cwd()/'artifacts'/'lease-projects').probe();print('UNEXPECTED_ADMISSION')\nexcept Fault as e: print(e.code)\nfinally: pythoncom.CoUninitialize()"
    with cad_lease(driver.pid,driver.require_native):
        child=subprocess.run([sys.executable,'-c',code],cwd=root,capture_output=True,text=True,timeout=30)
        assert child.returncode==0 and child.stdout.strip()=='CAD_BUSY',(child.stdout,child.stderr)
    assert driver.probe()['id']==session['id']
    report=dict(passed=True,realSolidworks=True,separateHelperRejectedWhileBusy=True,readProbeSucceededAfterRelease=True,nativeWrites=0)
    (root/'artifacts'/'cad-lease-live.json').write_text(json.dumps(report,indent=2))
    print(json.dumps(report))
finally:pythoncom.CoUninitialize()
