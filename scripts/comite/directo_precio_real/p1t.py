import gzip,json,glob,sys,collections
D=sys.argv[1]; E={}
for l in gzip.open(D+'/espn_totales.jsonl.gz','rt'):
    r=json.loads(l)
    if r.get('ok'): E[r['id']]=r
X={'o':[],'u':[]}; vistos=set(); est=0; con=0
for f in sorted(glob.glob(D+'/ops_poly_*')):
    for l in gzip.open(f,'rt'):
        e=json.loads(l); r=E.get(e['id'])
        if not r or e['id'] in vistos: continue
        vistos.add(e['id']); g=sorted((float(x[0]),x[1]) for x in r['goles'] if x and x[0] is not None)
        if len(g)!=int(r['gl'])+int(r['gv']): continue
        h=[x[0] for x in g if x[0]<46]
        # estado P1T: en algún minuto 22-26 hay 2 goles, el último hace ≥5 min (sin duda de marcador)
        m0=next((m for m in range(22,27) if sum(x<=m for x in h)==2 and h[1]<=m-5),None)
        if m0 is None: continue
        est+=1; y=len(h)>=3
        M=[m for m in e['mercados'] if m['clase']=='ht' and m['linea']==2.5]
        if not M: continue
        sig=h[2] if y else 99; vio=False
        for lado in 'ou':
            # primera compra real entre m0+3 (retraso típico) y +7; se deja de mirar 1 min antes del 3.er gol NO (sería trampa): se marca aparte
            o=[x for x in M[0]['ops'] if x[1]==lado and x[3]>=1 and m0+3<=x[0]<=m0+7]
            if o:
                p=o[0][2]; gol=y and sig+3<=o[0][0]+.5
                if gol: continue      # el gol ya había caído cuando se hizo la compra: el estado ya no era de 2 goles
                X[lado].append((e['inicio'],p,y if lado=='o' else not y,m0)); vio=True
        con+=vio
print('partidos en el estado',est,'con alguna compra real',con)
def ln(n,V):
    if len(V)<8: print(n,'n',len(V)); return
    c=[p+.01+.05*p*(1-p) for _,p,_,_ in V]; g=[(w-k)/k for (_,_,w,_),k in zip(V,c)]; m=sum(g)/len(g); sd=(sum((x-m)**2 for x in g)/len(g))**.5
    print(f"{n:34} n {len(V):4} cuota media {1/(sum(v[1] for v in V)/len(V)):.2f} acierta {sum(v[2] for v in V)/len(V):.1%} ROI {m:+.1%} z {m/sd*len(g)**.5:+.2f}")
ln('MÁS 2,5 1ª parte',X['o'])
for a in(1.8,1.9,1.95,2.05,2.15): ln(f'  solo si paga ≥ {a}',[v for v in X['o'] if 1/v[1]>=a])
ln('MENOS 2,5 1ª parte',X['u'])
for a in(1.9,2.0,2.1,2.3): ln(f'  solo si paga ≥ {a}',[v for v in X['u'] if 1/v[1]>=a])
for k in('o','u'):
    v=sorted(X[k]); q=len(v)//2; ln(k+' 1.ª mitad',v[:q]); ln(k+' 2.ª mitad',v[q:])
