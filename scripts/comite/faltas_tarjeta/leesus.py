import gzip,json,pandas as pd,glob
r=[]
for fn in ['/home/user/ag_datos/ideas/sus.gz']+sorted(glob.glob('hist_*.gz')):
    for l in gzip.open(fn,'rt'):
        d=json.loads(l)
        for x in d['j']: r.append((d['ev'],d['l'],d['f'],x[0],x[1],x[2],x[3],x[4],x[5],x[6],x[10],x[11],x[14],x[15]))
r=pd.DataFrame(r,columns='ev l f a nom ha eq tit pos sal fc fs ya ro'.split()).drop_duplicates(['ev','a']); r['y']=((r.ya.fillna(0)+r.ro.fillna(0))>0).astype(int); r.to_pickle('sus.pkl'); print(r.shape,r.f.min(),r.f.max())
