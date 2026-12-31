"""Parte C. Smarkets «Player to be carded» frente a DraftKings (mismo partido y jugador) y liquidez. Uso: smarkets.py <dir tarj_mercado>"""
import sys,gzip,json,unicodedata,re,numpy as np
D=sys.argv[1]; nz=lambda s:re.sub('[^a-z ]','',unicodedata.normalize('NFD',s.lower()).encode('ascii','ignore').decode()); 
S=json.load(open(D+'/smk.json')); B={}
for c,n,ini,fa,vol,co in S: B.setdefault((c,n,ini),[]).append((fa,vol,co))
def res(L):
    b=np.array([x['back'] for x in L if x['back'] and x['lay']],float); l=np.array([x['lay'] for x in L if x['back'] and x['lay']],float); return f'jugadores con las dos caras {len(b)} · horquilla mediana {np.median(l/b-1):.0%}' if len(b) else 'sin dos caras'
for lg in sorted({k[0] for k in B}): u=[min(v,key=lambda z:z[0]) for k,v in B.items() if k[0]==lg]; L=[x for z in u for x in z[2]]; v=[x['vb'] for x in L if x['back']]; print(lg,'partidos',len(u),'· volumen mediano £',round(np.median([z[1] for z in u])),'· máximo',round(max(z[1] for z in u)),'· dinero en la mejor compra: mediana £',round(np.median(v)) if v else 0,'(',len(v),'de',len(L),'con precio) ·',res(L)); s=[sum(1/x['back'] for x in L if x['back'])]
P={}
for l in gzip.open(D+'/prox.gz','rt'):
    d=json.loads(l); o={p['a']:p['current']['over'] for p in d['ps'] if p['k']=='To Receive a Card' and p.get('a')}
    if o: P[d['n'],d['f'][:10]]=(d['ev'],d['l'],o)
N={}
import glob
for f in ['/home/user/ag_datos/ideas/sus.gz',*glob.glob(D+'/hist_*.gz')]:
    for l in gzip.open(f,'rt'):
        for x in json.loads(l)['j']: N[x[0]]=nz(x[1])
r=[]; ap=lambda s:s.split()[-1]
al={'nottm forest':'nottingham','man utd':'manchester united','man city':'manchester city','leeds':'leeds'}
for (n,f),(ev,l,o) in P.items():
    for (c,m,ini),v in B.items():
        if ini[:10]!=f or not any(al.get(nz(q),nz(q)).split()[0] in nz(n) for q in m.split(' vs ')): continue
        if sum(al.get(nz(q),nz(q)) .split()[0] in nz(n) for q in m.split(' vs '))<2: continue
        co=min(v,key=lambda z:z[0])[2]; T={nz(x['n']):x for x in co}
        for a,q in o.items():
            k=N.get(a); x=k and (T.get(k) or next((y for t,y in T.items() if ap(t)==ap(k) and t[0]==k[0]),None))
            if x: r.append((q,x['back'] or np.nan,x['lay'] or np.nan,l))
r=[z for z in r]; q,b,l=np.array([z[:3] for z in r],float).T if r else (np.array([]),)*3; print('\ncruce con DraftKings (30/12):',len(r),'jugadores')
k=~np.isnan(b); print('compra Smarkets / cuota DK: mediana',np.round(np.median(b[k]/q[k]),2),'· mejor en Smarkets',round((b[k]>q[k]).mean(),2),'n',k.sum()); print('  a cuota DK',[(lo,hi,round(float(np.median((b/q)[k&(q>=lo)&(q<hi)])),2),int((k&(q>=lo)&(q<hi)).sum())) for lo,hi in((2,4),(4,6),(6,20))])
k&=~np.isnan(l)&(l/b<1.35); mid=2/(1/b+1/l); mid=1/((1/b+1/l)/2); print('con horquilla < 35 %: n',k.sum(),'· probabilidad DK / probabilidad media Smarkets',round(float((1/q[k]).sum()/(1/mid[k]).sum()),2)) if k.sum() else None
