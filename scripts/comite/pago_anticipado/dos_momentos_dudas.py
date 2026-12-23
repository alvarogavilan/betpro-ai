"""Intento de tumbar dos_momentos.py: horquilla de Betfair, cuotas atrasadas, liquidez y dinero necesario. Uso: igual que dos_momentos.py + <fotos.jsonl del registro en papel>"""
import sys,os; AQ=os.path.dirname(os.path.abspath(__file__)); s=open(AQ+'/dos_momentos.py').read(); s=s.replace('os.path.dirname(os.path.abspath(__file__))','AQ',1); exec(s[:s.index("TOP=[")])
G=lambda *c: sum(1/F[k].reindex(P.partido).astype(float) for k in c)
print('suma 1/cuota de Betfair (1 = sin horquilla; >1 = son precios «a favor»): temprana',G('BFEH','BFED','BFEA').quantile([.1,.5,.9]).round(4).tolist(),'cierre',G('BFECH','BFECD','BFECA').quantile([.1,.5,.9]).round(4).tolist())
# lay realista = precio a favor + horquilla; la horquilla se deduce del exceso de la suma en ese partido (repartido) y como mínimo un salto
P['ex']=(G('BFEH','BFED','BFEA')-1).clip(lower=0).values
def lin(t,z):
    if len(z)<30: print(f'  {t:58} n {len(z)}'); return
    n=len(z); print(f"  {t:58} n {n:5} ({n/mes:5.1f}/mes) EV {100*z.ev.mean():+.2f}% real {100*z.pn.mean():+.2f}% z {z.pn.mean()/z.pn.std()*n**.5:+.2f} · €/mes: EV {100*z.ev.sum()/mes:+.0f} real {100*z.pn.sum()/mes:+.0f}")
def tem(L,m=None,Q=P):
    ql,ev,cap,k=regla(Q.Ot,L,Q.pt,.05,0); z=Q.assign(ev=ev,p=Q.pt,cap=cap,ql=ql,pn=np.where(Q.y==1,ql+Q.Ot,ql)); return z[k if m is None else k&m]
print('TEMPRANA, comisión 5 %, según lo que cueste de verdad la cuota en contra')
for nt in(0,1,2,3,4): lin(f'{nt} saltos peor',tem(P.Lt+nt*tick(P.Lt)))
L2=1/(1/P.Lt-2*P.ex/3-.0); lin('horquilla deducida de la suma (doble del exceso repartido)',tem(np.maximum(L2,P.Lt+tick(P.Lt)))); z0=tem(P.Lt+tick(P.Lt))
g2=lambda c:np.where(loc,F[c%'H'].reindex(P.partido).astype(float),F[c%'A'].reindex(P.partido).astype(float)); P['av']=g2('Avg%s'); P['mx']=g2('Max%s'); P['ce']=P.O; u=lambda m:(P.Lt+tick(P.Lt))
r=P.Ot/P.av-1; print('¿CUOTA DE BET365 ATRASADA? comparada con la media de casas a la misma hora')
for a,b in((-1,.0),(0,.02),(.02,.04),(.04,.08),(.08,9)): lin(f'Bet365 paga entre {100*a:+.0f}% y {100*b:+.0f}% sobre la media',tem(u(0),(r>a)&(r<=b)))
lin('Bet365 NO es la que más paga (cuota normal de mercado)',tem(u(0),P.Ot<P.mx-1e-9)); lin('Bet365 es la que más paga',tem(u(0),P.Ot>=P.mx-1e-9))
mv=P.L/P.Lt-1; print('movimiento posterior en Betfair de las elegidas (mediana):',round(100*mv.loc[z0.index].median(),2),'% · de todas:',round(100*mv.median(),2),'%')
print('por liga (temprana, 1 salto):'); print(z0.groupby('Div').agg(n=('pn','size'),ev=('ev','mean'),real=('pn','mean')).mul([1/mes,100,100]).round(1).sort_values('n',ascending=False).T.to_string())
# dinero necesario
U=pd.read_pickle(sys.argv[2]+'.union'); d=U.fecha.dt.dayofweek; U['sem']=(U.fecha-pd.to_timedelta((d-4)%7,unit='D')).dt.strftime('%G-%V')+np.where(d.isin([4,5,6,0]),'f','e'); U['ef']=U.ev/U.cap
print('\nDINERO: con un saldo total fijo entre las dos casas, eligiendo en cada tanda (fin de semana / entre semana) las que más rinden por euro retenido'); nm=mes
for tope in(100,200):
    for K in(1000,2000,3000,5000,10000,20000):
        ev=re=0; ms={}
        for _,z in U.sort_values('ef',ascending=False).groupby('sem',sort=False):
            q=K
            for O,cap,e,p,f_ in zip(z.O,z.cap,z.ev,z.pn,z.fecha):
                st=min(tope,q/cap)
                if st<5: break
                q-=st*cap; ev+=st*e; re+=st*p; ms[f_.to_period('M')]=ms.get(f_.to_period('M'),0)+st*p
        m=np.array(list(ms.values())); print(f'  máx. {tope} € por apuesta, saldo {K:6} € → esperado {ev/nm:+5.0f} €/mes ({100*ev/nm/K:.1f} %/mes) · habría dado {re/nm:+5.0f} · meses verdes {100*(m>0).mean():.0f}% · peor mes {m.min():+.0f} €')
R=[json.loads(l) for l in open(sys.argv[3])]; R=[r for r in R if r.get('lay') and r.get('b365')]
print('\nREGISTRO EN PAPEL (cuota en contra de verdad, Smarkets): pérdida normal con 5 % según la edad de la cuota de Bet365')
for a,b in((0,3),(3,8),(8,24),(24,99)):
    q=[r for r in R if a<=(r.get('fd_edad_h') or 99)<b and r['b365']<12]; v=[-1+r['b365']/(r['lay']-.05)*.95 for r in q]; w=[x+.02*r['b365'] for x,r in zip(v,q)]
    if q: print(f'  {a}-{b} h: n {len(q)} pérdida normal mediana {100*np.median(v):+.1f}% · cumplirían (promo 2 %) {100*np.mean([(y>=.01)&(x<=.01) for x,y in zip(v,w)]):.0f}% · «ganancia segura» >1 % (cuota desfasada) {100*np.mean(np.array(v)>.01):.0f}%')
z=tem(P.Lt+tick(P.Lt)); a=P[(P.Lt>1.01)&(P.Ot<12)]; ql=-1+a.Ot/(a.Lt+tick(a.Lt)-.05)*.95; print(f'  histórico temprano: pérdida normal mediana {100*ql.median():+.1f}% · cumplen {100*len(z)/len(a):.0f}% · «ganancia segura» >1 % {100*(ql>.01).mean():.1f}%')
