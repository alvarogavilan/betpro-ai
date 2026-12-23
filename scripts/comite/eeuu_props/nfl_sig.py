import sys; import sig; from sig import *
if 'ciego' in sys.argv: sig.FASES.append('C')
l=sys.argv[1]; d=pd.read_pickle(f'mod_{l}.pkl'); ju=pd.read_csv(f'jug_{l}.csv.gz',dtype=str); R=pickle.load(open(f'res_{l}.pkl','rb'))
g=pd.read_csv('games.csv',low_memory=False); g['espn']=g.espn.fillna(0).astype(int).astype(str); g=g.set_index('espn')
for c in('wind','temp','roof','total_line'): d['g_'+c]=d.e.map(g[c][~g.index.duplicated()])
d['fuera']=d.g_roof.eq('outdoors')
sp=g.spread_line[~g.index.duplicated()]; d['fav']=d.e.map(sp)*np.where([str(a)==b for a,b in zip(d.equipo,d.h)],1,-1)
d['imp']=d.g_total_line/2+d.fav/2
PASE=['Total Passing Yards','Total Pass Completions','Total Passing Attempts','Longest Passing Completion','Total Passing Touchdowns','Total Passing Plus Rushing Yards']
REC=['Total Receiving Yards','Total Receptions','Longest Reception']; RUN=['Total Rushing Yards','Total Carries','Longest Rush']
PAT=['Total Kicking Points','Total Field Goals Made','Total Extra Points Made']; DEF=['Total Tackles Plus Assists','Total Tackles','Total Sacks']; TT=['Team Total Points','Team 1st Half Total Points','1st Half Total','1st Quarter Total']
G={'pase':PASE,'recep':REC,'carrera':RUN,'pateo':PAT,'defensa':DEF,'tot_eq':TT}; G.update({t:[t] for v in G.values() for t in v})
d['jrank']=d.groupby(['tipo','fase']).lo.rank(pct=True)
# titular QB (por props) distinto del habitual
qb=ju.copy(); qb['at']=[R.get((e,q,'Total Passing Attempts'),0) for e,q in zip(qb.e,qb.quien)]
qb=qb[qb['at']>=5]
top=qb.sort_values('at').groupby(['e','eq']).tail(1).sort_values('t'); hab={}
hq={k:list(zip(v.t,v.quien)) for k,v in top.groupby('eq')}
pl=d[d.tipo=='Total Passing Yards'].sort_values('lo').groupby(['e','equipo']).quien.last().to_dict()
def sup(e,t,q):
    v=[x[1] for x in hq.get(q,[]) if x[0]<t][-4:]; p=pl.get((e,q))
    return bool(p and len(v)>=3 and max(set(v),key=v.count)!=p)
k=d[['e','t','equipo','riv']].drop_duplicates(); s1={(e,q):sup(e,t,q) for e,t,q in zip(k.e,k.t,k.equipo)}
d['qbs']=[s1.get(x,False) for x in zip(d.e,d.equipo)]; d['qbr']=[s1.get(x,False) for x in zip(d.e,d.riv)]
# receptor nº1 ausente (sin acta hoy)
w=ju.copy(); w['tg']=[R.get((e,q,'TGT'),0) for e,q in zip(w.e,w.quien)]; hoy=set(zip(w.e,w.quien)); w=w[w.tg>0].sort_values('t'); wt={k:v for k,v in w.groupby('eq')}
def aus(e,t,q):
    v=wt.get(q); 
    if v is None: return False
    v=v[v.t<t]; es=v.e.drop_duplicates().tolist()[-4:]
    if len(es)<3: return False
    s=v[v.e.isin(es)].groupby('quien').tg.sum()/len(es); m=s.idxmax(); return s.max()>=6.5 and (e,m) not in hoy
