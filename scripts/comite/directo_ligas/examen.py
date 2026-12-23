"""Examen de las 6 ideas de busca.py con partidos POSTERIORES (10-22/12/2026), congeladas antes de mirar.
Para el examen de la candidata E: DESDE=2026-12-23T00:00+00:00. fut.jsonl.gz = líneas de catalogo.jsonl.gz con dep futbol; espn12.jsonl = datos/espn_futbol de biblioteca-viva.
Uso: python3 -I examen.py <dir con fut.jsonl.gz, espn12.jsonl y ops*.gz> <dir salida>"""
import sys,gzip,json,glob,os,re,difflib,unicodedata,subprocess,collections,math
from datetime import datetime
from multiprocessing import Pool
D,O=sys.argv[1:3]; os.makedirs(O,exist_ok=True); INI=datetime.fromisoformat(os.environ.get('DESDE','2026-12-10T12:00+00:00')).timestamp()
def norm(x):
    x=unicodedata.normalize('NFKD',str(x)).encode('ascii','ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+',' ',re.sub(r'\b(fc|cf|afc|sc|ac|cd|club|de|the|fk|sk|if|bk)\b',' ',x)).strip()
def sim(a,b): return 1.0 if a and b and (a==b or a in b or b in a) else difflib.SequenceMatcher(None,a,b).ratio()
def lee(a):
    f,ids=a; out=set()
    for l in gzip.open(f,'rt'):
        t,m,i,s,p,q,_,rol=l.rstrip('\n').split('\t')
        if m in ids and s=='B' and rol=='T': out.add((int(t),m,i,float(p),float(q)))
    return out
if __name__=='__main__':
    es=[json.loads(l) for l in open(D+'/espn12.jsonl')]; P=[]
    for r in es:
        t=datetime.fromisoformat(r['fecha'].replace('Z','+00:00')).timestamp()
        if r['terminado'] and t>=INI and len(r['goles'])==r['gl']+r['gv'] and all(g['min'] is not None for g in r['goles']): P.append((t,r,norm(r['local']),norm(r['visitante'])))
    M={}; ev={}; tipo={'totals':'ft','first_half_totals':'ht','both_teams_to_score':'btts'}
    for l in gzip.open(D+'/fut.jsonl.gz','rt'):
        e=json.loads(l); ms=[m for m in e['m'] if m['mt'] in tipo and (m['l'] is None or m['l'] in(.5,1.5,2.5,3.5))]
        if not ms or e['ini']<INI: continue
        x=re.sub(r'\s+-\s+more markets.*$','',e['t'],flags=re.I); a=re.split(r'\s+vs\.?\s+',x)
        if len(a)!=2: continue
        a,b=norm(a[0]),norm(a[1]); c=[(min(sim(a,l1),sim(b,v1)),r) for t,r,l1,v1 in P if abs(t-e['ini'])<=900]
        c=max(c,key=lambda z:z[0],default=(0,None))
        if c[0]<.6: continue
        r=c[1]; ev[r['id']]=(e['ini'],r)
        for m in ms: M[str(m['id'])]=(r['id'],tipo[m['mt']],m['l'],m['lados'])
    print('partidos ESPN',len(P),'casados',len(ev),'mercados',len(M))
    with Pool(4) as p: R=set().union(*p.map(lee,[(f,set(M)) for f in sorted(glob.glob(D+'/ops*.gz'))]))
    ops=collections.defaultdict(list)
    for t,m,i,p_,q in R: ops[m].append([(t-ev[M[m][0]][0])/60,'o' if (i=='0')==(M[m][3][0] in('Over','Yes')) else 'u',p_,q])
    print('compras reales',len(R),'mercados con compras',len(ops))
    with gzip.open(O+'/espn_totales.jsonl.gz','wt') as f:
        for k,(t,r) in ev.items(): f.write(json.dumps(dict(id=k,ok=True,liga=r['liga'],gl=r['gl'],gv=r['gv'],periodo=2,goles=[[45.05 if re.match(r"45'?\+",g['txt']) else 90.05 if re.match(r"90'?\+",g['txt']) else g['min'],g['equipo'][0]] for g in r['goles']]))+'\n')
    por=collections.defaultdict(list)
    for m,o in ops.items(): por[M[m][0]].append(dict(clase=M[m][1],linea=M[m][2],ops=sorted(o)))
    with gzip.open(O+'/ops_poly_0.jsonl.gz','wt') as f:
        for k,v in por.items(): f.write(json.dumps(dict(id=k,inicio=ev[k][0],mercados=v))+'\n')
    sys.argv=['x',O,'']; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import busca
    import pandas as pd
    d=pd.DataFrame(busca.fich(O+'/ops_poly_0.jsonl.gz'),columns='id ini grupo liga merc lado min est p y'.split()).drop_duplicates(['id','merc','lado','min','est']); d['c']=d.p+.01+.05*d.p*(1-d.p); d['g']=d.y/d.c-1
    def ln(n,x):
        m=x.g.mean() if len(x) else 0; z=m/(x.g.std()/len(x)**.5) if len(x)>2 and x.g.std()>0 else float('nan')
        print(f'{n:58} n {len(x):4} cuota {1/x.p.mean() if len(x) else 0:.2f} acierto {100*x.y.mean() if len(x) else 0:5.1f}% ROI {100*m:+6.1f}% z {z:+.2f}')
    q=lambda merc,mi,es,gr=None: d[(d.merc==merc)&(d.lado=='u')&(d['min']==mi)&(d.est==es)&((d.grupo==gr) if gr else True)]
    L=[('A 0-0 min 66 → Menos 3,5',q('ft3.5',66,'0')),('B 0-0 min 31 → Menos 1,5 en la 1.ª parte',q('ht1.5',31,'0')),('C 0-0 min 51, Asia/África/Oceanía → Menos 2,5',q('ft2.5',51,'0','asia_africa_oceania')),
       ('D 1 gol min 56 → Menos 3,5',q('ft3.5',56,'1')),('E 0-0 min 31, Asia/África/Oceanía → Menos 1,5',q('ft1.5',31,'0','asia_africa_oceania')),('F 3 goles min 86, otras ligas → Menos 3,5',q('ft3.5',86,'3','otras'))]
    for n,x in L: ln(n,x)
    ln('LAS SEIS JUNTAS',pd.concat([x for _,x in L]))
    print('contexto (todas las apuestas en directo):'); ln('  Menos',d[(d.lado=='u')&(d['min']>0)]); ln('  Más',d[(d.lado=='o')&(d['min']>0)])
    z=d[(d.merc=='ht1.5')&(d.lado=='o')&(d.est=='1')]; ln('  1 gol en la 1.ª parte → Más 1,5 en la 1.ª parte',z)
