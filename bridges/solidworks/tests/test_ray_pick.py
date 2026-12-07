import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from ray_pick import nearest_face

def row(body,z,kind=1):return [body,0,kind,0,0,z,0,0,1]
class RayPickTests(unittest.TestCase):
    def test_sorts_forward_native_hits_and_converts_mm(self):
        hit=nearest_face(row(1,.01)+row(0,.02)+row(0,.04),['far','near','behind'],[0,0,30],[0,0,-1],2)
        self.assertEqual(hit[4],'near')
        self.assertAlmostEqual(hit[0],.01)
        self.assertIsNone(nearest_face(row(0,.04),['behind'],[0,0,30],[0,0,-1],1))
    def test_rejects_occluded_back_face_at_front_edge(self):
        with self.assertRaisesRegex(ValueError,'edge or tangent'):
            nearest_face(row(0,.02,4)+row(0,.01),['edge','back'],[0,0,30],[0,0,-1],1)
    def test_rejects_invalid_and_coincident_topology(self):
        for pts,top in [(row(0,.01)[:-1],['f']),(row(1,.01),['f']),(row(0,float('nan')),['f']),(row(0,.01),[])]:
            with self.assertRaises(ValueError):nearest_face(pts,top,[0,0,30],[0,0,-1],1)
        with self.assertRaisesRegex(ValueError,'Coincident'):
            nearest_face(row(0,.01)+row(1,.01),['a','b'],[0,0,30],[0,0,-1],2)
