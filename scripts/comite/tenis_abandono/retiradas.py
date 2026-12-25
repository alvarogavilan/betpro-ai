"""Tenis: «garantía por abandono» de Bet365 (apuesta previa a ganador, cuadro final ATP/WTA/Grand Slam, sin Challenger ni previas).
Se retira el rival → gana (importe en efectivo, ganancia en créditos). Se retira el mío → anulada, devuelven el importe.
Pinnacle y Betfair: vale si se acabó el 1.er set; si no, anulada. Protocolo escrito antes de mirar resultados (25/12/2026):
 1) ¿se prevé quién se retira? Logística con datos anteriores al partido (Sackmann, todos los niveles). ENTRENO ≤2018, ELEGIR 2019-21, CIEGO 2022-26.
 2) justa = Pinnacle sin margen (método potencia). EV = O·(a·(1−.18(rX+rY)) + .18·rY·c') + rX − 1, con los créditos al 80 %.
 3) regla: EV ≥ umbral (1, 2, 3 %) × cuota máx. (3, 6, 12) × solo el efecto de retirada ≥ (0, 2, 4 %). Se elige en ELEGIR (z, n ≥ 100) y se mira UNA vez CIEGO.
 Uso: python3 -W ignore retiradas.py <biblioteca_datos/tenis> <combined.xlsx> <dir gm>"""
import sys,glob,re,unicodedata,numpy as np,pandas as pd
from collections import defaultdict
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
B,CO,GM=sys.argv[1:4]
n=lambda s:re.sub(r'[^a-z]','',unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower())
def kf(x): p=str(x).split(); return n(' '.join(p[1:]))+'_'+n(p[0])[:1] if len(p)>1 else n(x)
def kt(x): p=str(x).strip().split(); return n(' '.join(p[:-1]))+'_'+n(p[-1])[:1] if len(p)>1 else n(x)
RO={'Q1':0,'Q2':1,'Q3':2,'Q4':2,'ER':2,'RR':3,'BR':8,'R128':3,'R64':4,'R32':5,'R16':6,'QF':7,'SF':8,'F':9}
def sack(tour):
    fs={'ATP':['atp_principal_1991_2026','atp_qual_challenger_2000_2026'],'WTA':['wta_principal_1991_2026','wta_qual_itf_2010_2026']}[tour]
    c=['tourney_id','tourney_name','surface','tourney_level','tourney_date','winner_name','loser_name','winner_age','loser_age','score','best_of','round','minutes']
    M=pd.concat([pd.read_parquet(f'{B}/sackmann_{f}.parquet',columns=c) for f in fs]); M['f']=pd.to_datetime(M.tourney_date.astype(str).str[:10],errors='coerce'); M=M[M.f>='2008-01-01']
    M['ro']=M['round'].map(RO).fillna(5); s=M.score.astype(str).str.upper(); M['wo']=s.str.contains('W/O|WALK'); M['ret']=s.str.contains('RET|ABD|DEF')&~M.wo; M['tour']=tour
    g=s.str.findall(r'(\d+)-(\d+)'); M['jg']=[sum(int(a)+int(b) for a,b in x) if isinstance(x,list) else 0 for x in g]
    return M.drop_duplicates(['tourney_id','winner_name','loser_name','round']).sort_values(['f','tourney_id','ro'],kind='stable')
def rasgos(M):
    # historia por jugador hasta ANTES del partido; fecha aproximada = inicio del torneo + ronda (así no se usa el futuro)
    H=defaultdict(list); out=[]; base=.02
    for r in M.itertuples():
        t=r.f.toordinal()+r.ro; fila={}
        for q,nm,ag in(('w',kf(r.winner_name),r.winner_age),('l',kf(r.loser_name),r.loser_age)):
            h=H[nm]; m=len(h); R=sum(x[1] for x in h); h2=[x for x in h[-120:] if t-x[0]<=730]
            u=[x for x in h[-40:] if x[1] or x[2]]; du=t-u[-1][0] if u else 999
            fila[q]=((R+base*60)/(m+60),(sum(x[1] for x in h2)+base*30)/(len(h2)+30),du<=30,30<du<=90,90<du<=240,min(t-h[-1][0],200) if h else 200,sum(x[3] for x in h[-12:] if t-x[0]<=7),sum(x[3] for x in h[-20:] if t-x[0]<=21),ag if ag==ag else 25.,min(m,300))
        out.append((r.Index,)+fila['w']+fila['l'])
        if not r.wo: H[kf(r.winner_name)].append((t,0,0,r.jg)); H[kf(r.loser_name)].append((t,int(r.ret),0,r.jg))
        else: H[kf(r.loser_name)].append((t,0,1,0))
    return out
