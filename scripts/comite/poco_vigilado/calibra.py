"""Cuánto falla la línea en cada mercado de ganador de Kalshi (sin reglas): margen, Brier, pendiente, comprar todo local / no favorito."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from precios import *
def log_pend(p,y):
    x=np.log(p/(1-p)); b=np.zeros(2); X=np.c_[np.ones(len(x)),x]
    for _ in range(30): q=1/(1+np.exp(-X@b)); W=q*(1-q); H=np.linalg.inv((X*W[:,None]).T@X); b=b+H@(X.T@(y-q))
    return b[1],H[1,1]**.5,b[0],H[0,0]**.5
def ficha(K,n):
    x=K[K.ok]; q=x.ph/(x.ph+x.pa); y=x.yh.astype(float).values; b=log_pend(q.values.clip(.02,.98),y); d=x.t.dt.date; f=q>=.5
    print(f'{n:22s} n {len(x):4d} margen {100*(x.ph+x.pa-1).mean():.1f} pts · error Brier {((q-y)**2).mean():.3f} frente a {((y.mean()-y)**2).mean():.3f} sin línea · pendiente {b[0]:.2f}±{b[1]:.2f} · local real {y.mean():.3f} precio {q.mean():.3f}')
    print('      local',res(roi(x.ph,x.yh),d),'| visitante',res(roi(x.pa,x.ya),d),'| favorito',res(np.where(f,roi(x.ph,x.yh),roi(x.pa,x.ya)),d),'| no favorito',res(np.where(f,roi(x.pa,x.ya),roi(x.ph,x.yh)),d),flush=True)
if __name__=='__main__':
    ficha(kalshi(['KXNCAAMLAXGAME'],espn('mens-college-lacrosse')),'lacrosse univ.')
    ficha(kalshi(['KXPLLGAME'],espn('pll')),'lacrosse PLL')
    ficha(kalshi(['KXNCAAHGAME','KXNCAAHOCKEYGAME'],espn('mens-college-hockey')),'hockey univ.')
    ficha(kalshi(['KXUFLGAME'],espn('ufl')),'UFL')
    ficha(kalshi(['KXLMBGAME'],mlb([23])),'Liga Mexicana')
    for s in('LMP','LIDOM','LVBP','LBPRC','ABL'): ficha(kalshi([f'KX{s}GAME'],mlb([17])),s)
    if os.path.exists(D+'hockeybeis__kalshi_KXNCAAWVMATCH.jsonl.gz'): ficha(kalshi(['KXNCAAWVMATCH'],espn('womens-college-volleyball','pocovig__voley.jsonl.gz')),'voleibol univ.')
