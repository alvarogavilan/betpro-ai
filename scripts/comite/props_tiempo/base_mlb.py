"""Tabla de apuestas MLB (sin mirar señal): una fila por jugador/equipo, mercado y partido con cuota real de apertura y resultado. Uso: base_mlb.py <dir ag_datos>"""
import sys,re,json,gzip,pickle,unicodedata,numpy as np,pandas as pd
D=sys.argv[1]; E=D+'/ola2_inventor_deportes/eeuu/'; O=D+'/ola3_props_tiempo/'
N=lambda s:re.sub(r'[^a-z]','',re.sub(r'\b(jr|sr|ii|iii|iv)\b','',unicodedata.normalize('NFKD',str(s).lower()).encode('ascii','ignore').decode().replace('.',' ')))
p=pd.read_pickle(O+'pares_mlb.pkl'); R=pickle.load(open(E+'res_mlb.pkl','rb')); I=pd.read_pickle(O+'idx.pkl'); I['e']=I.espn_id.astype(str).str.replace('.0','',regex=False)
T={'1st 5 Innings Total Runs':'1 F5','Team Total Runs':'2 equipo','Total Bases':'3 bases','Total Hits + Runs + RBIs':'4 HRI','Total Home Runs Hit':'5 HR','Home Runs Milestones':'5 HR','Earned Runs Allowed':'6 limpias','Total Outs Recorded':'7 outs','Total Strikeouts':'8 ponches'}
p=p[p.tipo.isin(T)&p.e.isin(I.e)].copy(); p['v']=p.tipo.map(T)
hit=p.tipo=='Home Runs Milestones'; m=1/p.oo+1/p.ou-1; p.loc[hit,['lo','ou']]=[.5,np.nan]; p=p[(hit&(p.oo>2))|(m.between(.01,.20)&p.lo.notna())]; p['q']=p.quien.astype(str).str.replace('.0','',regex=False)
p=p[~(p.v.eq('5 HR')&(p.lo!=.5))]; p['bal']=(1/p.oo-1/p.ou).abs().fillna(p.oo); p=p.sort_values(['bal','prov']).drop_duplicates(['v','e','q'])
# bases totales de StatsAPI por nombre
ne=pd.read_csv(E+'jug_mlb.csv.gz',dtype=str).drop_duplicates(['e','quien']).set_index(['e','quien']).nombre.to_dict(); TB={}
for a in(2024,2025,2026):
    for l in gzip.open(E+f'mlb_{a}.jsonl.gz','rt'):
        g=json.loads(l)
        for s in('home','away'):
            for b in g[s]['bat']: TB[(g['pk'],N(b[1]))]=(b[15],b[9],int(b[2])%100==0,b[4])
pk=I.drop_duplicates('e').set_index('e').pk.to_dict(); y=[]; ok=[]
for r in p.itertuples():
    if r.v=='1 F5': y.append(R.get((r.e,'','1st 5 Innings Total Runs'),np.nan)); ok.append(1); continue
    if r.v=='2 equipo': y.append(R.get((r.e,r.q,'Team Total Runs'),np.nan)); ok.append(1); continue
    if r.v[0] in '678':
        y.append(R.get((r.e,r.q,{'6':'Earned Runs Allowed','7':'Total Outs Recorded','8':'Total Strikeouts'}[r.v[0]]),np.nan)); ok.append(bool(R.get((r.e,r.q,'ptit')))); continue
    t=TB.get((pk[r.e],N(ne.get((r.e,r.q),'?'))))
    if t is None: y.append(np.nan); ok.append(0); continue
    y.append({'3':t[0],'5':t[1],'4':R.get((r.e,r.q,'Total Hits + Runs + RBIs'),np.nan)}[r.v[0]]); ok.append(t[2] and t[3]>0)
p['y']=pd.to_numeric(pd.Series(y,index=p.index),errors='coerce'); p['ok']=np.array(ok,bool); print('por mercado: con cuota, con resultado, titular'); print(p.groupby('v').agg(n=('y','size'),y=('y','count'),ok=('ok','sum')).T.to_string())
p=p[p.ok&p.y.notna()].drop(columns='t').merge(I[['e','pk','temp','fecha','venue','I','dt','dw','vis_n','loc_n']],on='e'); p['fase']=np.where(p.temp<2026,'ENTRENO',np.where(p.fecha<'2026-07-01','ELEGIR','CIEGO'))
p[['v','e','pk','q','prov','lo','oo','ou','lv','vo','vu','y','temp','fecha','venue','I','dt','fase']].to_pickle(O+'b_mlb.pkl'); print(p.groupby(['v','fase']).size().unstack().to_string())