C0=['carr','dos','u30','u90','u240','parado','j7','j21','edad','np']
FX=lambda d,p,o:np.column_stack([np.log(d[p+'carr']),np.log(d[p+'dos']),d[p+'u30'],d[p+'u90'],d[p+'u240'],d[p+'parado']>60,d[p+'parado']>150,d[p+'j7']/50,d[p+'j21']/100,(d[p+'edad']-25).clip(0)/10,d[p+'np']<30,d.wta,d.bo5,d.tierra,np.log(d[o+'carr']),d.a5]).astype(float)
NOM=['tasa carrera','tasa 2 años','se retiró ≤30 d','31-90 d','91-240 d','parado >60 d','parado >150 d','juegos 7 d','juegos 21 d','edad >25','<30 partidos','WTA','5 sets','tierra','tasa del rival','ronda']
Ms=[]
for tour in('ATP','WTA'):
    M=sack(tour).reset_index(drop=True); R=pd.DataFrame(rasgos(M),columns=['i']+['w_'+c for c in C0]+['l_'+c for c in C0]).set_index('i'); Ms.append(M.join(R))
M=pd.concat(Ms,ignore_index=True); M['wta']=M.tour=='WTA'; M['bo5']=pd.to_numeric(M.best_of,errors='coerce')==5; M['tierra']=M.surface.astype(str).str.startswith('Clay'); M['a5']=M.ro/9
M=M[~M.wo]; main=M[M.tourney_level.astype(str).isin(['G','M','A','F','P','PM','I','W','O'])&(M.ro>=3)]
def lados(d): return pd.concat([d.assign(p='w',y=0),d.assign(p='l',y=d.ret.astype(int))])
def X(d): return np.where((d.p=='w').values[:,None],FX(d,'w_','l_'),FX(d,'l_','w_'))
T=lados(main[(main.f>='2012-01-01')&(main.f<'2019-01-01')]); XT=X(T); mu,sd=XT.mean(0),XT.std(0)+1e-9; mod=LogisticRegression(C=.3,max_iter=500).fit((XT-mu)/sd,T.y)
main=main.assign(rw=mod.predict_proba((FX(main,'w_','l_')-mu)/sd)[:,1],rl=mod.predict_proba((FX(main,'l_','w_')-mu)/sd)[:,1])
print('peso de cada rasgo (por desviación):',{a:round(b,2) for a,b in sorted(zip(NOM,mod.coef_[0]),key=lambda z:-abs(z[1]))})
for t,a,b in(('ENTRENO','2012','2019'),('ELEGIR','2019','2022'),('CIEGO','2022','2027')):
    d=lados(main[(main.f>=a)&(main.f<b)]); r=np.where(d.p=='w',d.rw,d.rl); q=pd.qcut(r,[0,.5,.8,.9,.95,.99,1]); g=pd.DataFrame(dict(r=r,y=d.y.values)).groupby(q,observed=True); print(f'{t}: {len(d)} lados, AUC {roc_auc_score(d.y,r):.3f} · previsto/real % por tramo (50-80-90-95-99): '+' · '.join(f'{100*x.r.mean():.1f}/{100*x.y.mean():.1f}' for _,x in g))
# cuotas
c=pd.read_excel(CO); c['wta']=c.get('Tour',pd.Series(index=c.index,dtype=object)).astype(str).str.upper().str.contains('WTA') if 'Tour' in c else c['WTA'].notna() if 'WTA' in c else False
print('combined columnas:',list(c.columns)[:60]); gm=pd.concat([pd.read_excel(f) for f in sorted(glob.glob(GM+'/20*.xlsx'))]); gm['wta']=False
Q=pd.concat([c,gm]); Q['f']=pd.to_datetime(Q.Date,errors='coerce')
for k in('B365W','B365L','PSW','PSL','AvgW','AvgL','MaxW','MaxL'): Q[k]=pd.to_numeric(Q.get(k),errors='coerce')
Q=Q.dropna(subset=['f','B365W','B365L','PSW','PSL','Winner','Loser']); Q=Q[(Q[['B365W','B365L','PSW','PSL']]>1).all(axis=1)]; Q['kw']=Q.Winner.map(kt); Q['kl']=Q.Loser.map(kt); Q=Q.drop_duplicates(['f','kw','kl'])
main=main.assign(kw=main.winner_name.map(kf),kl=main.loser_name.map(kf)); J=Q.drop(columns=['wta']).merge(main[['kw','kl','f','ret','rw','rl','wta','score']].rename(columns={'f':'ft'}),on=['kw','kl']); J['dd']=(J.f-J.ft).dt.days; J=J[J.dd.between(-3,21)].drop_duplicates(['f','kw','kl'])
print('partidos con cuota',len(Q),'· cruzados',len(J),'· por año',J.groupby([J.f.dt.year,'wta']).size().unstack().to_dict())
J['com']=J.Comment.fillna('Completed').astype(str); J=J[~J.com.str.contains('alk')]; print('acuerdo en retiradas entre las dos fuentes:',pd.crosstab(J.ret,J.com.str.contains('etire')).values.tolist()); J['rt']=J.com.str.contains('etire')
w1=pd.to_numeric(J.W1,errors='coerce').fillna(0); l1=pd.to_numeric(J.L1,errors='coerce').fillna(0); mx,mn=np.maximum(w1,l1),np.minimum(w1,l1); J['s1']=~J.rt|((mx>=6)&((mx-mn>=2)|(mx==7)))
def justa(a,b):
    lo,hi=np.full(len(a),.5),np.full(len(a),2.)
    for _ in range(50): k=(lo+hi)/2; s=a**-k+b**-k; lo=np.where(s>1,k,lo); hi=np.where(s>1,hi,k)
    return a**-k
