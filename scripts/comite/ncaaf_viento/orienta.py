"""Eje largo (0-180° desde el norte) de cada estadio, casando el nombre con OpenStreetMap. No mira resultados. Uso: orienta.py <sedes.json> <osm.json> <orient NFL.json,...> <salida ejes.json>"""
import sys,json,re,math,unicodedata,difflib
S=json.load(open(sys.argv[1])); O=json.load(open(sys.argv[2])); base=lambda s:re.sub(r'\s+',' ',re.sub(r'\(.*?\)|[^a-z0-9 ]',' ',unicodedata.normalize('NFKD',s.lower().replace('&',' and ').replace('-',' ')).encode('ascii','ignore').decode())).strip(); lim=lambda s:re.sub(r'\s+',' ',re.sub(r'\b(stadium|field|the|at|memorial|and|complex|bowl|university|of)\b',' ',re.sub(r'\(.*?\)|[^a-z0-9 ]',' ',unicodedata.normalize('NFKD',s.lower().replace('&',' and ').replace('-',' ')).encode('ascii','ignore').decode()))).strip()
def km(a,b,c,d): return math.hypot((a-c)*111.2,(b-d)*111.2*math.cos(math.radians(a)))
def rect(g):   # largo, ancho y rumbo del rectángulo mínimo; relleno
    la,lo=sum(p[0] for p in g)/len(g),sum(p[1] for p in g)/len(g); P=[((b-lo)*111200*math.cos(math.radians(la)),(a-la)*111200) for a,b in g]; m=None
    for i in range(len(P)-1):
        t=math.atan2(P[i+1][1]-P[i][1],P[i+1][0]-P[i][0]); c,s=math.cos(t),math.sin(t); X=[x*c+y*s for x,y in P]; Y=[-x*s+y*c for x,y in P]; w,h=max(X)-min(X),max(Y)-min(Y)
        if m is None or w*h<m[0]: m=(w*h,w,h,t)
    a,w,h,t=m; t+=0 if w>=h else math.pi/2; ar=abs(sum(P[i][0]*P[i-1][1]-P[i-1][0]*P[i][1] for i in range(len(P))))/2
    return max(w,h),min(w,h),(90-math.degrees(t))%180,ar/max(a,1),la,lo
C=[]
for c in {c['id']:c for c in O['campos']}.values():
    if len(c['g'])<4: continue
    L,W,r,f,la,lo=rect(c['g']); am='american' in (c['s'] or '')
    if f>.85 and 85<=L<=(150 if am else 135) and 40<=W<=90 and L/W>=(1.25 if am else 1.3): C.append((la,lo,r,L,W,am))
E={}; no=[]
ALIAS={'3619':'Arizona Stadium','3666':'Cajun Field','3715':'FAU Stadium','3754':'SHI Stadium','3835':'Gaylord Family - Oklahoma Memorial Stadium','3895':'Rice Stadium','3910':'Darrell K Royal-Texas Memorial Stadium'}   # mismo estadio con otro nombre
def parecido(a,b):
    if not lim(a): return 1. if base(a)==base(b) else 0
    a,b=lim(a),lim(b)
    if not a or not b: return 0
    A,B=set(a.split()),set(b.split()); return max(difflib.SequenceMatcher(None,a,b).ratio(),.95 if A<=B or B<=A else 0)
for sid,noms,hn,la,lo,est,n in S:
    K=[(max(parecido(x,y) for x in noms+([ALIAS[sid]] if sid in ALIAS else []) for y in e['n']),e) for e in O['estadios'] if e['n'] and e['p'][0] and km(la,lo,*e['p'])<17]; K=sorted((k for k in K if k[0]>=.8),key=lambda k:-k[0]); ok=None
    for q,e in K:
        z=sorted((not c[5],km(*e['p'],c[0],c[1])*1000,c) for c in C if km(*e['p'],c[0],c[1])<.13)
        if z: ok=(q,e,z); break
    if ok:
        q,e,z=ok; rs=[c[2] for a,_,c in z]; dif=max(min(abs(r-rs[0]),180-abs(r-rs[0])) for r in rs)
        if dif<=15 or not z[0][0]: E[sid]=dict(eje=round(z[0][2][2],1),n=noms[-1],osm=e['n'][0],q=round(q,2),d=round(z[0][1]),lat=round(z[0][2][0],5),lon=round(z[0][2][1],5),am=z[0][2][5],L=round(z[0][2][3]),W=round(z[0][2][4])); continue
    no.append((n,noms[-1],hn,[e['n'][0] for _,e in K[:2]]))
print('sedes con eje',len(E),'de',len(S),'· partidos',sum(s[6] for s in S if s[0] in E),'de',sum(s[6] for s in S),'· americano',sum(v['am'] for v in E.values()))
for f in sys.argv[3].split(','):
    for k,v in json.load(open(f)).items():
        e=v.get('elegido') if isinstance(v,dict) else None
        if e and e['dist']<=150: E[k]=dict(eje=e['rumbo'],n=k)
        elif isinstance(v,dict) and v.get('candidatos'):
            c=sorted((x for x in v['candidatos'] if x['tags'].get('leisure')=='pitch' and 95<=x['largo']<=150 and 45<=x['ancho']<=85 and x['dist']<=150),key=lambda x:('football' not in (x['tags'].get('sport') or ''),x['dist']))
            if c: E[k]=dict(eje=c[0]['rumbo'],n=k)
json.dump(E,open(sys.argv[4],'w'),ensure_ascii=False); no.sort(reverse=True); print('sin eje (más partidos):'); [print(' ',x) for x in no[:35]]
import collections; print('rumbos cada 30°',dict(sorted(collections.Counter(int(v['eje']//30*30) for v in E.values()).items())))
