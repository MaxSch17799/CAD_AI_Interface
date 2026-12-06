import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from native_read_budget import native_read_budget


class Fault(Exception): pass


def require(condition, code, message):
    if not condition: raise Fault(code)


class NativeReadBudgetTests(unittest.TestCase):
    def test_slow_read_returns_a_native_budget_failure_before_transport_deadline(self):
        tick = [500]
        check = native_read_budget(require, lambda: False, clock=lambda: tick[0])
        tick[0] += 89
        check()
        tick[0] += 1
        with self.assertRaisesRegex(Fault, 'VIEW_TIME_LIMIT'): check()

    def test_cancellation_stops_at_the_next_native_boundary(self):
        cancelled = [False]
        check = native_read_budget(require, lambda: cancelled[0])
        check()
        cancelled[0] = True
        with self.assertRaisesRegex(Fault, 'CANCELLED'): check()
