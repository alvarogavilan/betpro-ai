"""P2 paso 2: Más de la línea principal en la última jornada para el que tiene un número redondo a tiro; y línea sin cuota de enero 2026 (1,87 supuesta)."""
import pandas as pd,numpy as np,gzip,json,re,warnings; warnings.filterwarnings('ignore')
D='/home/user/ag_datos/ola2_inventor_deportes/'
from importlib import util
s=util.spec_from_file_location('np_','nfl_props.py'); m=util.module_from_spec(s); s.loader.exec_module(m); W=m.W; N=m.N; g=m.g; M=m.M
j=pd.read_csv(D+'eeuu/jug_nfl.csv.gz',dtype=str).drop_duplicates('quien').set_index('quien').nombre
P=pd.read_pickle(D+'nfl/props.pkl')[['season','week','est','k','lo','oo','ou','lv','vo','vu','y','player_id']]
L=[]
for l in gzip.open(D+'eeuu/espn_nfl_20251201_lin.jsonl.gz','rt'):
    r=json.loads(l)
    if r['temp']!=2: continue
    for pv,ps in r['props'].items():
        for x in ps:
            if x[0] in M: L.append((r['e'],x[1],M[x[0]],x[3],x[6]))
L=pd.DataFrame(L,columns='espn quien est lo lv'.split()).drop_duplicates(['espn','quien','est']); L['k']=L.quien.map(j).map(N); L=L.merge(g[['espn','season','week']],on='espn')
Y=W.melt(id_vars=['season','week','k','player_id'],value_vars=list(set(M.values())),var_name='est',value_name='y').fillna({'y':0}).drop_duplicates(['season','week','k','est'])
L=L.merge(Y,on=['season','week','k','est']); L['oo']=L.ou=np.nan
A=pd.concat([P,L]); A['fuente']=np.where(A.oo.notna(),'real','1,87 supuesta'); A.to_pickle(D+'nfl/props_todo.pkl')
def roi(q,lado='o'):
    c=(q.oo if lado=='o' else q.ou).fillna(1.87); L_=q.lo.fillna(q.lv).astype(float); y=q.y.astype(float)
    r=np.where(y==L_,0,np.where((y>L_)==(lado=='o'),c-1,-1)); n=len(r); return n,r.mean() if n else np.nan,(r.mean()/(r.std()/np.sqrt(n)) if n>1 and r.std()>0 else np.nan),np.mean(y>L_) if n else np.nan
if __name__=='__main__':
    print(A.groupby(['season','week']).size().tail(12))
    H=pd.read_pickle(D+'nfl/hitos.pkl'); H=H[(H.rest==0)&(H.r>.1)&(H.r<=1.5)&(H.s>=2024)]
    H['est']=H.est.map({'recyd':'receiving_yards','ruyd':'rushing_yards','rec':'receptions','pasyd':'passing_yards','sack':'def_sacks'}); H=H.rename(columns={'s':'season','w':'week','p':'player_id'})[['season','week','player_id','est','falta','m','r','nom']]
    Q=A.merge(H,on=['season','week','player_id','est'])
    for n,q in [('TODO',Q)]+list(Q.groupby('est'))+list(Q.groupby('season'))+[('falta cerca de la línea (0,7-1,3)',Q[(Q.falta/Q.lo.fillna(Q.lv)).between(.7,1.3)])]:
        print(n,'n%d Más %+.3f z%.1f supera %.2f'%roi(q))
    B=A[(A.week==18)&~A.set_index(['season','player_id','est']).index.isin(Q.set_index(['season','player_id','est']).index)]; print('resto última jornada','n%d Más %+.3f z%.1f supera %.2f'%roi(B)); print('todas las jornadas','n%d Más %+.3f z%.1f supera %.2f'%roi(A[A.week<17]))
