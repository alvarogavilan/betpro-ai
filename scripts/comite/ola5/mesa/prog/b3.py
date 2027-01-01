import json,glob,pandas as pd,numpy as np
D=pd.read_pickle('/home/user/ag_datos/ola5/mesa/b.pkl'); AF={}
for f in sorted(glob.glob('/home/user/ag_datos/ola5/mesa/datos/repos/tt/ztee*/data/raw/datasportsapi/fixtures*')):
    for p in json.load(open(f))['pages']:
        for m in (p['payload'].get('data') or []): AF[m['id']]=(m.get('awayFirst'),m.get('servedFirst'),m.get('firstToServe'))
print(pd.Series([AF[i] for i in D.id]).value_counts(dropna=False).head()); D['af']=[AF[i][0] for i in D.id]
W=np.array([[1 if x>y else 0 for x,y in s[:3]] for s in D.s]); 
def ac(k,n): 
    w=W[k]; N=len(w); r=[(w[:,i]==w[:,j]).mean() for i,j in ((0,1),(1,2),(0,2))]; print(f'{n:22s} n {N} s1=s2 {r[0]:.4f} s2=s3 {r[1]:.4f} s1=s3 {r[2]:.4f} | z dif par-impar {(r[2]-(r[0]+r[1])/2)/np.sqrt(.25/N*1.5):+.1f}')
ac(np.ones(len(D),bool),'todo')
for e in (0,1,2): ac((D.ep==e).values,f'época {e}')
for l in D.lig.unique(): ac((D.lig==l).values,l)
print('home gana set1,2,3 por awayFirst'); 
for l in [None]+list(D.lig.unique()):
    for v in (True,False):
        k=(D.af==v)&((D.lig==l) if l else True); 
        if k.sum()>50: print(l,v,k.sum(),W[k.values].mean(0).round(3), 'gana partido',round(D.y[k].mean(),3))
