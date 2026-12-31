"""A. Selecciones desde 1990: residuo frente a Elo según D. Uso: a_selecciones.py <carpeta con results.csv y goalscorers.csv>"""
import sys,os,numpy as np,pandas as pd; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from alturas import *
P=sys.argv[1]; r=pd.read_csv(P+'/results.csv').dropna(subset=['home_score']); r=r[r.date>='1960'].reset_index(drop=True)
r['al']=[alt(c,p) for c,p in zip(r.city,r.country)]
def kk(t): return 60 if t=='FIFA World Cup' else 50 if t in('Copa América','UEFA Euro','African Cup of Nations','AFC Asian Cup','Gold Cup') else 40 if 'qualification' in t or 'Nations League' in t else 20 if t=='Friendly' else 30
R={}; H=100.; eh=[]
for h,a,x,y,n,t in zip(r.home_team,r.away_team,r.home_score,r.away_score,r.neutral,r.tournament):
    d=R.get(h,1500)-R.get(a,1500)+(0 if n else H); eh.append(d); e=1/(1+10**(-d/400)); g=abs(x-y); G=1 if g<2 else 1.5 if g==2 else (11+g)/8; w=1 if x>y else .5 if x==y else 0; k=kk(t)*G*(w-e); R[h]=R.get(h,1500)+k; R[a]=R.get(a,1500)-k
r['d']=eh; r['gd']=r.home_score-r.away_score; r['w']=(r.gd>0)*1.; r['tot']=r.home_score+r.away_score
# altura habitual: mediana de las sedes como local en los 10 años anteriores
r['dt']=pd.to_datetime(r.date); hist={}; hb=[]
for h,a,dt,al,n in zip(r.home_team,r.away_team,r.dt,r.al,r.neutral):
    L=[z for f,z in hist.get(a,[]) if (dt-f).days<3653]; hb.append(np.median(L) if L else np.nan)
    if not n: hist.setdefault(h,[]).append((dt,al))
r['hv']=hb; med=pd.Series({k:np.median([z for _,z in v]) for k,v in hist.items()}); r['hv']=r.hv.fillna(r.away_team.map(med)).fillna(100); r['D']=r.al-r.hv
q=r[(r.date>='1990')&~r.neutral].copy()
# esperado: victoria (logística por bins de Elo) y goles; ajustado solo con partidos normales (|D|<500)
b=q[q.D.abs()<500]; from numpy.polynomial import polynomial as pl
ed=np.quantile(b.d,np.linspace(0,1,41)); mid=[b.d[(b.d>=l)&(b.d<=u)].mean() for l,u in zip(ed,ed[1:])]
def aj(c): v=[b[c][(b.d>=l)&(b.d<=u)].mean() for l,u in zip(ed,ed[1:])]; f=np.poly1d(np.polyfit(mid,v,5)); return f(q.d.clip(mid[0],mid[-1]))
for c in('w','gd','tot'): q['e'+c]=aj(c)
def tx(g):
    n=len(g)
    if n<8: return f'n {n}'
    z=lambda c:(g[c]-g['e'+c]).mean()/((g[c]-g['e'+c]).std()/n**.5)
    return f"n {n:5d} · gana {g.w.mean()*100:5.1f} % (esperado {g.ew.mean()*100:5.1f}; z {z('w'):+.1f}) · dif. goles {g.gd.mean():+.2f} (esp. {g.egd.mean():+.2f}; z {z('gd'):+.1f}) · total {g.tot.mean():.2f} (esp. {g.etot.mean():.2f}; z {z('tot'):+.1f})"
if __name__=='__main__':
    print('selecciones 1990-2026, no neutrales',len(q)); T=[(-9e9,-2000),(-2000,-1000),(-1000,-500),(-500,500),(500,1000),(1000,1500),(1500,2000),(2000,3000),(3000,9e9)]
    for l,u in T: print(f'D {l:>8.0f} a {u:<8.0f}',tx(q[(q.D>=l)&(q.D<u)]))
    print('\nD ≥ 2.000 por épocas'); 
    for y in((1990,2000),(2000,2010),(2010,2020),(2020,2027)): print(y,tx(q[(q.D>=2000)&(q.dt.dt.year>=y[0])&(q.dt.dt.year<y[1])]))
    print('\nPor sede (visitante con D ≥ 500)')
    for (p,c),g in q[(q.al>=1000)&(q.D>=500)].groupby(['country','city']):
        if len(g)>=20: print(f'{p[:14]:14s} {c[:14]:14s} {alt(c,p)} m',tx(g))
    print('\nMismo país, sede alta contra baja (todos los visitantes de llano)')
    for p,al,ba in(('Bolivia',2000,1000),('Ecuador',2000,1000),('Colombia',2000,1200),('Peru',2000,1000),('Mexico',2000,1200),('South Africa',1300,700),('Kenya',1500,1200),('Ethiopia',2000,1900)):
        z=q[(q.country==p)&(q.home_team==p)&(q.hv<=1000)]; print(p,f'≥{al} m',tx(z[z.al>=al]),'\n   ',f'≤{ba} m',tx(z[z.al<=ba]))
    print('\nVisitante de llano (≤1.000) frente a acostumbrado (≥1.500), sede ≥ 2.200 m'); z=q[q.al>=2200]; print('llano',tx(z[z.hv<=1000])); print('acostumbrado',tx(z[z.hv>=1500]))
    # minutos
    g=pd.read_csv(P+'/goalscorers.csv'); g=g.dropna(subset=['minute']); g=g[g.minute<=90]; K=['date','home_team','away_team']
    g['loc']=(g.team==g.home_team); c=g.groupby(K).agg(n=('minute','size')).reset_index(); m=q.merge(c,on=K,how='left'); m['n']=m.n.fillna(0); m=m[m.n==m.tot]; 
    g=g.merge(m[K+['D','al','hv']],on=K); 
    for nom,k in(('D < 500',lambda x:(x.D<500)&(x.D>-500)),('D 1.000-2.000',lambda x:(x.D>=1000)&(x.D<2000)),('D ≥ 2.000',lambda x:x.D>=2000),('D ≥ 3.000',lambda x:x.D>=3000)):
        a,s=g[k(g)],m[k(m)]; N=len(s); f=lambda lo,hi,l:((a.minute>=lo)&(a.minute<=hi)&(a['loc']==l)).sum()/N
        print(f'{nom:14s} partidos con todos los minutos {N}: local/visitante por partido · 1-45 {f(1,45,True):.2f}/{f(1,45,False):.2f} · 46-70 {f(46,70,True):.2f}/{f(46,70,False):.2f} · 71-90 {f(71,90,True):.2f}/{f(71,90,False):.2f} · parte de los goles locales en 71-90: {((a.minute>70)&a["loc"]).sum()/max(1,a["loc"].sum())*100:.1f} % · visitantes {((a.minute>70)&~a["loc"]).sum()/max(1,(~a["loc"]).sum())*100:.1f} %')
