"""Velas de total de Kalshi → parquet (solo KXNBATOTAL y KXNBATEAMTOTAL)."""
import gzip,json,glob,pandas as pd,numpy as np
D='/home/user/ag_datos/ola6/nba_directo/'
M={}
for l in gzip.open(D+'tmp/kalshi_mercados.jsonl.gz','rt'):
    if '"KXNBATOTAL-' in l or '"KXNBATEAMTOTAL-' in l:
        m=json.loads(l); M[m['ticker']]=(m['floor_strike'],m['result'],m.get('settlement_value_dollars'),m['open_time'],m['close_time'],float(m.get('volume_fp') or 0))
K=[];V=[];tid=0
for f in sorted(glob.glob(D+'dat/tot_*.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l)
        if r['k'] not in M: continue
        x=M[r['k']]; K.append((tid,r['k'],*x,len(r['m']))); 
        if r['m']: a=np.array(r['m'],float); V.append(np.c_[np.full(len(a),tid),a])
        tid+=1
K=pd.DataFrame(K,columns='tid ticker L res val abre cierra vol nm'.split()); K['ev']=K.ticker.str.split('-').str[1]; K['s']=K.ticker.str.split('-').str[0].str[5:]; K['y']=(K.res=='yes').astype(float); print(K.res.value_counts()); K=K.drop_duplicates('ticker')
V=pd.DataFrame(np.vstack(V),columns=['tid','ts','b','a','v']).astype({'tid':'int32','ts':'int64'}); V=V[V.tid.isin(K.tid)]
K.to_parquet(D+'dat/K.parquet'); V.to_parquet(D+'dat/V.parquet',compression='zstd'); print(len(K),K.ev.nunique(),K.groupby('s').ev.nunique(),len(V)); print('resto de ts módulo 60',(V.ts%60).value_counts().head(3).to_dict(),'módulo 300',(V.ts%300==0).mean())
