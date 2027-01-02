import pandas as pd,numpy as np
S=pd.read_pickle('S.pkl');W=pd.read_pickle('W.pkl')
exec(open('parteB.py').read().split("def est(x):")[0].split("LIC=")[1].join(["LIC=",""]))
def est(x):
    n=len(x)
    if n<2: return n,np.nan,np.nan
    m=x.u.mean(); s=(x.u-m).groupby(x.dia).sum(); return n,m,m*n/np.sqrt((s**2).sum()+1e-9)
R=[]
for _,w in W.iterrows():
    x=S[(S.dep==w.dep)&(S.mk==w.mk)&(S.X==w.X)]
    x=x[x.casa.map(lic)].drop_duplicates(['id','lado']) if 'LIC' in w.casa else x.drop_duplicates(['id','lado']) if 'CUAL' in w.casa else x[x.casa==w.casa]
    n,m,z=est(x[x.ep=='3C']); R.append((w.dep,w.mk,w.X,w.casa,n,round(100*m,1),round(z,2),'APRUEBA' if n>=100 and m>=.03 and z>=2.81 else ''))
print(pd.DataFrame(R,columns='dep mk X casa nC roiC zC ver'.split()).to_string())
