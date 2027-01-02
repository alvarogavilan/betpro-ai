import re
src=open('futbol.py').read().split("def e(x):")[0]; exec(src)
import warnings; warnings.filterwarnings('ignore')
C=[]
for f in sorted(glob.glob(FD+'*_[0-9][0-9][0-9][0-9].csv')):
    d=pd.read_csv(f,encoding='latin-1',on_bad_lines='skip',low_memory=False); d.columns=[c.replace('ï»¿','').replace('\ufeff','') for c in d.columns]
    if 'PSCH' not in d or 'FTR' not in d: continue
    d=d[d.FTR.isin(list('HDA'))]; z=pd.DataFrame({'k':f.split('/')[-1]+d.index.astype(str)}); 
    for x in 'HDA':
        z['c'+x]=pd.to_numeric(d['PSC'+x],errors='coerce').values; z['wc'+x]=pd.to_numeric(d['WHC'+x],errors='coerce').values if 'WHC'+x in d else np.nan
    C.append(z)
C=pd.concat(C).set_index('k'); s=1/C.cH+1/C.cD+1/C.cA
for x in 'HDA': C['j'+x]=1/C['c'+x]/s
def e(x):
    n=len(x)
    if n<2: return n,
    m=x.u.mean(); q=(x.u-m).groupby(x.t).sum(); return n,round(100*m,1),round(float(m*n/np.sqrt((q**2).sum())),2)
for c in('William Hill','Interwetten','Bwin','Bet365','Betfair casa'):
    x=S[(S.c==c)&(S.ev>=.05)].copy(); J=C.reindex(x.k); x['j']=[J['j'+l].iat[i] for i,l in enumerate(x.l)]; x['wc']=[J['wc'+l].iat[i] for i,l in enumerate(x.l)]; x['val']=x.q*x.j-1; v=x[x.val.notna()]
    print(c,e(x),'cuota media',round(x.q.mean(),2),'| ganancia esperada al cierre justo de Pinnacle',f'{100*v.val.mean():+.1f}% mediana {100*v.val.median():+.1f}% (n {len(v)})','| por época',{int(a):f'{100*b.val.mean():+.1f}%' for a,b in v.groupby('ep')},'| ev<10%',e(x[x.ev<.1]),'ev≥10%',e(x[x.ev>=.1]))
    print('    años',{int(y):e(b)[:2] for y,b in x.groupby(pd.to_datetime(x.t).dt.year)},'| lado',{l:e(b) for l,b in x.groupby('l')}); w=x[x.wc.notna()]; 
    if c=='William Hill': print('    WH al cierre sigue pagando igual o más:',(w.wc>=w.q*.99).mean().round(2),'baja de media',(w.wc/w.q-1).mean().round(3),len(w)); print('    sin 5 mejores días',e(x[~x.t.isin(x.groupby('t').u.sum().nlargest(5).index)]),'ligas',x.k.str.split('_').str[0].value_counts().head(8).to_dict())
