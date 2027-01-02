# tabla de partidos con precio y señales; NO calcula ganancias
import pandas as pd,numpy as np,json,glob,collections as C
src=open('/home/user/ag_datos/ola6/mesa/prog/b_enlace.py').read().split('R=[]')[0]; exec(src)
key=lambda s:frozenset(lim(s))
H=[]   # historial completo: (ini, fuente, lig, ka, kb, y, n_sets, ganaA-1.5, ganaB-1.5, puntos, id)
s=pd.read_pickle('/home/user/datos_mesa/setka.pkl')
for r in s.itertuples():
    if r.ini>=1793232000: continue
    H.append([r.ini,'setka',r.lig,key(r.a),key(r.b),r.y,None,r.rha,r.rhb,None,r.ev])
r35=dict(zip(s.ev,s['ro3.5']));r45=dict(zip(s.ev,s['ro4.5']))
for h in H: h[6]=(5 if r45[h[10]]==1 else 4 if r35[h[10]]==1 else 3) if r45[h[10]]in(0,1) and r35[h[10]]in(0,1) else None
for k in pd.read_pickle('/home/user/ag_datos/ola5/mesa/kal.pkl'): H.append([k['ini'],'kalshi',k['s'],key(k['a']),key(k['b']),float(k['y']),None,None,None,None,k['ev']])
vis=set()
for f in sorted(glob.glob(B+'x/tt/gmalbert_table-tennis/data/flashscore/*/matches.json')):
    if f.split('/')[-2]>'2026-10-29': continue
    for m in json.load(open(f))['matches']:
        if m['match_id'] in vis: continue
        try: h,a=int(m['score_home']),int(m['score_away'])
        except: continue
        if h==a: continue
        vis.add(m['match_id']); P=None
        if m['sets']:
            try:
                v=[x if isinstance(x,(list,tuple)) else list(x.values())[-2:] if isinstance(x,dict) else str(x).split('-') for x in m['sets']]; P=sum(int(z) for x in v for z in x)
                if len(v)!=h+a: P=None
            except Exception: P=None
        H.append([pd.Timestamp(m['time'],tz='UTC').timestamp(),'flash',m['tournament'],key(m['home_player']),key(m['away_player']),float(h>a),h+a,float(h-a>=2),float(a-h>=2),P,m['match_id']])
H.sort(key=lambda x:x[0]); print('historial',C.Counter(h[1] for h in H),'con puntos',sum(h[9] is not None for h in H))
por=C.defaultdict(list)
for i,h in enumerate(H): por[(h[1],h[3])].append(i);por[(h[1],h[4])].append(i)
idx={(h[1],h[10]):i for i,h in enumerate(H)}
# ratings: eventos de entrada cuando se CONOCE el resultado (ini+60 min); consulta a la hora de la foto
e=pd.read_pickle(B+'enlace.pkl'); d=pd.read_pickle(B+'cuotas.pkl'); R=pd.read_pickle(B+'result.pkl')
e['idr']=[R.at[i,'id'] if i>=0 else None for i in e.i]
ok=((e.f.isin(['setka','kalshi']))&e.dt.between(0,29.99))|((e.f=='flash')&e.dt.between(-5,60)); print('enlace válido',ok.sum()); e=e[ok&~e.duplicated(['f','idr'],keep=False)]
e=e[e.y.isin([0,1])]; print('sin dobles usos y con ganador',len(e))
d['ts']=d.observed_at.map(lambda t:pd.Timestamp(t).timestamp()); g=dict(tuple(d.groupby('event_key')))
W=[]
for r in e.itertuples():
    x=g[r.k]; x=x[x.ts<r.cubo.timestamp()]   # solo fotos anteriores al principio de su media hora
    ml=x[x.market=='ML']
    if not len(ml): continue
    o={'k':r.k,'f':r.f,'lig':r.lig,'ini':r.ini,'cubo':r.cubo,'s0':r.s0,'s1':r.s1,'idr':r.idr}
    for w,t in(('u',ml.ts.max()),('p',ml.ts.min())):
        z=ml[ml.ts==t]; o[w+'0']=float(z[z.selection==r.s0].decimal_odds.iloc[0]); o[w+'1']=float(z[z.selection==r.s1].decimal_odds.iloc[0]); o['foto_'+w]=t
    z=x[(x.market=='Spread')]
    if len(z):
        z=z[z.ts==z.ts.max()]; j=json.loads(z.raw_json.iloc[0]); o.update(hl=z.line.iloc[0],h0=float(j['home']),h1=float(j['away']))
    z=x[x.market=='Totals']
    if len(z):
        z=z[z.ts==z.ts.max()]; j=json.loads(z.raw_json.iloc[0]); o.update(tl=z.line.iloc[0],over=float(j['over']),under=float(j['under']))
    W.append((o,r.dir))
