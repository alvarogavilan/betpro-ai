import math, numpy as np, pandas as pd, sys
J=pd.read_csv(sys.argv[1], parse_dates=['fecha'])
fix={'CHC':'CHN','SFG':'SFN','BRS':'BOS'}
J=J[~J['loc'].isin(fix)|True]
J['home']=J['loc'].map(lambda t: fix.get(t)) .fillna(J.home)
J=J[J.home==J.hometeam]
for c in ('temp','windspeed','ou','qo','qu','rv','rh'): J[c]=pd.to_numeric(J[c],errors='coerce')
J=J[J.ou.notna()&J.qo.notna()&J.qu.notna()&(J.ou==J.ouh)]
dec=lambda a: np.where(a>0, 1+a/100, 1+100/np.abs(a))
J['do'],J['du']=dec(J.qo),dec(J.qu); tot=J.rv+J.rh
J['p_over']=np.where(tot>J.ou, J.do-1, np.where(tot<J.ou,-1.0,0.0)); J['p_under']=np.where(tot<J.ou, J.du-1, np.where(tot>J.ou,-1.0,0.0))
aire=(J.sky!='dome')&J.winddir.isin(['tocf','tolf','torf','fromcf','fromlf','fromrf','ltor','rtol'])
fuera=J.winddir.isin(['tocf','tolf','torf']); dentro=J.winddir.isin(['fromcf','fromlf','fromrf'])
T=[(J.fecha.dt.year<=2014).values,J.fecha.dt.year.between(2015,2017).values,(J.fecha.dt.year>=2018).values]
print(f'MLB {len(J)} partidos con línea de cierre y tiempo; al aire libre con viento anotado {aire.sum()}')
print('base: más', f"{100*J.p_over.mean():+.1f}%", 'menos', f"{100*J.p_under.mean():+.1f}%")
def zr(x):
    n=len(x); 
    if n<40: return n,float('nan'),0
    return n,100*x.mean(), x.mean()/x.std(ddof=1)*math.sqrt(n)
NF=0; APR=[]
def fam(nombre, vs, col):
    global NF; NF+=1; fil=[]
    for et,m in vs:
        m=m.fillna(False).values; fil.append((et,*[zr(J[col].values[m&t]) for t in T]))
    for et,tr,el,ci in fil: print(f'   {nombre:38s} {et:22s} entreno {tr[1]:+6.1f}% n{tr[0]:5d} z{tr[2]:+.2f} | elegir {el[1]:+6.1f}% n{el[0]:5d} z{el[2]:+.2f} | ciego {ci[1]:+6.1f}% n{ci[0]:5d} z{ci[2]:+.2f}')
    ok=[f for f in fil if f[1][2]>1 and f[2][2]>1]
    if ok:
        et,tr,el,ci=max(ok,key=lambda f:f[2][2]); a=ci[1]>0 and ci[2]>1.65
        print(('✅ APRUEBA ' if a else '✗ elegida ')+f'{nombre} «{et}»: ciego {ci[1]:+.1f}% (n {ci[0]}, z {ci[2]:+.2f})')
        if a: APR.append((nombre,et,round(ci[1],1),ci[0]))
ws=J.windspeed
for grupo,g in (('todos los estadios',aire),('Wrigley (CHN)',aire&(J.home=='CHN')),('sin Wrigley',aire&(J.home!='CHN'))):
    fam(f'viento HACIA FUERA → más · {grupo}', [(f'≥{u} mph',g&fuera&(ws>=u)) for u in (8,10,12,15)], 'p_over')
    fam(f'viento HACIA FUERA → menos · {grupo}', [(f'≥{u} mph',g&fuera&(ws>=u)) for u in (8,10,12,15)], 'p_under')
    fam(f'viento HACIA DENTRO → menos · {grupo}', [(f'≥{u} mph',g&dentro&(ws>=u)) for u in (8,10,12,15)], 'p_under')
    fam(f'viento HACIA DENTRO → más · {grupo}', [(f'≥{u} mph',g&dentro&(ws>=u)) for u in (8,10,12,15)], 'p_over')
for mk in ('p_over','p_under'):
    fam(f'calor → {mk}', [(f'≥{u}°F',aire&(J.temp>=u)) for u in (85,90,95)], mk)
    fam(f'frío → {mk}', [(f'≤{u}°F',aire&(J.temp<=u)) for u in (55,50,45)], mk)
    fam(f'lluvia/llovizna → {mk}', [('precip lluvia',J.precip.isin(['rain','drizzle','showers']))], mk)
    fam(f'noche → {mk}', [('noche',aire&(J.daynight=='night')),('día',aire&(J.daynight=='day'))], mk)
    fam(f'línea alta/baja → {mk}', [(f'línea ≥{u}',J.ou>=u) for u in (10,10.5,11)]+[(f'línea ≤{u}',J.ou<=u) for u in (7,7.5)], mk)
    fam(f'Coors (COL) → {mk}', [('Coors',J.home=='COL')], mk)
print(f'\nfamilias {NF}; aprueban: {APR or "ninguna"}')
