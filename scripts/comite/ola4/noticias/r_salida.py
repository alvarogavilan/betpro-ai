import sys; LGX=sys.argv[1]; AB=sys.argv[2:]; sys.argv=['x',LGX]; exec(open('/home/user/ag_datos/ola4/noticias/b_basket.py').read().split("if __name__")[0])
mn={(g,e):(sum(v[0] for v in j.values()),sum(v[1] for v in j.values())) for g,s,t,e,j in P}; PT={}
for g,h,x,ph,pa in zip(D.id,D.h,D.a,D.ph,D.pa): PT[g,h]=ph; PT[g,x]=pa
# estrella ausente con ausencia corta (≤2 partidos previos) en el partido anterior: se recalcula al vuelo
U={}; prev={}
for g,s,t,e,j in P:
    U[g,e]=prev.get((s,e)); ok_=mn[g,e][0]>=195 and mn[g,e][1]==PT.get((g,e),-1); r=S[g,e]; prev[s,e]=(pd.Timestamp(t),ok_,r['B1'] or r['B2'],r['B5'])
def sen(k,lado):
    o=[]
    for g,e,t in zip(D.id,D[lado],D.t):
        u=U.get((g,e)); o.append(bool(u and u[1] and (t.tz_localize(None)-u[0].tz_localize(None)).days<=10 and (u[2] if k==1 else u[3]>=k)))
    return np.array(o)
def prep(sp,to):
    d=D.copy(); m=d.ph-d.pa+d[sp]; d['uH']=liq(m.values,q(d.qh).values); d['uA']=liq(-m.values,q(d.qa).values); d['uU']=liq((d[to]-d.ph-d.pa).values,q(d.qu).values); return d
Q0=prep('spo','too'); print('con hándicap de salida',D.spo.notna().groupby(D.tem).sum().to_dict()); Q1=prep('sp','to'); A=[];C=[]
for k,n in((1,'R1 estrella faltó ayer'),(2,'R2 ≥2 faltaron ayer'),(3,'R3 ≥3 faltaron ayer')):
    a,b=sen(k,'h'),sen(k,'a'); x=junta(Q0,a,b,n); A.append(x[~x['var'].str.contains('favor')]); x=junta(Q1,a,b,n+' CIERRE'); C.append(x[~x['var'].str.contains('favor')])
A=pd.concat(A); A.to_pickle(W+f'A_r_{LGX}.pkl'); tabla(A,AB); print('--- a la línea de cierre (informativo, sin ciego)'); tabla(pd.concat(C),[x.replace(' contra',' CIERRE contra').replace(' Menos',' CIERRE Menos') for x in AB])
if AB and LGX=='ncaab':
    print('\n== DESPUÉS DE ABRIR: R1 contra')
    a,b=sen(1,'h'),sen(1,'a'); v=(a^b)&D.spo.notna().values; e=np.where(a,D.h,D.a); s=np.where(a,-1,1); mg0=(D.ph-D.pa)*s; 
    lo=D.spo*s; lc=D.sp*s; pr=np.where(a,q(D.qa),q(D.qh))
    X=pd.DataFrame(dict(dia=D.dia,fase=D.fase,tem=D.tem,mes=D.t.dt.tz_localize(None).dt.to_period('M'),eq=e,mar=mg0+lo,marc=mg0+lc,mov=lo-lc,pr=pr,g=D.id))[v]
    X['hoy']=[ (lambda r: 'sigue fuera' if (r.get('B1') or r.get('B2')) else 'juega / otra')(S.get((g,t),{})) for g,t in zip(X.g,X['eq'])]
    def L(n,x,m,p=None): x=x.assign(u=liq(np.asarray(m,float),np.asarray(x.pr if p is None else p,float))); print(f'{n:34s}',' | '.join('%5d %+6.1f%% z%+5.2f'%(c[0],100*c[1],c[2]) for c in(res(x[x.fase==f]) for f in(1,2,3)))); return x
    Y=L('salida',X,X.mar); L('salida, a 1,87 fijo',X,X.mar,np.full(len(X),1.87)); L('salida, media línea peor',X,X.mar-.5); L('salida, un punto peor',X,X.mar-1); L('cierre',X,X.marc)
    print('movimiento medio hacia nuestro lado (puntos)',X.groupby('fase').mov.mean().round(2).to_dict(),'margen medio',X.groupby('fase').mar.mean().round(2).to_dict()); print(Y.groupby('tem').u.agg(['size','mean']).round(3).T.to_string()); print(Y.groupby(['hoy','fase']).agg(n=('u','size'),roi=('u','mean'),mov=('mov','mean')).round(3))
    c=Y[Y.fase==3]; d=c.groupby('dia').u.sum().nlargest(5).index; t=c.groupby('eq').u.sum().nlargest(3).index; print('ciego sin 5 mejores días',res(c[~c.dia.isin(d)]),'sin 3 mejores equipos',res(c[~c['eq'].isin(t)]))
    # azar: mismo mes, misma proporción de lado local/visitante, a la salida
    al=D[D.spo.notna()&(D.fase==3)]; m=(al.ph-al.pa+al.spo).values.astype(float); me=al.t.dt.tz_localize(None).dt.to_period('M').values; uh,ua=liq(m,q(al.qh).values),liq(-m,q(al.qa).values); rg=np.random.default_rng(1); ix={k:np.where(me==k)[0] for k in set(me)}; cnt=c.groupby('mes').size(); z0=[]
    fr=(c['eq'].values==D.h.reindex(c.index).values).mean()
    for _ in range(1000):
        o=np.concatenate([rg.choice(ix[k],n,replace=False) for k,n in cnt.items()]); l=rg.random(len(o))<fr; z0.append(np.where(l,ua[o],uh[o]).mean())
    print('azar: media %.3f, lo iguala %.1f%%'%(np.mean(z0),100*np.mean(np.array(z0)>=c.u.mean())))
