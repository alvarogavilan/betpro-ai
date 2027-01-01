"""Bloque B. Uso: b_basket.py nba|wnba|ncaab|ncaaw [variantes a abrir]"""
import sys,glob,gzip,json; sys.path.insert(0,'/home/user/ag_datos/ola4/noticias'); from com import *
R='/home/user/ag_datos/'; W=R+'ola4/noticias/dat/'; LG=sys.argv[1]
Q='/tmp/claude-0/s/121186258727/scratchpad/quin/'; MH=15 if LG.startswith('nc') else 20
def num(x):
    try: return float(x)
    except Exception: return 0.
# una lista de (partido, temporada, fecha, equipo, {jugador:(min,pts)})
P=[]
if LG in('nba','wnba'):
    for f in sorted(glob.glob(R+'ola2_inventor_deportes/sdv/nba_*.parquet') if LG=='nba' else glob.glob(W+'wnba_*.parquet')):
        d=pd.read_parquet(f,columns=['game_id','season','season_type','game_date_time','athlete_id','team_id','minutes','points']); d['minutes']=pd.to_numeric(d.minutes,errors='coerce'); d['points']=pd.to_numeric(d.points,errors='coerce').fillna(0); d=d[d.minutes>0].sort_values('game_date_time')
        for (t,g,e),x in d.groupby(['game_date_time','game_id','team_id'],sort=True): P.append((str(g),int(x.season.iloc[0]),t,str(e),dict(zip(x.athlete_id,zip(x.minutes,x.points)))))
else:
    for f in sorted(glob.glob(f'{Q}quinteto__{LG}_*.jsonl.gz')):
        for l in gzip.open(f,'rt'):
            g=json.loads(l)
            if not g.get('fecha') or 'home' not in g['eq'] or 'away' not in g['eq']: continue
            f0=pd.Timestamp(g['fecha']); s=f0.year+(f0.month>=8)
            for k in('home','away'):
                j={a[0]:(num(a[2]),num(a[3])) for a in g['eq'][k]['j'] if num(a[2])>0}; P.append((str(g['id']),s,f0,str(g['eq'][k]['id']),j))
P=[p for p in P if len(p[4])>=5]; P.sort(key=lambda p:(p[1],p[2]))
S={}; H={}; PJ={}   # H[(temp,eq)]: lista de dict por partido; PJ: historial del jugador en la temporada (equipo, índice)
for g,s,t,e,j in P:
    t=pd.Timestamp(t); h=H.setdefault((s,e),dict(l=[],t=[],p={})); n=len(h['l']); r=dict(B1=0,B2=0,B3=0,B4=0,B5=0,B6=0)
    if n>=8:
        baj=0
        for i,(pj,mi,pt,eqp,ult,hab) in h['p'].items():
            m=mi/pj; est=pj>=.5*n and m>=25 and pt/eqp>=.20; aus=n-1-ult
            if i not in j:
                if est and aus==0: r['B1']=1
                elif est and (t-h['t'][ult]).days<=30: r['B2']=1
                if hab and aus<=2: baj+=1
            else:
                pass
            # estrella según lo jugado hasta que paró (proporción de partidos contada hasta su último partido)
            e2=ult+1>=8 and pj>=.5*(ult+1) and m>=25 and pt/eqp>=.20
            if i in j and e2 and aus>=5: r['B3']=1
        if h.get('vuelta')==n-1: r['B4']=1
        r['B5']=baj
    if LG=='nba':
        for i in j:
            q0=PJ.get((s,i))
            if q0 and q0[0]!=e and q0[1]>=8 and q0[2]/q0[1]>=18: r['B6']=1
    S[g,e]=r
    if r['B3']: h['vuelta']=n
    h['l'].append(set(j)); h['t'].append(t); tp=sum(v[1] for v in j.values()); 
    for i,(mi,pt) in j.items():
        x=h['p'].setdefault(i,[0,0.,0.,0.,0,False]); x[0]+=1; x[1]+=mi; x[2]+=pt; x[3]+=tp; x[4]=n
        u=h['l'][-10:]; x[5]=x[1]/x[0]>=MH and len(u)>=8 and sum(i in z for z in u)>=.7*len(u)
        y=PJ.get((s,i)); PJ[s,i]=(e,1+(y[1] if y else 0),pt+(y[2] if y else 0))
if LG in('nba','wnba'):
    D=pd.read_pickle(R+'mapa/base.pkl'); D=D[D.liga==LG].copy()
else: D=pd.read_pickle(f'/home/user/datos_bh/{LG}.pkl')
D['id']=D.id.astype(str); D=D.drop_duplicates('id').reset_index(drop=True); D['t']=pd.to_datetime(D.t,utc=True); D=D[(D.t<'2026-12-26')&D.ph.notna()].reset_index(drop=True)
D['h']=D.h.astype(str); D['a']=D.a.astype(str); D['dia']=(D.t-pd.Timedelta(hours=8)).dt.date; D['tem']=D.t.dt.year+((D.t.dt.month>=8)&(LG!='wnba')); 
if LG=='nba': D.loc[(D.t>='2020-08-01')&(D.t<'2020-11-01'),'tem']=2020
c={'nba':(2017,2021),'wnba':(2021,2023),'ncaab':(2017,2021),'ncaaw':(2022,2024)}[LG]; D['fase']=np.where(D.tem<=c[0],1,np.where(D.tem<=c[1],2,3)); D['faseT']=np.where(D.tem<=2019,1,np.where(D.tem<=2022,2,3)) if LG=='nba' else D.fase
mg=D.ph-D.pa+D.sp; D['uH']=liq(mg.values,q(D.qh).values); D['uA']=liq(-mg.values,q(D.qa).values); D['uU']=liq((D.to-D.ph-D.pa).values,q(D.qu).values)
ok=D.sp.notna(); print(LG,'partidos',len(D),'hcp',ok.sum(),'corr(-sp,margen)',np.corrcoef(-D.sp[ok],(D.ph-D.pa)[ok])[0,1].round(3),'con caja',sum((a,b) in S for a,b in zip(D.id,D.h)),'por temporada',D[ok].groupby('tem').size().to_dict(),'cuota real hcp %.0f%%'%(100*pd.to_numeric(D.qh,errors='coerce')[ok].between(1.5,2.6).mean()))
Z={k:(np.array([S.get((g,h),{}).get(k,0) for g,h in zip(D.id,D.h)]),np.array([S.get((g,a),{}).get(k,0) for g,a in zip(D.id,D.a)])) for k in('B1','B2','B3','B4','B5','B6')}
N=dict(B1='B1 estrella falta nueva',B2='B2 estrella sigue fuera',B3='B3 estrella vuelve',B4='B4 2.º tras volver',B5='B5 ≥3 bajas',B6='B6 debut traspaso'); A=[]
for k,n in N.items():
    if LG.startswith('nc') and k in('B1','B2','B6') or LG=='wnba' and k=='B6': continue
    a,b=Z[k]
    if k=='B5': a,b=(a>=3)&(b<=1),(b>=3)&(a<=1)
    A.append(junta(D,a>0,b>0,n,menos=k not in('B4','B6')))
A=pd.concat(A); A.to_pickle(W+f'A_{LG}.pkl'); D.to_pickle(W+f'D_{LG}.pkl')
if __name__=='__main__': tabla(A,sys.argv[2:])
