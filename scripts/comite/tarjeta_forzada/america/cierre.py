"""Cierre: solo lo que ya pasó a ciego en estudio.py (sin variantes nuevas). Probabilidad prometida (modelo y cociente de 2019-24), cuota mínima, controles, azar, clubes. Uso: cierre.py <carpeta>"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from estudio import *
jug=T.l_.isin(['bra.1','arg.1','mex.1','usa.1']); lig=~T.l_.isin(['conmebol','col.1']); b=T.l_=='bra.1'
Q=[('S1 grandes, ligas',T.S1&T.top&lig,'T'),('S1 grandes, solo jugables',T.S1&T.top&jug,'T'),('S1 grandes, Brasil A',T.S1&T.top&b,'T'),('S1 grandes, ligas',T.S1&T.top&lig,'D70'),('S1 grandes, solo jugables',T.S1&T.top&jug,'D70'),('S1 grandes, Brasil A',T.S1&T.top&b,'D70'),('S1 grandes, ligas',T.S1&T.top&lig,'D80'),('S1 grandes, solo jugables',T.S1&T.top&jug,'D80'),
('S3 grandes, Brasil A',T.S3&T.top&b,'T'),('S3 grandes, Brasil A',T.S3&T.top&b,'D70'),('S3 grandes, Brasil A',T.S3&T.top&b,'D80'),('S4 grandes, Brasil A',T.S4&T.top&b,'T'),('S4 grandes, Brasil A',T.S4&T.top&b,'D70'),('S4b todos, Brasil A',T.S4b&b,'T')]
for t,f,v in Q:
    w,y=VE[v]; r=n3(f&T.ap,v); tr=n3(f&T.ap&~CI,v,'p_'); a=T[f&T.ap&CI&w]; pp=a['p_'+v].mean()*tr['c']; re=a[y].mean(); al=1/r['p']
    lo=r['p']-1.96*np.sqrt(r['p']*(1-r['p'])/r['n'])
    print(f"\n{t} · {v} | todo {tx(r)}\n   2019-24 {tx(n3(f&T.ap&~CI,v))}\n   ciego   {tx(n3(f&T.ap&CI,v))} · control en ciego {tx(n3(f&~T.ap&CI,v))}\n   control todo {tx(n3(f&~T.ap,v))} | {azar(f,v)}\n   prometido para el ciego {pp*100:.1f} %, real {re*100:.1f} % (exceso {(pp/re-1)*100:+.0f} %) · casos por temporada {r['n']/8:.0f} · cuota mínima {al:.2f}, con 5 % de colchón {al*1.05:.2f}, con el límite bajo del 95 % {1/lo:.2f}")
f=T.S1&T.top&lig&T.ap; print('\nP1 por año (D70)'); [print('  ',a,tx(n3(f&(T.temp==a),'D70')),' | T',tx(n3(f&(T.temp==a),'T'))) for a in range(2019,2027)]
print('P1 por liga (toda la muestra, D70)'); [print('  ',l,tx(n3(f&(T.l_==l),'D70'))) for l in('bra.1','bra.2','arg.1','mex.1','usa.1')]
for v in('T','D70'):
    a=T[f&VE[v][0]]; g=(a[VE[v][1]]-a['e_'+v]).groupby([a.l_,a.c]).sum().sort_values(); mal=g.index[-3:]; k=pd.Series(list(zip(T.l_,T.c)),index=T.index).isin(list(mal)); print('sin los 3 clubes que más suman',v,tx(n3(f&~k,v)),'· clubes distintos',len(g))
print('condición de marcador, ganando:',{v:tx(n3(f&(T['dif'+v[1:]]>0),v)) for v in('D70','D80')},'| sin ganar:',{v:tx(n3(f&(T['dif'+v[1:]]<=0),v)) for v in('D70','D80')})
