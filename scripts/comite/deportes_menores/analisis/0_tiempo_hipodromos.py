import gzip,json,glob,collections,math,pickle
W={}
for f in sorted(glob.glob('ct/*.json.gz')):
    d=json.load(gzip.open(f,'rt'))
    for k,v in d.items():
        if k[:2] in('AU','NZ') and v['geo']: W[k]=v
print(len(W)); an=collections.Counter(x[:4] for v in W.values() for x in v['dias']); print(sorted(an.items()))
pickle.dump(W,open('ct.pkl','wb'))
