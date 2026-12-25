# Builds public/lazyroute/rail.json: Dutch railway stations and the track between neighbouring stations.
# Usage: python3 rail.py gtfs-nl.zip public/lazyroute/rail.json   (source: https://gtfs.ovapi.nl/nl/)
import csv, io, json, math, sys, zipfile
from collections import defaultdict
z = zipfile.ZipFile(sys.argv[1])
rows = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), 'utf8'))
raw = lambda n: io.TextIOWrapper(z.open(n), 'utf8')
rail = {r['route_id'] for r in rows('routes.txt') if r['route_type'] == '2'}
stop, name, proper = {}, {}, {}
for s in rows('stops.txt'):
    if s['location_type'] == '1' and s['stop_code']: proper[s['stop_code']] = s['stop_name']
    if s['zone_id'].startswith('IFF:') and float(s['stop_lat']) > 40:      # some foreign platforms have no position
        c = s['zone_id'][4:]; stop[s['stop_id']] = c, float(s['stop_lon']), float(s['stop_lat'])
        name.setdefault(c, (s['stop_name'], float(s['stop_lon']), float(s['stop_lat'])))
one = {}                                            # one trip per shape and route is enough
for t in rows('trips.txt'):
    if t['route_id'] in rail and t['shape_id']: one.setdefault((t['shape_id'],), t['trip_id'])
trip = {v: k[0] for k, v in one.items()}
f = raw('stop_times.txt'); h = next(csv.reader([f.readline()])); iT, iQ, iS = h.index('trip_id'), h.index('stop_sequence'), h.index('stop_id')
seq = defaultdict(list)
for l in f:
    p = l.split(',')
    if p[iT] in trip: seq[p[iT]].append((int(p[iQ]), p[iS]))
want = set(trip.values()); shape = defaultdict(list)
f = raw('shapes.txt'); h = f.readline().strip().split(','); a, b, c, d = (h.index(k) for k in ('shape_id', 'shape_pt_sequence', 'shape_pt_lon', 'shape_pt_lat'))
for l in f:
    p = l.strip().split(',')
    if p[a] in want: shape[p[a]].append((int(p[b]), float(p[c]), float(p[d])))
KX = math.cos(math.radians(52.2))
def near(pts, x, y, start):
    best, bi = 1e9, start
    for i in range(start, len(pts)):
        q = ((pts[i][0] - x) * KX) ** 2 + (pts[i][1] - y) ** 2
        if q < best: best, bi = q, i
    return bi, math.sqrt(best) * 111000
def simplify(p, tol):
    if len(p) < 3: return p
    (x0, y0), (x1, y1) = p[0], p[-1]; dx, dy = (x1 - x0) * KX, y1 - y0; L = math.hypot(dx, dy); m, mi = 0, 0
    for i in range(1, len(p) - 1):
        ex, ey = (p[i][0] - x0) * KX, p[i][1] - y0
        q = abs(ex * dy - ey * dx) / L if L else math.hypot(ex, ey)
        if q > m: m, mi = q, i
    return [p[0], p[-1]] if m < tol else simplify(p[:mi + 1], tol)[:-1] + simplify(p[mi:], tol)
seg, off = {}, 0
for t, s in seq.items():
    pts = [(x, y) for _, x, y in sorted(shape[trip[t]])]; s = [stop[i] for _, i in sorted(s) if i in stop]; at = 0
    for A, B in zip(s, s[1:]):
        if len(pts) < 2: break
        i, d1 = near(pts, A[1], A[2], at); j, d2 = near(pts, B[1], B[2], i)
        if d1 > 500 or d2 > 500 or j <= i: off += 1; continue
        at = i
        k = (A[0], B[0]); r = (B[0], A[0])
        if A[0] != B[0] and k not in seg and r not in seg: seg[k] = simplify(pts[i:j + 1], 25 / 111000)
out = {'stations': {c: [proper.get(c, name[c][0]), round(name[c][1], 4), round(name[c][2], 4)] for c in sorted(name)},
       'track': {a + '-' + b: [round(v * 1e4) for q in p for v in q] for (a, b), p in sorted(seg.items())}}
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(trip), 'patterns', len(out['stations']), 'stations', len(seg), 'segments', off, 'unplaced', sum(len(p) for p in seg.values()), 'points')
