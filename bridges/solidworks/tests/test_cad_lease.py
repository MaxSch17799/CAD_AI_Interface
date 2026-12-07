import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from cad_lease import cad_lease
def require(condition,code,message):
    if not condition:raise ValueError(code)
class Handle:
    def __init__(self):self.closed=False
    def Close(self):self.closed=True
class Api:
    def __init__(self,result):self.result=result;self.releases=0;self.handle=Handle()
    def CreateMutex(self,_,owned,name):self.name=name;return self.handle
    def WaitForSingleObject(self,handle,timeout):return self.result
    def ReleaseMutex(self,handle):self.releases+=1
class CadLeaseTests(unittest.TestCase):
    def test_acquired_and_abandoned_mutexes_release_on_success_or_failure(self):
        for result in (0,128):
            api=Api(result)
            with self.assertRaisesRegex(RuntimeError,'fixture'):
                with cad_lease(123,require,api):raise RuntimeError('fixture')
            self.assertEqual(api.releases,1);self.assertTrue(api.handle.closed)
    def test_busy_or_failed_mutex_starts_nothing_and_closes_its_handle(self):
        for result,code in [(258,'CAD_BUSY'),(0xffffffff,'CAD_LOCK_FAILED')]:
            api=Api(result)
            with self.assertRaisesRegex(ValueError,code):
                with cad_lease(123,require,api):self.fail('Admitted busy CAD')
            self.assertEqual(api.releases,0);self.assertTrue(api.handle.closed)
if __name__=='__main__':unittest.main()
