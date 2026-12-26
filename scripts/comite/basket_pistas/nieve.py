"""Nieve (mm), mínima y lluvia por pabellón y día, estaciones GHCN de la NOAA a ≤ 30 km. En GitHub Actions. Uso: nieve.py <sedes.json> <salida.csv.gz>"""
import sys, json, gzip, csv, io, math, zipfile, re, unicodedata, collections, statistics, urllib.request
S = json.load(open(sys.argv[1])); UA = {'User-Agent': 'betpro-biblioteca/1.0'}
op = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=300)
nz = lambda s: re.sub(r'[^a-z]', '', unicodedata.normalize('NFD', (s or '').lower().replace('saint ', 'st ').replace('st. ', 'st ').replace('mt. ', 'mount ')).encode('ascii', 'ignore').decode())
G = {}
for l in zipfile.ZipFile(io.BytesIO(op('https://download.geonames.org/export/dump/cities500.zip').read())).read('cities500.txt').decode().splitlines():
    c = l.split('\t')
    if c[8] in ('US', 'CA'):
        k = (nz(c[1]), c[10] if c[8] == 'US' else 'CA'); p = int(c[14] or 0)
        for n in {c[1], c[2]}:
            k = (nz(n), c[10] if c[8] == 'US' else 'CA')
            if p >= G.get(k, (0, 0, -1))[2]: G[k] = (float(c[4]), float(c[5]), p)
CA = {'ON', 'QC', 'BC', 'AB', 'MB'}; P = {}
for i, ciu, est in S:
    g = G.get((nz(ciu), 'CA' if est in CA else est))
    if g: P[i] = g[:2]
print('pabellones', len(S), 'con coordenadas', len(P), 'sin', [x for x in S if x[0] not in P][:25], flush=True)
def km(a, b): p = math.pi / 180; h = math.sin((b[0] - a[0]) * p / 2) ** 2 + math.cos(a[0] * p) * math.cos(b[0] * p) * math.sin((b[1] - a[1]) * p / 2) ** 2; return 12742 * math.asin(math.sqrt(h))
E = []
for l in op('https://noaa-ghcn-pds.s3.amazonaws.com/ghcnd-stations.txt').read().decode().splitlines():
    if l[:2] in ('US', 'CA'): E.append((l[:11], float(l[12:20]), float(l[21:30])))
cer = collections.defaultdict(list); lugar = collections.defaultdict(list)
for i, g in P.items(): lugar[g].append(i)
L = list(lugar)
rej = collections.defaultdict(list)
for j, g in enumerate(L): 
    for a in (-1, 0, 1):
        for b in (-1, 0, 1): rej[(round(g[0]) + a, round(g[1]) + b)].append(j)
for e, a, b in E:
    for j in rej.get((round(a), round(b)), ()):
        if km(L[j], (a, b)) <= 30: cer[e].append(j)
print('lugares', len(L), 'estaciones', len(cer), flush=True)
with gzip.open(sys.argv[2], 'wt') as f:
    f.write('sede,fecha,nieve,tmin,prcp,n\n')
    for y in range(2007, 2027):
        A = collections.defaultdict(lambda: {'SNOW': [], 'TMIN': [], 'PRCP': []})
        with gzip.open(op(f'https://noaa-ghcn-pds.s3.amazonaws.com/csv.gz/by_year/{y}.csv.gz'), 'rt') as r:
            for l in r:
                c = l.split(',', 7)
                if c[0] in cer and c[2] in ('SNOW', 'TMIN', 'PRCP') and c[1][4:6] in ('01', '02', '03', '04', '10', '11', '12') and not c[5]:
                    for j in cer[c[0]]: A[(j, c[1])][c[2]].append(int(c[3]))
        md = lambda v, d=1: '' if not v else round(statistics.median(v) / d, 1)
        for (j, d), v in sorted(A.items()):
            for i in lugar[L[j]]: f.write(f"{i},{d},{md(v['SNOW'])},{md(v['TMIN'], 10)},{md(v['PRCP'], 10)},{len(v['SNOW'])}\n")
        print(y, len(A), flush=True)
