"""Resume el censo: una fila por liga. Uso: censo_tabla.py <carpeta de censo_*.gz> <salida.csv>"""
import gzip,json,sys,glob,collections,csv
D=collections.defaultdict(list)
for f in glob.glob(sys.argv[1]+'/censo_*.gz'):
    for l in gzip.open(f,'rt'): r=json.loads(l); D[r['s'],r['l']].append(r)
F=[]
for (s,l),R in D.items():
    v=[r for r in R if r.get('n')]; e=lambda a:round(sum(r['n']*r.get(a,0)/r['m'] for r in v if r['m']))
    d=lambda a:min([r['y'] for r in v if r.get(a)],default='')
    casas=collections.Counter()
    for r in v: casas.update(r.get('ca') or {})
    F.append(dict(deporte=s,liga=l,nombre=(v or R)[0].get('nom'),partidos=sum(r['n'] for r in v),est_total=e('to'),total_desde=d('to'),est_total_con_cuota=e('toq'),est_handicap=e('sp'),handicap_desde=d('sp'),est_ganador=e('ml'),ganador_desde=d('ml'),est_con_apertura=e('ap'),casas=' '.join(k.replace(' ','_') for k,_ in casas.most_common(3) if k),corte=min([r['corte'] for r in R if 'corte' in r],default='')))
F.sort(key=lambda r:-(max(r['est_total'],r['est_ganador'],r['est_handicap'])*1e6+r['partidos']))
w=csv.DictWriter(open(sys.argv[2],'w'),F[0].keys()); w.writeheader(); w.writerows(F)
g=[r for r in F if r['est_total'] or r['est_handicap'] or r['est_ganador']]
print('ligas',len(F),'con partidos',sum(r['partidos']>0 for r in F),'con alguna cuota',len(g),'con >=300',sum(max(r['est_total'],r['est_ganador'],r['est_handicap'])>=300 for r in g))
print(collections.Counter(r['deporte'] for r in F),'\ncon cuota',collections.Counter(r['deporte'] for r in g))
for r in g: print(r['deporte'][:10],r['liga'],r['partidos'],'T',r['est_total'],r['total_desde'],r['est_total_con_cuota'],'H',r['est_handicap'],'G',r['est_ganador'],r['ganador_desde'],r['casas'][:50],r['corte'])
