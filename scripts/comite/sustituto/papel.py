"""Papel automático de mercados de jugadores: cuota DraftKings (ESPN) + modelo por jugador + Sustituto+. Nada va a Telegram.
Regla congelada el 25/12/2026 (ver PROTOCOLO.md). Uso:
  papel.py entrena <espn_dk.jsonl.gz> <historia.jsonl.gz>                   -> escribe pesos.json (solo ENTRENO, hasta 30/09/2026)
  papel.py dia <historia.jsonl.gz> <proximos.jsonl.gz> <registro.jsonl>     -> liquida lo acabado y apunta lo nuevo"""
import sys,os,json,gzip,datetime as dt
D=os.path.dirname(os.path.abspath(__file__)); modo=sys.argv[1]; src=open(D+'/modelo.py').read(); UM=1.05
if modo=='entrena':
    sys.argv=['',sys.argv[2],sys.argv[3]]; exec(src.split("if len(sys.argv)>3: R=R[")[0]); W={}
    for mk,d in R[(R.cual=='current')&(R.per=='E')].groupby('mk'):
        if len(d)<300: continue
        X=np.column_stack([lg(1/d.o),lg(d.pA),d.resto,d.t==1,d.nh.clip(upper=8)/8]); m=LogisticRegression(C=1,max_iter=500).fit(X,d.A); W[mk]=[round(float(x),6) for x in [m.intercept_[0],*m.coef_[0]]]
    json.dump(W,open(D+'/pesos.json','w'),indent=1,ensure_ascii=False); print(W); sys.exit()
hist,prox,reg=sys.argv[2:5]; sys.argv=['','',hist]; exec(src[:src.index("MM={ev:")]); W=json.load(open(D+'/pesos.json')); lg=lambda p:np.log(np.clip(p,.005,.995)/(1-np.clip(p,.005,.995)))
P=[json.loads(l) for l in open(reg)] if os.path.exists(reg) else []; por={ev:(J,cam) for f,ev,J,cam in M}; CO={v[0]:v[1] for v in MK.values()}; liq=0
for p in P:
    if p.get('r') is not None or p['ev'] not in por: continue
    J,cam=por[p['ev']]; x=J.get(p['a']); liq+=1
    if not x: p['r']='nula'; continue
    c=CO[p['mk']]; q=g(x,c); s=J.get(cam[p['a']][0]) if p['a'] in cam else None; p['tit']=x[4]; p['solo']=int(q>=p['t']); p['r']=int(q>=p['t'] or (x[4]==1 and s is not None and g(s,c)>=p['t']))
ya={(p['ev'],p['a'],p['mk'],p['t']) for p in P}; nom={}; eqp={}; pos={}; ult=defaultdict(list); med=tot[1]/tot[0]; nue=0; ahora=dt.datetime.now(dt.timezone.utc).isoformat()[:16]
for f,ev,J,cam in M:
    T={x[3] for x in J.values()}
    for t in T: ult[t].append({i for i,x in J.items() if x[3]==t and x[4]==1})
    for i,x in J.items(): nom[i]=x[1]; eqp[i]=x[3]; pos[i]=x[5] if x[4]==1 else pos.get(i)
vistos=0
for l in gzip.open(prox,'rt'):
    d=json.loads(l)
    if d['f'][:16]<=ahora: continue
    for p in d['ps']:
        i=p.get('a')
        if p['k'] not in MK or MK[p['k']][0] not in W or not pos.get(i) or eqp.get(i) not in d['eq'].values(): continue
        mk,c=MK[p['k']]; z=p.get('current') or {}; o=z.get('over'); t=float(z.get('target') or 1)
        if not o or not 1.05<o<=15 or sum(i in u for u in ult[eqp[i]][-5:])<3: continue   # probable titular: 3 de los 5 últimos
        vistos+=1; pp=P9(pos[i]); h=hj[i]; bp=hp[pp][1]/hp[pp][0]; r=(h[1]+bp*5)/(h[0]+5); L=hr[i][-12:]; re_=(sum(L)+np.mean(pr[pp][-3000:])*4)/(len(L)+4)
        riva=[v for v in d['eq'].values() if v!=eqp[i]][0]; q=riv[riva]; ro=(q[1]+med*8)/q[0]/np.maximum(med,1e-6) if q[0]>8 else np.ones(11)
        a=(r*(1-re_)*ro)[c]; b=(hs[pp][1]/hs[pp][0]*re_*ro)[c]; pA=1-poisson.cdf(t-1,a)*poisson.cdf(t-1,b); w=W[mk]
        s=w[0]+w[1]*lg(1/o)+w[2]*lg(pA)+w[3]*re_+w[4]*(t==1)+w[5]*min(len(L),8)/8; pf=1/(1+np.exp(-s))
        if pf*o>=UM and (d['ev'],i,mk,t) not in ya: ya.add((d['ev'],i,mk,t)); nue+=1; P.append(dict(ev=d['ev'],l=d['l'],f=d['f'],n=d['n'],a=i,j=nom[i],mk=mk,t=t,o=float(o),p=round(float(pf),4),v=round(float(pf*o),3),visto=d['visto'],r=None))
with open(reg,'w') as o:
    for p in P: o.write(json.dumps(p,ensure_ascii=False,separators=(',',':'))+'\n')
print('cuotas miradas',vistos,'nuevas',nue,'liquidadas ahora',liq,'total',len(P))
for mk in sorted({p['mk'] for p in P}):
    q=[p for p in P if p['mk']==mk and p.get('r') in(0,1)]; pe=sum(p['mk']==mk and p.get('r') is None for p in P)
    print(mk,'pendientes',pe,'cerradas',len(q),*( [f"rinde {100*(sum(p['r']*p['o'] for p in q)/len(q)-1):+.1f}% (sin Sustituto+ {100*(sum(p['solo']*p['o'] for p in q)/len(q)-1):+.1f}%)"] if q else []))
