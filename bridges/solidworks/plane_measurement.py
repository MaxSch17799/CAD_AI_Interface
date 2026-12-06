"""Analytic support-plane measurements, canonical millimetres/degrees."""
import math

def measure_planes(normal_a, point_a, normal_b, point_b):
    vectors=[normal_a,point_a,normal_b,point_b]
    if any(len(v)!=3 or any(not math.isfinite(float(x)) for x in v) for v in vectors):
        raise ValueError('Native plane data must contain finite 3D vectors.')
    def unit(v):
        length=math.hypot(*v)
        if length<1e-12:raise ValueError('Native plane normal is degenerate.')
        return [x/length for x in v]
    a,b=unit(normal_a),unit(normal_b)
    dot=max(0.,min(1.,abs(sum(x*y for x,y in zip(a,b)))))
    cross=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
    angle=math.degrees(math.atan2(math.hypot(*cross),dot))
    tolerance=0.000001
    result=dict(angleDegrees=angle,parallel=angle<=tolerance,angularToleranceDegrees=tolerance,
                method='Native analytic support planes; not minimum face distance or inferred wall thickness.')
    if result['parallel']:result['separationMm']=abs(sum((q-p)*n for p,q,n in zip(point_a,point_b,a)))
    return result
