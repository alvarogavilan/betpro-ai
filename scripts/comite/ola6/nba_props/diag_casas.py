import sys; sys.argv=['x','previo']; sys.path.insert(0,'/home/user/ag_datos/ola6/nba_props')
import pickle,numpy as np,pandas as pd,lightgbm as lgb
from evalua import prob,ST
M=pickle.load(open('datos/m23.pkl','rb')); M3={c:lgb.Booster(model_str=s) for c,s in M['M3'].items()}
D=pd.read_parquet('/home/user/ag_datos/ola2_disciplina_basket/dk_nba.parquet'); D=D[D.c.isin(ST)&D.lc.notna()&D.co.notna()&(D.lc%1==.5)]; D['mar']=1/D.co+1/D.cu-1; D['po']=(1/D.co)/(1+D.mar); D['m']=D.t.str[:7]
print('dup',D.duplicated(['id','j','c','casa','lc']).mean(), D.duplicated(['id','j','c','casa']).mean())
X=D.merge(M['TE'],on=['id','j'],suffixes=('_d','')); X['k']=(X.lc+.5).astype(int); X['q']=np.nan
for c in ST: i=(X.c==c).values; X.loc[i,'q']=prob(c,X[i],X.k[i].values,M['MD'],M3)
X['y']=(np.select([X.c==c for c in ST],[X[c] for c in ST])>=X.k).astype(float)
X['far']=(X.po-.5).abs()>.1
g=X[X.far].groupby(['ses','casa','c']); print(g.apply(lambda d: pd.Series(dict(n=len(d),corr=np.corrcoef(d.po,d.q)[0,1],corr_y=np.corrcoef(d.po,d.y)[0,1],al_reves=((d.q-(1-d.po)).abs()<(d.q-d.po).abs()-.1).mean()))).round(3).to_string())
X.to_pickle('/tmp/claude-0/s/121186258727/scratchpad/Xc.pkl')
