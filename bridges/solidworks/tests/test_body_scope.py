import sys,unittest
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from body_scope import choose_body
def require(condition,code,message):
    if not condition:raise ValueError(code)
class BodyScopeTests(unittest.TestCase):
    def test_exact_name_or_single_body_only(self):
        a,b=SimpleNamespace(Name='Base'),SimpleNamespace(Name='Lid')
        self.assertIs(choose_body([a],None,require),a)
        self.assertIs(choose_body([a,b],'Lid',require),b)
        for bodies,name,code in [([],None,'NO_SOLID_GEOMETRY'),([a,b],None,'BODY_SCOPE_REQUIRED'),([a,b],'lid','BODY_NOT_FOUND'),([a,a],'Base','BODY_NOT_FOUND')]:
            with self.assertRaisesRegex(ValueError,code):choose_body(bodies,name,require)
if __name__=='__main__':unittest.main()
