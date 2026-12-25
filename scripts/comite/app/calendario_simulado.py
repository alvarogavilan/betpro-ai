"""Calendario simulado: qué habrían dado el viento NFL y los árbitros NCAAB, 100 € por apuesta a la línea normal y a la cuota real de cierre.
Uso: calendario_simulado.py <espn> <ncaab.pkl> <papel> <games.csv> <prev.jsonl.gz> <hist.log> <registro-picks> <salida.json>"""
import sys,os,gzip,json,glob,re
aq=os.path.dirname(os.path.abspath(__file__)); a=aq+'/../ncaab_arbitros'; ARG=sys.argv[4:]; exec(compile(open(a+'/afinado.py').read().replace("aqui=os.path.dirname(os.path.abspath(__file__))","aqui=a"),'af','exec'))
GAMES,PREV,HIST,REG,OUT=ARG; INI=pd.Timestamp('2025-09-01'); dec=lambda m:1+m/100 if m>0 else 1+100/abs(m)
X=[]  # (fecha, tipo, beneficio, margen +: con línea segura)
for r in P[P.fecha>=INI].itertuples(): X.append((str(r.fecha.date()),'a',float(r.u),r.pts-r.to,r.q))
vis=set()
for l in open(HIST):
    if 'HIST {' in l:
        r=json.loads(l[l.index('HIST {')+5:]); d=r['pts']-r['to']; q=dec(r['qu'] or -110)
        if r['id'] in vis: continue
        vis.add(r['id']); X.append((r['fecha'],'a',q-1 if d<0 else 0. if d==0 else -1.,d,q))
G=pd.read_csv(GAMES,low_memory=False); H={}
for l in gzip.open(PREV,'rt'):
    r=json.loads(l); H[r['game_id']]=(r.get('h') or {}).get('wind_speed_10m',[None])[0]
G=G[(G.season>=2025)&G.total.notna()&G.total_line.notna()&(G.location=='Home')&G.roof.isin(['outdoors','open'])]; G['w']=G.game_id.map(H).astype(float); print('NFL aire libre',len(G),'con previsión',G.w.notna().sum())
for r in G[G.w>=10].itertuples():
    q=dec(r.under_odds) if r.under_odds==r.under_odds and r.under_odds else 1.87; q=min(q,2.1); d=r.total-r.total_line; X.append((r.gameday,'v',q-1 if d<0 else 0. if d==0 else -1.,d,q))
for f in glob.glob(REG+'/picks/*/nfl-*'):   # los dos de hoy aún no están en nflverse: del libro real
    r=json.load(open(f))
    if r['inicio'][:10]=='2026-12-25': X.append(('2026-12-25','v',r['cuota']-1 if r['estado']=='ganada' else -1.,-1 if r['estado']=='ganada' else 1,r['cuota']))
X=pd.DataFrame(X,columns=['f','t','u','d','q']); X['f']=X.f.str[:10]; print(X.groupby('t').agg(n=('u','size'),ac=('u',lambda s:(s>0).mean()),e=('u','sum'),q=('q','mean')))
X['s']=np.where(X.t=='v',np.where(X.d<5,.48,np.where(X.d==5,0,-1.)),np.where(X.d<4,.57,np.where(X.d==4,0,-1.))); print('línea segura a cuota mínima',X.groupby('t').agg(e=('s','sum'),ac=('s',lambda s:(s>0).mean())))
o={}
for (f,t),g in X.groupby(['f','t']): o.setdefault(f,{})[t]=[round(100*g.u.sum()),int((g.u>0).sum()),int(len(g)),round(100*g.s.sum()),int((g.s>0).sum())]
m=X.assign(m=X.f.str[:7]).pivot_table(index='m',columns='t',values=['u','s'],aggfunc='sum').mul(100).round(); m['n']=X.groupby(X.f.str[:7]).size(); print(m); json.dump(o,open(OUT,'w'),separators=(',',':')); print(len(o),'días',os.path.getsize(OUT))