s2={(e,q):aus(e,t,q) for e,t,q in zip(k.e,k.t,k.equipo)}; d['wra']=[s2.get(x,False) for x in zip(d.e,d.equipo)]
# incoherencia: suma de receptores / QB
rs=d[d.tipo=='Total Receiving Yards'].drop_duplicates(['e','quien']).groupby(['e','equipo']).lo.agg(['sum','size']); qy=d[d.tipo=='Total Passing Yards'].groupby(['e','equipo']).lo.median()
rs=rs[rs['size']>=4].join(qy.rename('qy'),how='inner'); rs['rat']=rs['sum']/rs.qy; rs['r']=rs.groupby('size').rat.rank(pct=True); d['inc']=[rs.r.get(x,np.nan) for x in zip(d.e,d.equipo)]
mv=np.where(d.lv==d.lo,(1/d.vo)/(1/d.vo+1/d.vu)-d.po,np.sign(d.lv-d.lo)*.06); d['mv']=mv; d['rl']=(d.lv-d.lo)/(d.lo+1)
print('QB suplente',d[d.qbs].groupby('fase').e.nunique().to_dict(),'WR1 ausente',d[d.wra].groupby('fase').e.nunique().to_dict())
for n,ts in G.items():
    m=d.tipo.isin(ts)
    for s in 'ou':
        for pr in('ap','ult'):
            ev(d,f'{n}: a ciegas',m,s,pr)
            for w_ in(10,15): ev(d,f'{n}: viento>={w_}',m&d.fuera&(d.g_wind>=w_),s,pr)
            ev(d,f'{n}: frio<=35F',m&d.fuera&(d.g_temp<=35),s,pr)
            ev(d,f'{n}: techo',m&~d.fuera&d.g_roof.notna(),s,pr)
            ev(d,f'{n}: QB suplente propio',m&d.qbs,s,pr); ev(d,f'{n}: QB suplente rival',m&d.qbr,s,pr); ev(d,f'{n}: WR1 ausente',m&d.wra,s,pr)
            ev(d,f'{n}: favorito>=7',m&(d.fav>=7),s,pr); ev(d,f'{n}: no fav>=7',m&(d.fav<=-7),s,pr)
            ev(d,f'{n}: total>=48',m&(d.g_total_line>=48),s,pr); ev(d,f'{n}: total<=41',m&(d.g_total_line<=41),s,pr)
            if n in('pateo','tot_eq') or n in PAT+TT: continue
            ev(d,f'{n}: estrella (linea top 15%)',m&(d.jrank>=.85),s,pr); ev(d,f'{n}: linea baja 15%',m&(d.jrank<=.15),s,pr)
            for a in(5,10):
                ev(d,f'{n}: racha mas {a}>=80%',m&(d.n>=a)&(d['h%d'%a]>=.8),s,pr); ev(d,f'{n}: racha menos {a}<=20%',m&(d.n>=a)&(d['h%d'%a]<=.2),s,pr)
            ev(d,f'{n}: ultimo muy alto',m&(d.ult>=1.5),s,pr); ev(d,f'{n}: ultimo muy bajo',m&(d.ult<=-1.2),s,pr)
            ev(d,f'{n}: rival concede top',m&(d.conc>=d.conc.quantile(.85)),s,pr); ev(d,f'{n}: rival concede poco',m&(d.conc<=d.conc.quantile(.15)),s,pr)
            ev(d,f'{n}: poco historial',m&(d.n<=3),s,pr)
            ev(d,f'{n}: receptores suman mas que QB',m&(d.inc>=.8),s,pr); ev(d,f'{n}: receptores suman menos',m&(d.inc<=.2),s,pr)
        for u in(.03,.05): ev(d,f'{n}: linea sube {u}',m&(d.mv>=u),s,'ult'); ev(d,f'{n}: linea baja {u}',m&(d.mv<=-u),s,'ult')
        ev(d,f'{n}: linea cae >=10%',m&(d.rl<=-.1),s,'ult'); ev(d,f'{n}: linea sube >=10%',m&(d.rl>=.1),s,'ult')
f,pa=informe(top=25); print('--- PASAN'); print(pa.round(3).to_string()); f.to_csv(f'sig_{l}.csv',index=False)
