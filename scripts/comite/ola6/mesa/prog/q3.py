import pandas as pd,json,gzip,collections as C
s=pd.read_pickle('/home/user/datos_mesa/setka.pkl'); print(type(s)); 
try: print(s.shape,s.head(3).T,s.describe(include='all').T)
except Exception as e: print(e, list(s)[:5])
n=0;k=C.Counter()
with gzip.open('/home/user/datos_mesa/act/kalshi_KXTTELITEMATCH.jsonl.gz','rt') as f:
    for i,l in enumerate(f):
        if i<2: print(l[:700])
        n+=1
print(n)
with gzip.open('/home/user/datos_mesa/reg/resultados.jsonl.gz','rt') as f:
    for i,l in enumerate(f):
        if i<2: print(l[:500])
