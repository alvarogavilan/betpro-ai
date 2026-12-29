"""Ficha de la regla: conjunto, verano, líneas con margen a precio real (Kalshi 2026), umbral en grados y tabla de temperaturas normales para 2027. Uso: python3 mlb_ficha.py <mlb_ap.pkl> <dir datos>"""
import sys,json,gzip,glob,os,numpy as np,pandas as pd
J=pd.read_pickle(sys.argv[1]); D=sys.argv[2]; d=pd.read_pickle(D+'/mlb_b2.pkl'); CO=J[J.f==1].pm.quantile(.95)
def inf(u): u=np.asarray(u,float); return f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):4.1f}% {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
A=pd.concat([J[(J.f<3)&(J.pm>=CO)],d[d.pm1>=CO]]); print('todo junto (2011-21 medido + 2024-26 previsión de la víspera)',inf(A.uM)); print('  jun-ago',inf(A[A.mes.between(6,8)].uM),'| por mes',{int(m):inf(x.uM) for m,x in A.groupby('mes')})
print('  años positivos',(A.groupby('temp').uM.mean()>0).sum(),'de',A.temp.nunique(),'| señales por temporada 2024-26',(d.pm1>=CO).groupby([d.temp,d.mes]).sum().unstack().to_string())
S=A.groupby('fecha').uM.agg(['sum','size']); print('  días con señal al año',round(len(S)/A.temp.nunique()),'días en verde',(S['sum']>0).mean().round(2))
print('regla simple en 2024-26, temperatura prevista la víspera − normal, sin viento:',{g:inf(d[d['T1']-d.nor>=g].uM) for g in(10,12,14,16,18,20)})
r=np.random.default_rng(2); b=(d.pm1>=CO).values; u=d.uM.values; g=list(d.groupby(['temp','mes','loc']).indices.values()); k=[]
for _ in range(2000):
    t=b.copy()
    for ix in g: t[ix]=b[r.permutation(ix)]
    k.append(u[t].mean())
print('barajado dentro de sede-mes-año, víspera: igualan',np.mean(np.array(k)>=u[b].mean()),'azar medio',np.mean(k).round(3))
M={}
q=pd.Series(list(zip(d.t.dt.tz_convert('America/New_York').dt.date.astype(str),d.vis+d['loc']))).values; du=pd.Series(q).duplicated(keep=False).values
for i,x,y in zip(d.index,q,du):
    if not y: M[x]=i
O=[]
for f in glob.glob(D+'/verano__mlb_kalshi_*.gz'):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); k=(str(pd.Timestamp(r['t'],unit='s',tz='UTC').tz_convert('America/New_York').date()),r['e'].split('-')[1][11:])
        if k not in M: continue
        g=d.loc[M[k]]; t0=g.t.timestamp(); o=[]
        for m in r['m']:
            v=[x for x in m['v'] if t0-15*3600<x[0]<=t0-10*3600 and x[1] and x[2]]
            if v and m['y'] in('yes','no'): bi,a=float(v[-1][1]),float(v[-1][2]); (0<bi<a<1 and a-bi<=.0601) and o.append((m['k'],bi,a,m['y']=='yes'))
        if not o: continue
        pr=min(o,key=lambda x:abs((x[1]+x[2])/2-.5))
        if pr[3]!=(g.runs>pr[0]): continue
        for ma in(0,1,2,3):
            for x in o:
                if x[0]==pr[0]-ma: O.append((ma,g.pm1>=CO,1/(x[2]+.07*x[2]*(1-x[2])),x[3]))
O=pd.DataFrame(O,columns=['ma','s','q','g']); O['u']=O.g*O.q-1
for ma,x in O[O.s].groupby('ma'): print(f'Kalshi 2026 a 10-15 h, línea {ma} carreras más baja:',inf(x.u),'cuota media',x.q.mean().round(2),'mínima rentable con el acierto visto',round(1/x.g.mean(),2))
G=pd.read_pickle(sys.argv[1]+'.todos'); G=G[(G.tipo=='R')&~G.cubierto&(G.ab|G.techo_movil)&G.w_temp.notna()&(G.temp>=2010)]; t=G.groupby(['loc','v_nombre','mes']).w_temp.agg(['mean','count']); t=t[(t['count']>=15)]
U=G[G.temp>=2025].groupby('venue')['loc'].agg('first'); json.dump({f'{l}|{n}|{m}':round(x,1) for (l,n,m),x in t['mean'].items()},open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'normales_mlb.json'),'w'),indent=0,ensure_ascii=False); print('normales guardadas',len(t))
