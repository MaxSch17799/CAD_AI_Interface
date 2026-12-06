"""Cooperative read budget; native COM calls still have an outer deadline."""
import time


def native_read_budget(require, cancelled, seconds=90, clock=time.monotonic):
    started = clock()
    def check():
        require(not cancelled(), 'CANCELLED', 'Native preview cancelled; the model is unchanged.')
        require(clock() - started < seconds, 'VIEW_TIME_LIMIT',
                'The full 3D preview exceeded its 90-second reading budget. The CAD connection is retained; native dimensions and inspection remain available. A complex preview needs progressive loading.')
    return check
