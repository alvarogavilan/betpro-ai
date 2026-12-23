"""Ficheros públicos ANZ de Betfair Data Scientists (release biblioteca-datos, carreras_anz__*.csv.gz) -> un parquet por tipo.
Uso: python3 -I cargar.py <dir con csv.gz> <dir salida>"""
import sys, glob, numpy as np, pandas as pd
D, O = sys.argv[1:3]
def fecha(s):
    d = s.astype(str); iso = pd.to_datetime(d.where(d.str.match(r'\d{4}-')), errors='coerce')
    return iso.fillna(pd.to_datetime(d.where(d.str.match(r'\d{1,2}/')), format='%d/%m/%Y', errors='coerce'))
def seg(s):
    s = s.astype(str).str.replace(r'\.\d+$', '', regex=True); u = pd.Series(s.unique())
    t = pd.to_datetime(u, format='%H:%M:%S', errors='coerce').fillna(pd.to_datetime(u, format='%I:%M:%S %p', errors='coerce'))
    return s.map(dict(zip(u, t.dt.hour * 3600 + t.dt.minute * 60 + t.dt.second))).astype('float32')
for tipo in ['Greyhounds', 'Harness', 'Thoroughbreds']:
    L = []
    for f in sorted(glob.glob(f'{D}/carreras_anz__{tipo}_*.csv.gz')):
        x = pd.read_csv(f, low_memory=False)
        x['fecha'] = fecha(x.LOCAL_MEETING_DATE); x['prog'] = seg(x.SCHEDULED_RACE_TIME); x['real'] = seg(x.ACTUAL_OFF_TIME)
        x = x.drop(columns=['LOCAL_MEETING_DATE', 'SCHEDULED_RACE_TIME', 'ACTUAL_OFF_TIME', 'RACING_TYPE'])
        for c in x.columns:
            if x[c].dtype == 'float64' and c not in ('WIN_MARKET_ID', 'PLACE_MARKET_ID'): x[c] = x[c].astype('float32')
        for c in ['TRACK', 'STATE_CODE', 'RACE_TYPE', 'WIN_RESULT', 'PLACE_RESULT', 'WIN_MARKET_NAME', 'SELECTION_NAME']: x[c] = x[c].astype('string')
        L.append(x)
    X = pd.concat(L, ignore_index=True).drop_duplicates(['WIN_MARKET_ID', 'SELECTION_ID']); X.to_parquet(f'{O}/anz_{tipo}.parquet')
    print(tipo, X.shape, X.fecha.min(), X.fecha.max(), 'fecha nula', X.fecha.isna().sum()); print(X.isna().mean().round(3).to_string())
    print(X.WIN_RESULT.value_counts(dropna=False).to_dict(), X.PLACE_RESULT.value_counts(dropna=False).to_dict())
