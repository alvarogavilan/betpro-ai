import pickle,gzip,json,sys,pandas as pd
for f in sys.argv[1:]:
    print('##',f)
    try:
        if f.endswith('.pkl'):
            o=pd.read_pickle(f)
            if isinstance(o,pd.DataFrame): print(o.shape,list(o.columns)[:60]); print(o.iloc[len(o)//2].to_dict())
            elif isinstance(o,dict): k=list(o)[len(o)//2]; print(len(o),k,str(o[k])[:600])
            else: print(type(o),len(o),str(o[len(o)//2])[:600])
        elif f.endswith('.gz') and 'json' in f:
            L=gzip.open(f,'rt').readlines(); print(len(L),L[len(L)//2][:1100])
        else:
            print(open(f).read(700))
    except Exception as e: print('ERR',e)