W.sort(key=lambda z:z[0]['foto_u'])
rt=C.defaultdict(lambda:[1500.,0]); cur=0; Q=[]
def avanza(t):
    global cur
    while cur<len(H) and H[cur][0]+3600<=t:
        h=H[cur]; cur+=1
        if h[5] not in(0,1): continue
        A,B_=rt[(h[1],h[3])],rt[(h[1],h[4])]; p=1/(1+10**((B_[0]-A[0])/400)); u=h[5]-p
        A[0]+=(48 if A[1]<30 else 24)*u; B_[0]-=(48 if B_[1]<30 else 24)*u; A[1]+=1;B_[1]+=1

nk=lambda s:key(s)
for o,dr in W:
    t=o['foto_u']; avanza(t); i=idx[(o['f'],o['idr'])]; h=H[i]; a,b=(h[3],h[4]) if dr==1 else (h[4],h[3])
    o['y']=h[5] if dr==1 else 1-h[5]; o['ns']=h[6]; o['g0']=h[7] if dr==1 else h[8]; o['g1']=h[8] if dr==1 else h[7]; o['pts']=h[9]
    A,B_=rt[(h[1],a)],rt[(h[1],b)]; o['elo']=1/(1+10**((B_[0]-A[0])/400)); o['n0'],o['n1']=A[1],B_[1]
    for q,c in((a,'0'),(b,'1')):
        L_=[j for j in por[(h[1],q)] if H[j][0]<o['ini']]                      # calendario: partidos programados antes
        K=[j for j in L_ if H[j][0]+3600<=t and H[j][5] in(0,1)]               # resultados ya conocidos al hacer la foto
        v=[(H[j][5] if H[j][3]==q else 1-H[j][5]) for j in K]
        ses=[j for j in L_ if o['ini']-H[j][0]<=8*3600]                       # misma sesión: 8 h anteriores
        o['ses'+c]=len(ses); o['des'+c]=(o['ini']-H[L_[-1]][0])/60 if L_ else 1e6
        o['f5'+c]=sum(v[-5:]) if len(v)>=5 else np.nan
        x=[H[j][6] for j in K if H[j][6]][-20:]; o['q5'+c]=np.mean([z==5 for z in x]) if len(x)>=10 else np.nan
        x=[H[j][9] for j in K if H[j][9]][-10:]; o['pt'+c]=np.mean(x) if len(x)>=3 else np.nan
    X=[(H[j][0],H[j][5] if H[j][3]==a else 1-H[j][5]) for j in por[(h[1],a)] if b in(H[j][3],H[j][4]) and H[j][0]<o['ini']]
    o['hprog']=len(X); X=[x for x in X if x[0]+3600<=t and x[1] in(0,1)]
    o['hn']=len(X); o['hw']=sum(x[1] for x in X); o['hult']=X[-1][1] if X else np.nan; o['hhace']=(o['ini']-X[-1][0])/3600 if X else 1e6
D=pd.DataFrame([w[0] for w in W]); D['dia']=D.cubo.dt.strftime('%Y-%m-%d'); D=D.sort_values('ini').reset_index(drop=True)
D['gr']=np.where(D.f=='flash','INT',np.where(D.f=='kalshi','ELITE',np.where(D.lig=='setkamecz-games','SETKA_CZ','SETKA_UA')))
D.to_pickle(B+'base.pkl'); print('partidos útiles',len(D)); print(pd.crosstab(D.dia,D.gr).assign(tot=lambda x:x.sum(axis=1),ac=lambda x:(x.tot.cumsum()/x.tot.sum()).round(3)).to_string())
print('con hándicap',D.hl.notna().sum(),'línea 1,5',(D.hl.abs()==1.5).sum(),'y resultado de sets',(D.g0.isin([0,1])&D.hl.notna()).sum(),'| con total',D.tl.notna().sum(),'y puntos',(D.tl.notna()&D.pts.notna()).sum())
print('horas de la foto al partido',((D.ini-D.foto_u)/3600).describe().round(1).to_dict()); print('con 2+ fotos',(D.foto_p<D.foto_u).sum()); print(D[['n0','n1','ses0','des0','hn','hprog']].describe().round(1).to_string())
