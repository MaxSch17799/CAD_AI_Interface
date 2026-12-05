import importlib.util
from pathlib import Path
import tempfile
import unittest

spec=importlib.util.spec_from_file_location('bridge',Path(__file__).resolve().parents[1]/'cad_copilot_bridge.py')
bridge=importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


class PolicyTests(unittest.TestCase):
    def request(self,operation='validate_plate',document='Plate'):
        return dict(operation=operation,arguments={},taskId='task',binding=dict(sessionId='freecad:123',documentId=document))

    def test_exact_session_binding(self):
        with self.assertRaises(bridge.BridgeError):
            bridge.validate_request(self.request(),'freecad:456')

    def test_creation_requires_new_document(self):
        bridge.validate_request(self.request('create_mounting_plate','__new__'),'freecad:123')
        with self.assertRaises(bridge.BridgeError):
            bridge.validate_request(self.request('create_mounting_plate'),'freecad:123')
        with self.assertRaises(bridge.BridgeError):
            bridge.validate_request(self.request(document='__new__'),'freecad:123')

    def test_no_code_endpoint(self):
        with self.assertRaises(bridge.BridgeError):
            bridge.validate_request(self.request('execute_python'),'freecad:123')

    def test_authentication(self):
        self.assertTrue(bridge.auth_matches('Bearer '+'a'*64,'a'*64))
        for bad in (None,'bearer '+'a'*64,'Bearer wrong','Bearer Ä'):
            self.assertFalse(bridge.auth_matches(bad,'a'*64))

    def test_nonfinite_and_boolean_dimensions(self):
        for value in (float('nan'),float('inf'),True,-1,'100'):
            with self.subTest(value=value),self.assertRaises(bridge.BridgeError):
                bridge.validate_dimensions(dict(length=value))

    def test_acceptance_and_followup(self):
        initial=bridge.validate_dimensions(bridge.DEFAULTS)
        edited=bridge.validate_dimensions(dict(length=120),initial)
        self.assertEqual(edited['length'],120)
        self.assertEqual(initial['length'],100)
        for key in ('width','thickness','holeDiameter','holeOffset','cornerRadius'):
            self.assertEqual(edited[key],initial[key])

    def test_invalid_pattern(self):
        for args in (dict(length=20),dict(holeDiameter=25),dict(cornerRadius=41),dict(code='unsafe')):
            with self.subTest(args=args),self.assertRaises(bridge.BridgeError):
                bridge.validate_dimensions(args)

    def test_export_containment_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            self.assertEqual(bridge.safe_export_path(root,'plate.step'),root/'plate.step')
            for name in ('../plate.step','sub/plate.step',r'C:\plate.step','plate.FCStd','CON.step','plate.step:stream',None):
                with self.subTest(name=name),self.assertRaises(bridge.BridgeError):
                    bridge.safe_export_path(root,name)
            (root/'existing.step').write_text('user data')
            with self.assertRaises(bridge.BridgeError):
                bridge.safe_export_path(root,'existing.step')
            self.assertEqual((root/'existing.step').read_text(),'user data')
