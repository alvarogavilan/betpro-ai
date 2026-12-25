"""Uso: estudio.py <dir nfl-viento-plus>"""
import os,io,contextlib,sys
s=open(os.path.dirname(os.path.abspath(__file__))+'/../nfl_viento_estadio/estudio.py').read()
with contextlib.redirect_stdout(io.StringIO()): exec(s[:s.index('def r(d)')])
N=pd.read_csv(sys.argv[1]+'/games.csv',low_memory=False); H=N[(N.roof=='dome')|(N.roof=='closed')].groupby(['season','home_team']).size(); cup={k for k,v in H.items() if v>=4}
G=G[G.season>=2009].copy()
for c in('spread_line','home_spread_odds','away_spread_odds','home_moneyline','away_moneyline','result','home_team','away_team','game_id'):
    if c not in G: G=G.merge(N[['game_id',c]],on='game_id')
dec=lambda m:np.where(m>0,1+m/100,1+100/np.abs(m)); G=G[G.spread_line.notna()&G.result.notna()]
# spread_line > 0: el local es favorito por esos puntos; result = local − visitante
def lado(d,casa):   # apostar al local (casa=True) o visitante con el hándicap de cierre
    m=np.where(casa,d.result-d.spread_line,d.spread_line-d.result); o=np.where(casa,dec(d.home_spread_odds),dec(d.away_spread_odds)); o=np.where(np.isfinite(o)&(o>1.5)&(o<2.6),o,1.91); return np.where(m>0,o-1,np.where(m==0,0,-1))
def ml(d,casa):
    m=np.where(casa,d.result,-d.result); o=np.where(casa,dec(d.home_moneyline),dec(d.away_moneyline)); return np.where(~np.isfinite(o),np.nan,np.where(m>0,o-1,np.where(m==0,0,-1)))
def fila(n,d,x):
    q=pd.DataFrame({'x':x,'f':d.fase.values,'s':d.season.values}).dropna(); z=lambda v:v.mean()/(v.std()/len(v)**.5) if len(v)>5 else 0
    A=q[q.f!='C'].x; C=q[q.f=='C'].x; ok=all(q[q.f==k].x.mean()>0 for k in'EL') and z(A)>1.65 and C.mean()>0 and z(C)>1.65
    print(f"  {n:34s} n {len(q):4d} acierta {(q.x>0).sum()/max(1,(q.x!=0).sum()):.1%} | E {100*q[q.f=='E'].x.mean():+5.1f}% L {100*q[q.f=='L'].x.mean():+5.1f}% (z {z(A):+.2f}) | CIEGO n {len(C)} {100*C.mean():+5.1f}% z {z(C):+.2f} | todo {100*q.x.mean():+.1f}% z {z(q.x):+.2f} {'<<< APRUEBA' if ok else ''}")
def tanda(t,D):
    print(t,len(D)); D=D[D.spread_line!=0]; casa=(D.spread_line<0).values; a=D.spread_line.abs(); s=lambda m:(D[m],casa[m.values] if hasattr(m,'values') else casa[m])
    for n,m in(('no fav. con hándicap: todos',a>0),('  +0,5 a +3',a<=3),('  +3,5 a +6,5',(a>3)&(a<7)),('  +7 o más',a>=7),('  en casa',pd.Series(casa,D.index)),('  fuera',pd.Series(~casa,D.index)),('  viento ≥15',D.bruto>=15),('  total ≤42',D.total_line<=42),('  total >42',D.total_line>42)): d,c=s(m); fila(n,d,lado(d,c))
    for n,m in(('no fav. ganador: todos',a>0),('  hasta +3',a<=3),('  +3,5 o más',a>3)): d,c=s(m); fila(n,d,ml(d,c))
    v=pd.Series([(s_,t_) in cup for s_,t_ in zip(D.season,D.away_team)],D.index); d=D[v]; fila('contra visitante de cúpula',d,lado(d,np.ones(len(d),bool))); d=D[v&(D.spread_line<0)]; fila('  si además es favorito',d,lado(d,np.ones(len(d),bool)))
tanda('\nVIENTO ≥ 10',G[G.bruto>=10]); tanda('\nCONTROL viento < 10',G[G.bruto<10])