J['aw']=justa(J.PSW.values,J.PSL.values); J['al']=1-J.aw
V=pd.concat([pd.DataFrame(dict(f=J.f,wta=J.wta,g=1,rt=J.rt,s1=J.s1,O=J.B365W,Op=J.PSW,a=J.aw,rX=J.rw,rY=J.rl,Mx=J.MaxW,Av=J.AvgW,id=J.index,j=J.kw)),pd.DataFrame(dict(f=J.f,wta=J.wta,g=0,rt=J.rt,s1=J.s1,O=J.B365L,Op=J.PSL,a=J.al,rX=J.rl,rY=J.rw,Mx=J.MaxL,Av=J.AvgL,id=J.index,j=J.kl))],ignore_index=True)
CR=.8; cob=1+(V.O-1)*CR
V['ev']=V.O*(V.a*(1-.18*(V.rX+V.rY))-.82*V.rY*1)+V.O*0+cob*(V.rY)+V.rX-1   # a·(...) ya incluye al rival retirado tras el 1.er set: esa parte y la del 1.er set cobran con créditos
V['sinp']=V.O*V.a-1; V['ef']=V.ev-V.sinp
V['pn']=np.where(V.rt,np.where(V.g==1,cob-1,0.),np.where(V.g==1,V.O-1,-1.)); V['pnn']=np.where(~V.s1,0,np.where(V.g==1,V.O-1,-1.)); V['per']=np.where(V.f<'2019','ENTRENO',np.where(V.f<'2022','ELEGIR','CIEGO'))
z=lambda x:x.mean()/x.std()*len(x)**.5 if len(x)>5 else 0
print('\nTODAS las apuestas a Bet365:'); [print(f"  {p:8} n {len(d):6} sin oferta {100*d.pnn.mean():+.2f}% · con oferta {100*d.pn.mean():+.2f}% (esperado {100*d.ev.mean():+.2f}%) · la oferta vale {100*(d.pn-d.pnn).mean():+.2f} puntos (previsto {100*d.ef.mean():+.2f})") for p,d in V.groupby('per')]
print('\npor riesgo previsto del MÍO (rX):'); q=pd.cut(V.rX,[0,.01,.02,.03,.05,1]); [print(f"  {str(p):28} n {len(d):6} se retira {100*(d.rt&(d.g==0)).mean():.1f}% (previsto {100*d.rX.mean():.1f}%) · sin oferta {100*d.pnn.mean():+.2f}% · con oferta {100*d.pn.mean():+.2f}% (z {z(d.pn):+.2f})") for p,d in V.groupby([q],observed=True)]
print('\nREGLAS en ELEGIR'); C=[]
for u in(.01,.02,.03):
    for om in(3,6,12):
        for e0 in(0,.02,.04):
            d=V[(V.ev>=u)&(V.O<=om)&(V.ef>=e0)]; r=[d[d.per==p] for p in('ENTRENO','ELEGIR','CIEGO')]; C.append((z(r[1].pn) if len(r[1])>=100 else -9,u,om,e0,r)); print(f"  EV≥{u:.0%} cuota≤{om:2} efecto≥{e0:.0%}: ENTRENO n {len(r[0]):5} {100*r[0].pn.mean():+6.2f}% z {z(r[0].pn):+.2f} (EV {100*r[0].ev.mean():+.1f}%) · ELEGIR n {len(r[1]):5} {100*r[1].pn.mean():+6.2f}% z {z(r[1].pn):+.2f}")
C.sort(key=lambda x:-x[0]); _,u,om,e0,r=C[0]; d=r[2]; nm=(d.f.max()-d.f.min()).days/30.4
print(f"\nELEGIDA EV≥{u:.0%}, cuota≤{om}, efecto≥{e0:.0%} → CIEGO n {len(d)} ({len(d)/nm:.1f}/mes) real {100*d.pn.mean():+.2f}% z {z(d.pn):+.2f} · EV {100*d.ev.mean():+.2f}% · sin oferta {100*d.pnn.mean():+.2f}% · a cuota media {d.O.mean():.2f}")
V.to_pickle(GM+'/../V.pkl')
