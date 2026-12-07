import sys, unittest
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from revision_guard import guard_revision, revision

def require(condition, code, message):
    if not condition: raise ValueError(code + ': ' + message)

class RevisionGuardTests(unittest.TestCase):
    def test_revision_and_configuration_are_independent_preconditions(self):
        model = SimpleNamespace(GetUpdateStamp=lambda: 7, ConfigurationManager=SimpleNamespace(ActiveConfiguration=SimpleNamespace(Name='Default')))
        guard_revision(model, {'expectedUpdateStamp':7,'expectedConfiguration':'Default'}, require)
        for request in [{'expectedUpdateStamp':6}, {'expectedUpdateStamp':7,'expectedConfiguration':'Other'}]:
            with self.assertRaisesRegex(ValueError,'PLAN_STALE'): guard_revision(model, request, require)
        guard_revision(model, {}, require)
        self.assertEqual(revision(model),(7,'Default'))
    def test_unavailable_configuration_does_not_match_expected(self):
        model = SimpleNamespace(GetUpdateStamp=lambda: 7, ConfigurationManager=SimpleNamespace(ActiveConfiguration=None))
        with self.assertRaisesRegex(ValueError,'PLAN_STALE'): guard_revision(model, {'expectedConfiguration':'Default'}, require)
