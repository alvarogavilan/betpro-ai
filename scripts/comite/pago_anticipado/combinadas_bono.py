"""Combinadas de fútbol en Bet365: pago anticipado (2 goles) + «Combinadas aumentadas». Escrito antes de mirar resultados (24/12/2026).
 Bono sobre la ganancia neta (tabla repetida en varias guías y en la página de bet365 Alemania, jul-2025): BON. Si alguna selección solo gana por el pago anticipado, se cobra la combinada SIN bono (una guía lo dice así).
 Selecciones: local o visitante con EV propio (con oferta) ≥ u, cuota 1,10 a m, un lado por partido. Cada día se ordenan por EV y se agrupan de k en k; cada partido va en una sola combinada.
 Esperado = Π O(p+pm) + b·(ΠO−1)·Πp − 1. p = justa sin margen con la cuota temprana; «cierre» = lo mismo con la justa del cierre (vara de poca variación, no usa la cuota que elige).
 Rejilla k {2,3,4,5,6,8,10} × u {-2,-1,0,1 %} × m {1,5;2;3;12}. Se elige en ELEGIR la de más crecimiento por mes Σ max(EVcierre medio,0)²/(O−1) entre las que tienen EV al cierre > 0 con z > 1,65 y ganancia real no contradictoria (z de real − cierre > −1,65) en ENTRENO y ELEGIR.
 Aprueba si en EXAMEN pasa: EV al cierre ≥ +1 % con z > 1,65 agrupada por día y real no contradictoria. La ganancia real se da siempre. Uso: python3 -W ignore combinadas_bono.py <pp.pkl> <sincub.pkl> [salida.pkl]"""
import sys,os,numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__)); a=open(AQ+'/sin_cubrir_dudas.py').read().replace('os.path.dirname(os.path.abspath(__file__))','AQ',1); a=a[:a.index("print('REGLA")]; g1=dict(AQ=AQ); exec(a,g1); A=g1['A'].copy()
BON={2:.025,3:.05,4:.075,5:.10,6:.125,7:.15,8:.20,9:.25,10:.30,11:.35,12:.40}
A=A[(A.O>=1.10)&np.isfinite(A.evc)].sort_values(['fecha','ev'],ascending=[True,False]).drop_duplicates('partido'); PER=('ENTRENO','ELEGIR','EXAMEN')
def arma(k,u,m,D=A):
    z=D[(D.ev>=u)&(D.O<=m)]; r=z.groupby('fecha').cumcount().values; t=z.groupby('fecha').O.transform('size').values; ok=r<t//k*k; z=z[ok]
    if len(z)<k: return None
    c=lambda x:x.values.reshape(-1,k); O=c(z.O).prod(1); b=BON[k]; f=lambda p:(c(z.O)*(c(p)+c(z.pm))).prod(1)+b*(O-1)*c(p).prod(1)-1
    g=c(z.gana.astype(bool)).all(1); cob=c(z.cobra.astype(bool)).all(1); return pd.DataFrame(dict(fecha=z.fecha.values[::k],per=z.per.values[::k],O=O,ev=f(z.p),evc=f(z.pc),pc=c(z.pc).prod(1),pcob=(c(z.pc)+c(z.pm)).prod(1),gana=g,cobra=cob,pn=cob*O+g*b*(O-1)-1))
def zd(v,f):
    s=v.groupby(f).sum(); n=v.groupby(f).size(); e=s-v.mean()*n; return v.sum()/np.sqrt((e**2).sum()+1e-12)
def st(d):
    ms=(d.fecha.max()-d.fecha.min()).days/30.4; return dict(n=len(d),mes=len(d)/ms,O=d.O.mean(),ac=100*d.cobra.mean(),ev=100*d.ev.mean(),evc=100*d.evc.mean(),zc=zd(d.evc,d.fecha),real=100*d.pn.mean(),zr=zd(d.pn,d.fecha),dif=zd(d.pn-d.evc,d.fecha),crece=len(d)/ms*max(d.evc.mean(),0)**2/(d.O.mean()-1)*1e4)
fm=lambda s:f"n {s['n']:5} ({s['mes']:5.1f}/mes) cuota {s['O']:6.2f} acierta {s['ac']:4.1f}% · EV {s['ev']:+6.1f}% · cierre {s['evc']:+6.2f}% (z {s['zc']:+5.1f}) · real {s['real']:+7.2f}% (z {s['zr']:+.2f}; frente a lo esperado {s['dif']:+.2f}) · crece {s['crece']:.2f}"
if __name__=='__main__':
    G=[]
    for k in(2,3,4,5,6,8,10):
        for u in(-.02,-.01,0,.01):
            for m in(1.5,2,3,12):
                d=arma(k,u,m)
                if d is None: continue
                x={p:st(d[d.per==p]) for p in PER if (d.per==p).sum()>=30}
                if len(x)<3: continue
                ok=all(x[p]['evc']>0 and x[p]['zc']>1.65 and x[p]['dif']>-1.65 for p in PER[:2]); G.append((x['ELEGIR']['crece'] if ok else -1,k,u,m,x)); 
    G.sort(key=lambda t:-t[0]); print('variantes',len(G),'· pasan ENTRENO y ELEGIR',sum(g[0]>=0 for g in G)); print('\nLas 8 primeras (solo ENTRENO y ELEGIR)')
    for g in G[:8]:
        print(f'k={g[1]} EV≥{g[2]:.0%} cuota≤{g[3]}'); [print('   ',p,fm(g[4][p])) for p in PER[:2]]
    print('\nMejor de cada tamaño, con su EXAMEN')
    for k in(2,3,4,5,6,8,10):
        g=next((g for g in G if g[1]==k and g[0]>=0),None)
        if g: print(f'k={k} EV≥{g[2]:.0%} cuota≤{g[3]}'); [print('   ',p,fm(g[4][p])) for p in PER]
    g=G[0]; e=g[4]['EXAMEN']; print(f'\nELEGIDA k={g[1]} EV≥{g[2]:.0%} cuota≤{g[3]} · EXAMEN',fm(e),'→','APRUEBA' if e['evc']>=1 and e['zc']>1.65 and e['dif']>-1.65 else 'NO aprueba')
    if len(sys.argv)>3: pd.to_pickle(arma(*g[1:4]),sys.argv[3])
