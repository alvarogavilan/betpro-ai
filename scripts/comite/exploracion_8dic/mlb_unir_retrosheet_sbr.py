import glob, re, sys, collections, pandas as pd, numpy as np
# --- tiempo de Retrosheet
G=[]
for f in glob.glob('retro/seasons/*/*.EV?'):
    g=None
    for l in open(f, encoding='latin-1'):
        if l.startswith('id,'):
            if g: G.append(g)
            g={'id':l.strip()[3:]}
        elif l.startswith('info,') and g is not None:
            k,v=(l.strip().split(',',2)+[''])[1:3]
            if k in ('hometeam','visteam','date','number','site','temp','winddir','windspeed','sky','precip','daynight','fieldcond','umphome'): g[k]=v
    if g: G.append(g)
W=pd.DataFrame(G); W['fecha']=pd.to_datetime(W.date); W['n']=W.groupby(['fecha','hometeam']).id.transform('size')
print('partidos retrosheet', len(W))
# --- cuotas SBR
R=[]
for f in sorted(glob.glob('sbr/mlb-odds-*.xlsx')):
    y=int(re.search(r'(\d{4})',f).group(1)); d=pd.read_excel(f); cs=list(d.columns); k=[i for i,c in enumerate(cs) if str(c).replace(' ','')=='CloseOU'][0]; d=d.rename(columns={cs[k]:'COU',cs[k+1]:'QOU'})
    for i in range(0,len(d)-1,2):
        v,h=d.iloc[i],d.iloc[i+1]
        if v.VH!='V' or h.VH!='H': continue
        md=int(v.Date); 
        try: fe=pd.Timestamp(y, md//100, md%100)
        except Exception: continue
        R.append(dict(fecha=fe, vis=v.Team, loc=h.Team, rv=v.Final, rh=h.Final, mlv=v.Close, mlh=h.Close, ou=pd.to_numeric(v['COU'],errors='coerce'),
                      qo=pd.to_numeric(v['QOU'],errors='coerce'), qu=pd.to_numeric(h['QOU'],errors='coerce'), ouh=pd.to_numeric(h['COU'],errors='coerce')))
O=pd.DataFrame(R); O['n']=O.groupby(['fecha','loc']).vis.transform('size'); print('partidos SBR', len(O))
# mapa de códigos por coincidencia fecha
A=O[O.n==1].merge(W[W.n==1][['fecha','hometeam']], on='fecha')
m={}
for t,g in A.groupby('loc'):
    c=collections.Counter(); 
    for fe,gg in g.groupby('fecha'): c.update(set(gg.hometeam))
    m[t]=c.most_common(1)[0][0]
# afinar: el código retro cuyo día coincide en todas las fechas de ese equipo
m={}
dias=W[W.n==1].groupby('hometeam').fecha.apply(set)
for t,g in O[O.n==1].groupby('loc'):
    fs=set(g.fecha); best=max(dias.index, key=lambda r: len(fs & dias[r])); m[t]=best
print(m)
O['home']=O['loc'].map(m)
J=O[O.n==1].merge(W[W.n==1], left_on=['fecha','home'], right_on=['fecha','hometeam'])
J.to_csv('mlbw/mlb_tiempo.csv', index=False); print('unidos', len(J), J.fecha.min(), J.fecha.max())
