"""Estudio B: MLB, apostar al total de APERTURA cuando el tiempo empuja la línea. Uso: python3 mlb_apertura.py <dir mlb-fisico-datos> <dir sbr_mlb>"""
import sys,os,json,glob,math,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
A=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,os.path.join(A,'..','mlb_fisico')); import base_mlb as B
D,S=sys.argv[1:3]
J,_,E=B.construir(D,S); J=B.unir_lineas(J,S,D)
# cuotas de apertura: SBR (columna siguiente a Open OU, línea del visitante = Más, del local = Menos) y ESPN
R=[]
for f in sorted(glob.glob(S+'/*.xlsx')):
    y=int(os.path.basename(f)[:4]); d=pd.read_excel(f); c=[str(x).replace(' ','').lower() for x in d.columns]; ia=c.index('openou')
    for i in range(0,len(d)-1,2):
        v,h=d.iloc[i],d.iloc[i+1]
        if str(v.VH) not in 'VN' or str(h.VH) not in 'HN': continue
        try: R.append((f'{y}-{int(v.Date)//100:02d}-{int(v.Date)%100:02d}',B.SBR_ID.get(str(h.Team)),B.am2dec(v.iloc[ia+1]),B.am2dec(h.iloc[ia+1])))
        except Exception: pass
R=pd.DataFrame(R,columns=['fecha','loc_id','ao','au']); R['orden']=R.groupby(['fecha','loc_id']).cumcount(); J=J.merge(R,on=['fecha','loc_id','orden'],how='left')
K=[]
for r in B.rjsonl(D+'/espn_odds.jsonl.gz'):
    for it in r.get('odds') or []:
        n=(it.get('provider') or {}).get('name') or ''; o=it.get('open') or {}
        if 'ive' in n or not (o.get('total') or {}).get('american'): continue
        try: K.append((r['id'],float(o['total']['american']),B.am2dec((o.get('over') or {}).get('american')),B.am2dec((o.get('under') or {}).get('american')),float((it.get('close') or {}).get('total',{}).get('american') or it['overUnder']))); break
        except Exception: pass
K=pd.DataFrame(K,columns=['espn_id','kto','kao','kau','kcl']).drop_duplicates('espn_id'); J=J.merge(K,on='espn_id',how='left')
nue=J.temp>=2024
J['ap']=np.where(nue,J.kto,J.sbr_apertura); J['ci']=np.where(nue,J.kcl,J.sbr_linea); J['qo']=np.where(nue,J.kao,J.ao); J['qu']=np.where(nue,J.kau,J.au)
for c in('qo','qu'): J[c]=J[c].where(J[c].between(1.6,2.4),np.nan)
OR={}
try: OR={int(k):(v['orient'] if isinstance(v,dict) else v) for k,v in json.load(open(os.path.join(A,'..','mlb_fisico','orientacion_estadios.json'))).items() if v is not None}
except Exception as e: print('orientación',e)
ori=J.venue.map(OR); J['fc_out']=J.fc_wind_speed_10m*np.cos(np.radians(J.fc_wind_direction_10m+180-ori))
J['ab']=~J.techo_movil&~J.v_techo.fillna('').str.lower().str.contains('dome|closed')&~J.cubierto
print('techos',J.v_techo.value_counts().to_dict(),'orientaciones',len(OR)); m=J.ab&J.fc_out.notna()&J.of_ang.notna(); print('previsto contra oficial: corr',J[m].fc_out.corr(J[m].of_out).round(2),'pendiente',np.polyfit(J[m].fc_out,J[m].of_out,1).round(2),'temperatura',J[J.ab].fc_temp_f.corr(J[J.ab].w_temp).round(3))
J['out']=np.where(nue,J.fc_out,J.of_out); J['tf']=np.where(nue,J.fc_temp_f,J.w_temp); J['mes']=J.fecha.str[5:7].astype(int)
# normal de estadio y mes: años anteriores (temperatura oficial)
g=J[J.ab].groupby(['venue','mes','temp']).w_temp.agg(['sum','count']).reset_index().sort_values('temp'); N={}
for (v,me),x in g.groupby(['venue','mes']):
    for y in range(2010,2027): p=x[x.temp<y]; N[v,me,y]=p['sum'].sum()/p['count'].sum() if p['count'].sum()>=15 else np.nan
J['ta']=J.tf-[N.get((v,me,y),np.nan) for v,me,y in zip(J.venue,J.mes,J.temp)]
G=J.copy()   # todos, para mlb_b3.py
J=J[(J.tipo=='R')&J.ab&J.ap.between(5,16)&J.ci.between(5,16)&J.out.notna()&J.ta.notna()&~((J.temp==2020)|(J.sched_ent==7))].copy()
J['f']=np.select([J.temp<=2015,J.temp<=2021,J.temp>=2024],[1,2,3],0); J=J[J.f>0]; J['mov']=J.ci-J.ap
print('partidos',J.groupby('temp').size().to_dict()); print('con cuota de apertura',J.groupby('f').qu.apply(lambda s:s.notna().mean()).round(2).to_dict(),'media',J[['qo','qu']].mean().round(3).to_dict())
J['qo']=J.qo.fillna(1.89); J['qu']=J.qu.fillna(1.89)
X=lambda d:np.c_[np.ones(len(d)),d.out,d.ta]
for f in(1,2,3):
    d=J[J.f==f]; b,_,_,_=np.linalg.lstsq(X(d),d.mov,rcond=None); e=d.mov-X(d)@b; se=np.sqrt(np.diag(np.linalg.inv(X(d).T@X(d)))*e.var()); print(f'fase {f}: movimiento ~ cte, viento fuera (mph), temp−normal (°F)',b.round(4),'t',(b/se).round(1),'R2',round(1-e.var()/d.mov.var(),4),'mov medio abs',d.mov.abs().mean().round(2))
    if f==1: bb=b
J['pm']=X(J)@bb; J['uM']=np.where(J.runs>J.ap,J.qo-1,np.where(J.runs<J.ap,-1,0)); J['um']=np.where(J.runs<J.ap,J.qu-1,np.where(J.runs>J.ap,-1,0))
def inf(u): u=np.asarray(u,float); return f'n {len(u):5d} {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
if len(sys.argv)>3: J.to_pickle(sys.argv[3]); G.to_pickle(sys.argv[3]+'.todos')
q=lambda p:J[J.f==1].pm.quantile(p)
V=[(f'mov previsto ≥ p{p}',J.pm>=q(p/100),'uM') for p in(90,95)]+[(f'mov previsto ≤ p{100-p}',J.pm<=q(1-p/100),'um') for p in(90,95)]+[('viento fuera ≥10',J.out>=10,'uM'),('viento dentro ≥10',J.out<=-10,'um'),('temp ≥ +8',J.ta>=8,'uM'),('temp ≤ −8',J.ta<=-8,'um')]
print('base Más',[inf(J[J.f==f].uM) for f in(1,2)],'Menos',[inf(J[J.f==f].um) for f in(1,2)])
for n,s,u in V:
    a=[J[s&(J.f==f)] for f in(1,2,3)]; ok=all(len(x)>=30 and x[u].mean()>0 and x[u].mean()/(x[u].std()/len(x)**.5)>1 for x in a[:2])
    print(f'{n:24s}',*[inf(x[u])+f' mov {x.mov.mean():+.2f}' for x in a[:2]],('CIEGO '+inf(a[2][u])+' '+str({int(y):inf(z[u]) for y,z in a[2].groupby("temp")})) if ok else '| no pasa')
