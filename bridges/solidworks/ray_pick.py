"""Pure decoding of SOLIDWORKS ray results (NORMALS => nine doubles per hit)."""
import math

def nearest_face(points, topology, origin_mm, direction, body_count):
    if len(points) % 9 or len(topology) != len(points)//9 or len(topology)>10000:
        raise ValueError('Native ray result is incomplete or too large.')
    candidates=[]
    origin=[v/1000 for v in origin_mm]
    for i,entity in enumerate(topology):
        row=points[i*9:(i+1)*9]
        if not all(math.isfinite(float(v)) for v in row):
            raise ValueError('Native ray result contains invalid coordinates.')
        body,ray,kind=int(row[0]),int(row[1]),int(row[2])
        if row[0]!=body or row[1]!=ray or not 0<=body<body_count or ray!=0:
            raise ValueError('Native ray result has an invalid body/ray index.')
        distance=sum((row[j+3]-origin[j])*direction[j] for j in range(3))
        if distance < -1e-9:continue
        candidates.append((max(0,distance),i,body,kind,entity))
    if not candidates:return None
    candidates.sort(key=lambda hit:hit[0])
    first=candidates[0]
    # Never look through a front edge, tangent, or vertex to select a back face.
    if first[3]&15 != 1 or first[4] is None:
        raise ValueError('The ray meets an edge or tangent. Click inside the face.')
    if len(candidates)>1 and abs(candidates[1][0]-first[0])<1e-9:
        raise ValueError('Coincident faces make this pick ambiguous. Change the viewing angle.')
    return first
