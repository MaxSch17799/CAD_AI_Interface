import math
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from plane_measurement import measure_planes

class PlaneMeasurementTests(unittest.TestCase):
    def test_opposing_normals_and_offset(self):
        result=measure_planes([0,0,2],[0,0,0],[0,0,-1],[0,0,20])
        self.assertTrue(result['parallel']);self.assertAlmostEqual(result['separationMm'],20)
    def test_intersecting_planes_and_angle(self):
        result=measure_planes([1,0,0],[0,0,0],[math.cos(math.pi/6),math.sin(math.pi/6),0],[50,0,0])
        self.assertAlmostEqual(result['angleDegrees'],30);self.assertNotIn('separationMm',result)
    def test_parallel_classification_precedes_display_rounding(self):
        result=measure_planes([1,0,0],[0,0,0],[1,.000001,0],[50,0,0])
        self.assertFalse(result['parallel']);self.assertNotIn('separationMm',result)
        self.assertEqual(round(result['angleDegrees'],2),0)
    def test_coplanar_faces_and_invalid_data(self):
        self.assertEqual(measure_planes([0,0,1],[0,0,0],[0,0,1],[100,100,0])['separationMm'],0)
        for normal in ([0,0,0],[float('nan'),0,1],[float('inf'),0,1]):
            with self.assertRaises(ValueError):measure_planes(normal,[0,0,0],[0,0,1],[0,0,1])
