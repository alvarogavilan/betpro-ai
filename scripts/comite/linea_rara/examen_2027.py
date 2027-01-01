"""Examen de BEISBOL_FORMULA con partidos de 2027. Uso: python3 examen_2027.py <carpeta del registro>"""
import glob,json,re,sys,collections,math
R=[json.load(open(f,encoding='utf8')) for f in glob.glob(sys.argv[1]+'/picks/**/beis-*.json',recursive=True)]
otros={r['resolver']['evento'] for r in R if r['id'].endswith(('-raro','-contra','-suma'))}; D=[]; sin=0
dec=lambda a:None if a in(None,'') else (1+100/-float(a) if float(a)<0 else 1+float(a)/100)
for r in R:
    if not r['id'].endswith('-formula'): continue
    m=re.match(r'^(\d+)\D+(\d+)$',str(r.get('marcador') or '')); z=r['resolver']
    if not m: sin+=1; continue
    t=int(m[1])+int(m[2]); q=next((dec(c[2]) for c in z.get('casas') or [] if c[1]==z['total'] and c[2] not in(None,'')),None); D.append((r['inicio'][:10],0 if t==z['total'] else (q or 1.87)-1 if t<z['total'] else -1,z['evento'] in otros,q is None))
def s(x):
    n=len(x)
    if n<2: return f'n {n}'
    m=sum(v[1] for v in x)/n; g=collections.defaultdict(float)
    for v in x: g[v[0]]+=v[1]-m
    e=math.sqrt(sum(v*v for v in g.values())); return f'n {n} ROI {100*m:+.1f}% z {m*n/e if e else 0:.2f} acierta {100*sum(v[1]>0 for v in x)/max(1,sum(v[1]!=0 for v in x)):.0f}%'
print('todas',s(D),'| solo la fórmula',s([v for v in D if not v[2]]),'| sin cuota apuntada (1,87):',sum(v[3] for v in D),'| sin resultado aún:',sin)
