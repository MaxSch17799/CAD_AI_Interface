"""One CAD Copilot native reader/writer per SOLIDWORKS process across helpers."""
from contextlib import contextmanager
from functools import wraps

@contextmanager
def cad_lease(pid, require, api=None):
    if api is None:
        import win32event as api
    require(type(pid) is int and pid>0,'CAD_LOCK_FAILED','Invalid native process identity.')
    handle=api.CreateMutex(None,False,'Local\\CADCopilot-SOLIDWORKS-'+str(pid))
    acquired=False
    try:
        result=api.WaitForSingleObject(handle,0)
        require(result in (0,128),'CAD_BUSY' if result==258 else 'CAD_LOCK_FAILED','Another CAD Copilot helper has a native operation in progress. Wait for it to settle; no operation was started.')
        acquired=True
        yield
    finally:
        if acquired:api.ReleaseMutex(handle)
        handle.Close()

def native_serialized(method):
    @wraps(method)
    def wrapped(self,*args,**kwargs):
        with cad_lease(self.pid,self.require_native):
            return method(self,*args,**kwargs)
    return wrapped
